import { Room, Client } from 'colyseus';
import { GameState, Player, Mob } from './schema/GameState';
import { MAPS, TILE, startingMapId, PORTAL_TRIGGER_RADIUS } from '../config/maps';
import { FACTION_CLASS, resolveFaction } from '../config/factions';
import { SKILLS, RESPAWN_DELAY_MS, RESOURCES } from '../config/skills';
import { MOBS, MobDef } from '../config/mobs';
import { ITEMS, rollCurrencyDrop, rollLootItem } from '../config/items';
import { VENDORS } from '../config/vendors';
import { xpToNextLevel, xpForMobKill, maxHpForLevel } from '../config/progression';

const VENDOR_INTERACT_RADIUS = TILE * 2;

const MAX_SPEED = 200; // px/сек с запасом на джиттер сети — базовая защита от телепорт-читов
const MOB_SPEED = 45; // px/сек — блуждание
const MOB_CHASE_SPEED = 75; // px/сек — погоня за игроком, быстрее блуждания
const MOB_TICK_MS = 150;
const MOB_ATTACK_RANGE = 42;
const MOB_ATTACK_COOLDOWN_MS = 1400;
const MOB_LEASH_MULTIPLIER = 2.5; // во сколько раз дальше wanderRadius моб гонится, прежде чем сдаться

interface MobRuntime {
  def: MobDef;
  targetX: number;
  targetY: number;
  nextDecisionAt: number;
  respawnAt: number | null;
  state: 'wander' | 'chase' | 'return';
  aggroTarget: string | null; // sessionId игрока, за которым гонится
  lastAttackAt: number;
}

interface TradeOffer {
  copper: number;
  items: Record<string, number>; // itemId -> количество
}

interface TradeSession {
  id: string;
  a: string; // sessionId
  b: string;
  offerA: TradeOffer;
  offerB: TradeOffer;
  readyA: boolean;
  readyB: boolean;
}

export class GameRoom extends Room<GameState> {
  maxClients = 300;
  private lastMoveTime: Map<string, number> = new Map();
  private lastSkillTime: Map<string, number> = new Map();
  private mobRuntime: Map<string, MobRuntime> = new Map();
  private trades: Map<string, TradeSession> = new Map();
  private activeTradeOf: Map<string, string> = new Map(); // sessionId -> tradeId
  private tradeCounter = 0;

  onCreate() {
    this.setState(new GameState());
    this.setupMobs();
    this.setSimulationInterval(() => {
      this.tickMobs();
      this.tickResources();
    }, MOB_TICK_MS);

    this.onMessage('move', (client, message: { x: number; y: number; dir: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || player.hp <= 0) return;

      const mapDef = MAPS[player.mapId];
      if (!mapDef) return;

      const now = Date.now();
      const last = this.lastMoveTime.get(client.sessionId) ?? now;
      const dt = Math.max((now - last) / 1000, 0.001);
      this.lastMoveTime.set(client.sessionId, now);

      const dist = Math.hypot(message.x - player.x, message.y - player.y);
      const maxDist = MAX_SPEED * dt * 1.5; // допуск на сетевые задержки

      // Базовая античит-проверка скорости. Если движение физически
      // невозможно за прошедшее время — игнорируем координаты клиента
      // и оставляем игрока на последней подтверждённой позиции.
      if (dist > maxDist && dist > 5) {
        return;
      }

      player.x = clamp(message.x, 0, mapDef.widthTiles * TILE);
      player.y = clamp(message.y, 0, mapDef.heightTiles * TILE);
      player.dir = message.dir;
    });

    // Игрок пытается воспользоваться порталом текущей карты. Сервер сам
    // проверяет дистанцию до портала — координатам клиента не доверяем.
    this.onMessage('use_portal', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || player.hp <= 0) return;

      const mapDef = MAPS[player.mapId];
      if (!mapDef) return;

      const portalPx = { x: mapDef.portal.x * TILE + TILE / 2, y: mapDef.portal.y * TILE + TILE / 2 };
      const dist = Math.hypot(player.x - portalPx.x, player.y - portalPx.y);
      if (dist > PORTAL_TRIGGER_RADIUS) return;

      const targetMap = MAPS[mapDef.portal.targetMapId];
      if (!targetMap) return;

      player.mapId = targetMap.id;
      player.x = mapDef.portal.targetX * TILE + TILE / 2;
      player.y = mapDef.portal.targetY * TILE + TILE / 2;
      this.lastMoveTime.set(client.sessionId, Date.now());

      console.log(`[Явь] ${player.nickname} перешёл на карту ${targetMap.id}`);
    });

    // Активация скилла по выбранной цели. Не просто "автолок" —
    // Активация скилла по выбранной цели. Персонаж автоматически
    // разворачивается к цели в момент удара — сервер сам знает точные
    // позиции обоих участников, так что доверять клиенту направление
    // не нужно. Конус поражения убран как отдельная проверка: раз
    // разворот всегда точный, конус был бы всегда пройден тривиально —
    // остаётся только дистанция (по-прежнему разная у ближников/дальника).
    this.onMessage('use_skill', (client, message: { targetType?: 'player' | 'mob'; targetId?: string }) => {
      const caster = this.state.players.get(client.sessionId);
      if (!caster || caster.hp <= 0) return;
      if (!message?.targetType || !message?.targetId) return;

      const skill = SKILLS[caster.faction as keyof typeof SKILLS];
      const rc = RESOURCES[caster.faction as keyof typeof RESOURCES];
      if (!skill || !rc) return;

      const now = Date.now();
      const lastUse = this.lastSkillTime.get(client.sessionId) ?? 0;
      if (now - lastUse < skill.cooldownMs) return; // ещё не откатился

      if (caster.resource1 < rc.cost1) {
        client.send('skill_no_resource');
        return;
      }

      const inRange = (tx: number, ty: number) => {
        const dist = Math.hypot(tx - caster.x, ty - caster.y);
        return dist <= skill.range;
      };

      const faceTarget = (tx: number, ty: number) => {
        caster.dir = vectorToDir(tx - caster.x, ty - caster.y);
      };

      // У Красноармейца урон растёт вместе с "разогревом" (resource2) —
      // чем больше подряд попадал, тем сильнее следующий выстрел.
      const heatMultiplier = caster.faction === 'ussr' ? 1 + caster.resource2 / 100 : 1;
      const weaponItemId = caster.equipment.get('weapon');
      const weaponBonus = weaponItemId ? (ITEMS[weaponItemId]?.damageBonus ?? 0) : 0;
      const finalDamage = Math.round(skill.damage * heatMultiplier) + weaponBonus;

      const onHitLanded = () => {
        caster.resource1 -= rc.cost1;
        this.lastSkillTime.set(client.sessionId, now);
        if (caster.faction === 'ussr' && rc.heatPerHit) {
          caster.resource2 = Math.min(rc.max2 ?? 100, caster.resource2 + rc.heatPerHit);
        }
      };

      let targetX: number, targetY: number;

      if (message.targetType === 'player') {
        if (message.targetId === client.sessionId) return; // нельзя бить себя
        const target = this.state.players.get(message.targetId);
        if (!target || target.mapId !== caster.mapId || target.hp <= 0) return;
        if (!inRange(target.x, target.y)) {
          client.send('skill_miss');
          return;
        }

        targetX = target.x;
        targetY = target.y;
        faceTarget(targetX, targetY);
        onHitLanded();
        this.applyPlayerDamage(message.targetId, target, finalDamage);
      } else {
        const mob = this.state.mobs.get(message.targetId);
        if (!mob || mob.mapId !== caster.mapId || !mob.alive) return;
        if (!inRange(mob.x, mob.y)) {
          client.send('skill_miss');
          return;
        }

        targetX = mob.x;
        targetY = mob.y;
        faceTarget(targetX, targetY);
        onHitLanded();
        this.applyMobDamage(message.targetId, mob, finalDamage, client);
      }

      this.broadcast('skill_fx', {
        sessionId: client.sessionId,
        mapId: caster.mapId,
        fromX: caster.x,
        fromY: caster.y,
        toX: targetX,
        toY: targetY
      });
    });

    // ---------- Торговец ----------

    this.onMessage('vendor_buy', (client, message: { vendorId?: string; itemId?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !message?.vendorId || !message?.itemId) return;

      const vendor = VENDORS.find((v) => v.id === message.vendorId);
      if (!vendor || vendor.mapId !== player.mapId) return;

      const dist = Math.hypot(
        player.x - (vendor.x * TILE + TILE / 2),
        player.y - (vendor.y * TILE + TILE / 2)
      );
      if (dist > VENDOR_INTERACT_RADIUS) return;

      if (!vendor.stock.includes(message.itemId)) return;
      const item = ITEMS[message.itemId];
      if (!item || item.buyPrice <= 0) return;
      if (player.copper < item.buyPrice) {
        client.send('vendor_error', { reason: 'Недостаточно денег' });
        return;
      }

      player.copper -= item.buyPrice;
      this.addItem(player, message.itemId, 1);
      client.send('vendor_bought', { itemId: message.itemId, copper: player.copper });
    });

    this.onMessage('vendor_sell', (client, message: { vendorId?: string; itemId?: string; count?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !message?.vendorId || !message?.itemId) return;

      const vendor = VENDORS.find((v) => v.id === message.vendorId);
      if (!vendor || vendor.mapId !== player.mapId) return;

      const dist = Math.hypot(
        player.x - (vendor.x * TILE + TILE / 2),
        player.y - (vendor.y * TILE + TILE / 2)
      );
      if (dist > VENDOR_INTERACT_RADIUS) return;

      const item = ITEMS[message.itemId];
      if (!item || item.sellPrice <= 0) return;
      const owned = player.inventory.get(message.itemId) ?? 0;
      const count = clamp(Math.floor(message.count ?? 1), 1, owned);
      if (count <= 0) return;

      this.removeItem(player, message.itemId, count);
      player.copper += item.sellPrice * count;
      client.send('vendor_sold', { itemId: message.itemId, count, copper: player.copper });
    });

    // Использование расходуемого предмета из инвентаря (пока только
    // лечение — целебная трава и подобное).
    this.onMessage('use_item', (client, message: { itemId?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !message?.itemId || player.hp <= 0) return;

      const item = ITEMS[message.itemId];
      if (!item?.usable) return;
      const owned = player.inventory.get(message.itemId) ?? 0;
      if (owned <= 0) return;

      this.removeItem(player, message.itemId, 1);
      if (item.healAmount) {
        player.hp = Math.min(player.maxHp, player.hp + item.healAmount);
      }
      client.send('item_used', { itemId: message.itemId, healed: item.healAmount ?? 0 });
    });

    // Экипировка предмета в слот. Один предмет данного типа снаряжения
    // одновременно — старый автоматически возвращается в инвентарь.
    this.onMessage('equip_item', (client, message: { itemId?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !message?.itemId) return;

      const item = ITEMS[message.itemId];
      if (!item?.equipSlot) return;
      const owned = player.inventory.get(message.itemId) ?? 0;
      if (owned <= 0) return;

      const previous = player.equipment.get(item.equipSlot);
      if (previous) this.addItem(player, previous, 1);

      this.removeItem(player, message.itemId, 1);
      player.equipment.set(item.equipSlot, message.itemId);
      this.recalcMaxHp(player);
    });

    this.onMessage('unequip_item', (client, message: { slot?: string }) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !message?.slot) return;

      const itemId = player.equipment.get(message.slot);
      if (!itemId) return;

      player.equipment.delete(message.slot);
      this.addItem(player, itemId, 1);
      this.recalcMaxHp(player);
    });

    // ---------- Торговля между игроками (P2P) ----------

    this.onMessage('trade_request', (client, message: { targetId?: string }) => {
      const me = this.state.players.get(client.sessionId);
      const target = message?.targetId ? this.state.players.get(message.targetId) : null;
      if (!me || !target || !message?.targetId) return;
      if (target.mapId !== me.mapId) return;
      if (this.activeTradeOf.has(client.sessionId) || this.activeTradeOf.has(message.targetId)) return;

      const targetClient = this.clients.find((c) => c.sessionId === message.targetId);
      targetClient?.send('trade_incoming', { fromId: client.sessionId, fromName: me.nickname });
    });

    this.onMessage('trade_respond', (client, message: { fromId?: string; accept?: boolean }) => {
      if (!message?.fromId) return;
      const requesterClient = this.clients.find((c) => c.sessionId === message.fromId);

      if (!message.accept) {
        requesterClient?.send('trade_declined', {});
        return;
      }
      if (this.activeTradeOf.has(client.sessionId) || this.activeTradeOf.has(message.fromId)) return;

      const a = this.state.players.get(message.fromId);
      const b = this.state.players.get(client.sessionId);
      if (!a || !b) return;

      const tradeId = `trade_${++this.tradeCounter}`;
      const session: TradeSession = {
        id: tradeId,
        a: message.fromId,
        b: client.sessionId,
        offerA: { copper: 0, items: {} },
        offerB: { copper: 0, items: {} },
        readyA: false,
        readyB: false
      };
      this.trades.set(tradeId, session);
      this.activeTradeOf.set(message.fromId, tradeId);
      this.activeTradeOf.set(client.sessionId, tradeId);

      requesterClient?.send('trade_open', { tradeId, partnerId: client.sessionId, partnerName: b.nickname });
      client.send('trade_open', { tradeId, partnerId: message.fromId, partnerName: a.nickname });
    });

    this.onMessage('trade_update_offer', (client, message: { tradeId?: string; copper?: number; items?: Record<string, number> }) => {
      const session = message?.tradeId ? this.trades.get(message.tradeId) : null;
      if (!session) return;
      if (session.a !== client.sessionId && session.b !== client.sessionId) return;

      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      const copper = clamp(Math.floor(message.copper ?? 0), 0, player.copper);
      const items: Record<string, number> = {};
      for (const [itemId, count] of Object.entries(message.items ?? {})) {
        const owned = player.inventory.get(itemId) ?? 0;
        const safeCount = clamp(Math.floor(count), 0, owned);
        if (safeCount > 0) items[itemId] = safeCount;
      }

      const isA = session.a === client.sessionId;
      if (isA) {
        session.offerA = { copper, items };
      } else {
        session.offerB = { copper, items };
      }
      // Любое изменение оффера сбрасывает готовность обеих сторон —
      // чтобы нельзя было подменить предложение после чужого "готов".
      session.readyA = false;
      session.readyB = false;

      this.broadcastTradeSync(session);
    });

    this.onMessage('trade_ready', (client, message: { tradeId?: string; ready?: boolean }) => {
      const session = message?.tradeId ? this.trades.get(message.tradeId) : null;
      if (!session) return;

      if (session.a === client.sessionId) session.readyA = !!message.ready;
      else if (session.b === client.sessionId) session.readyB = !!message.ready;
      else return;

      if (session.readyA && session.readyB) {
        this.executeTrade(session);
      } else {
        this.broadcastTradeSync(session);
      }
    });

    this.onMessage('trade_cancel', (client, message: { tradeId?: string }) => {
      const session = message?.tradeId ? this.trades.get(message.tradeId) : null;
      if (!session) return;
      if (session.a !== client.sessionId && session.b !== client.sessionId) return;
      this.closeTrade(session, true);
    });

    // ---------- Чат ----------

    this.onMessage('chat_send', (client, message: { text?: string }) => {
      const player = this.state.players.get(client.sessionId);
      const text = message?.text?.trim().slice(0, 200);
      if (!player || !text) return;

      this.broadcast('chat_message', {
        sessionId: client.sessionId,
        nickname: player.nickname,
        faction: player.faction,
        text,
        at: Date.now()
      });
    });

    this.onMessage('whisper_send', (client, message: { targetId?: string; text?: string }) => {
      const me = this.state.players.get(client.sessionId);
      const text = message?.text?.trim().slice(0, 200);
      if (!me || !text || !message?.targetId) return;

      const targetClient = this.clients.find((c) => c.sessionId === message.targetId);
      const target = this.state.players.get(message.targetId);
      if (!targetClient || !target) {
        client.send('whisper_error', { reason: 'Игрок не в сети' });
        return;
      }

      targetClient.send('whisper_message', { fromId: client.sessionId, fromName: me.nickname, text, at: Date.now() });
      client.send('whisper_sent', { toId: message.targetId, toName: target.nickname, text, at: Date.now() });
    });

    // ---------- Друзья ----------
    // ВАЖНО: список друзей хранится по нику, только в памяти процесса —
    // без аккаунтов это единственный вариант. Переживает переподключение
    // (пока сервер не перезапущен), но не переживает рестарт сервера.

    this.onMessage('friend_request', (client, message: { targetId?: string }) => {
      const me = this.state.players.get(client.sessionId);
      const target = message?.targetId ? this.state.players.get(message.targetId) : null;
      if (!me || !target || !message?.targetId) return;

      const targetClient = this.clients.find((c) => c.sessionId === message.targetId);
      targetClient?.send('friend_incoming', { fromId: client.sessionId, fromName: me.nickname });
    });

    this.onMessage('friend_respond', (client, message: { fromId?: string; accept?: boolean }) => {
      const me = this.state.players.get(client.sessionId);
      const fromPlayer = message?.fromId ? this.state.players.get(message.fromId) : null;
      const requesterClient = this.clients.find((c) => c.sessionId === message?.fromId);
      if (!me || !message?.fromId) return;

      if (!message.accept) {
        requesterClient?.send('friend_declined', { name: me.nickname });
        return;
      }
      if (!fromPlayer) return;

      this.addFriendship(me.nickname, fromPlayer.nickname);

      requesterClient?.send('friend_added', { name: me.nickname });
      client.send('friend_added', { name: fromPlayer.nickname });
    });

    this.onMessage('friend_list', (client) => {
      const me = this.state.players.get(client.sessionId);
      if (!me) return;
      const names = Array.from(this.friendsOf.get(me.nickname) ?? []);
      const list = names.map((name) => ({
        name,
        online: Array.from(this.state.players.values()).some((p) => p.nickname === name)
      }));
      client.send('friend_list', { list });
    });

    console.log('[Явь] Комната создана');
  }

  private friendsOf: Map<string, Set<string>> = new Map();

  private addFriendship(nameA: string, nameB: string) {
    if (!this.friendsOf.has(nameA)) this.friendsOf.set(nameA, new Set());
    if (!this.friendsOf.has(nameB)) this.friendsOf.set(nameB, new Set());
    this.friendsOf.get(nameA)!.add(nameB);
    this.friendsOf.get(nameB)!.add(nameA);
  }

  private addItem(player: Player, itemId: string, count: number) {
    const current = player.inventory.get(itemId) ?? 0;
    player.inventory.set(itemId, current + count);
  }

  private removeItem(player: Player, itemId: string, count: number) {
    const current = player.inventory.get(itemId) ?? 0;
    const next = Math.max(0, current - count);
    if (next === 0) player.inventory.delete(itemId);
    else player.inventory.set(itemId, next);
  }

  private broadcastTradeSync(session: TradeSession) {
    const clientA = this.clients.find((c) => c.sessionId === session.a);
    const clientB = this.clients.find((c) => c.sessionId === session.b);
    const payload = {
      tradeId: session.id,
      myOffer: null as TradeOffer | null,
      theirOffer: null as TradeOffer | null,
      myReady: false,
      theirReady: false
    };
    clientA?.send('trade_sync', { ...payload, myOffer: session.offerA, theirOffer: session.offerB, myReady: session.readyA, theirReady: session.readyB });
    clientB?.send('trade_sync', { ...payload, myOffer: session.offerB, theirOffer: session.offerA, myReady: session.readyB, theirReady: session.readyA });
  }

  private executeTrade(session: TradeSession) {
    const playerA = this.state.players.get(session.a);
    const playerB = this.state.players.get(session.b);

    // Финальная ревалидация на случай, если что-то изменилось между
    // обновлением оффера и обоюдным "готов" (потрачено золото у
    // торговца, предмет исчез и т.д.) — сделка отменяется целиком,
    // никто ничего не теряет.
    const valid = (player: Player | undefined, offer: TradeOffer) => {
      if (!player) return false;
      if (player.copper < offer.copper) return false;
      for (const [itemId, count] of Object.entries(offer.items)) {
        if ((player.inventory.get(itemId) ?? 0) < count) return false;
      }
      return true;
    };

    if (!valid(playerA, session.offerA) || !valid(playerB, session.offerB)) {
      this.closeTrade(session, true, 'Сделка отменена — условия изменились');
      return;
    }

    // Списываем
    playerA!.copper -= session.offerA.copper;
    playerB!.copper -= session.offerB.copper;
    for (const [itemId, count] of Object.entries(session.offerA.items)) this.removeItem(playerA!, itemId, count);
    for (const [itemId, count] of Object.entries(session.offerB.items)) this.removeItem(playerB!, itemId, count);

    // Зачисляем
    playerA!.copper += session.offerB.copper;
    playerB!.copper += session.offerA.copper;
    for (const [itemId, count] of Object.entries(session.offerB.items)) this.addItem(playerA!, itemId, count);
    for (const [itemId, count] of Object.entries(session.offerA.items)) this.addItem(playerB!, itemId, count);

    const clientA = this.clients.find((c) => c.sessionId === session.a);
    const clientB = this.clients.find((c) => c.sessionId === session.b);
    clientA?.send('trade_complete', {});
    clientB?.send('trade_complete', {});

    this.trades.delete(session.id);
    this.activeTradeOf.delete(session.a);
    this.activeTradeOf.delete(session.b);
    console.log(`[Явь] Трейд ${session.id} завершён`);
  }

  private closeTrade(session: TradeSession, notify: boolean, reason?: string) {
    this.trades.delete(session.id);
    this.activeTradeOf.delete(session.a);
    this.activeTradeOf.delete(session.b);
    if (notify) {
      const clientA = this.clients.find((c) => c.sessionId === session.a);
      const clientB = this.clients.find((c) => c.sessionId === session.b);
      clientA?.send('trade_cancelled', { reason });
      clientB?.send('trade_cancelled', { reason });
    }
  }

  // ---------- Мобы ----------

  private setupMobs() {
    for (const def of MOBS) {
      const mob = new Mob();
      mob.defId = def.id;
      mob.name = def.name;
      mob.level = def.level;
      mob.mapId = def.mapId;
      mob.x = def.spawnX * TILE + TILE / 2;
      mob.y = def.spawnY * TILE + TILE / 2;
      mob.hp = def.maxHp;
      mob.maxHp = def.maxHp;
      mob.alive = true;
      this.state.mobs.set(def.id, mob);
      this.mobRuntime.set(def.id, {
        def, targetX: mob.x, targetY: mob.y, nextDecisionAt: 0, respawnAt: null,
        state: 'wander', aggroTarget: null, lastAttackAt: 0
      });
    }
    console.log(`[Явь] Заспавнено мобов: ${MOBS.length}`);
  }

  private tickMobs() {
    const now = Date.now();
    const dt = MOB_TICK_MS / 1000;

    this.state.mobs.forEach((mob, mobId) => {
      const rt = this.mobRuntime.get(mobId);
      if (!rt) return;

      if (!mob.alive) {
        if (rt.respawnAt !== null && now >= rt.respawnAt) {
          mob.hp = rt.def.maxHp;
          mob.x = rt.def.spawnX * TILE + TILE / 2;
          mob.y = rt.def.spawnY * TILE + TILE / 2;
          mob.alive = true;
          rt.respawnAt = null;
          rt.state = 'wander';
          rt.aggroTarget = null;
        }
        return;
      }

      const spawnPx = { x: rt.def.spawnX * TILE + TILE / 2, y: rt.def.spawnY * TILE + TILE / 2 };

      // --- Погоня/атака ---
      if (rt.state === 'chase' && rt.aggroTarget) {
        const player = this.state.players.get(rt.aggroTarget);
        const distFromSpawn = Math.hypot(mob.x - spawnPx.x, mob.y - spawnPx.y);
        const leash = rt.def.wanderRadius * MOB_LEASH_MULTIPLIER;

        if (!player || player.hp <= 0 || player.mapId !== mob.mapId || distFromSpawn > leash) {
          // Цель пропала, умерла, сменила карту или мы убежали слишком
          // далеко от своей точки спавна — сдаёмся и идём домой.
          rt.state = 'return';
          rt.aggroTarget = null;
        } else {
          const dist = Math.hypot(player.x - mob.x, player.y - mob.y);
          if (dist <= MOB_ATTACK_RANGE) {
            if (now - rt.lastAttackAt >= MOB_ATTACK_COOLDOWN_MS) {
              rt.lastAttackAt = now;
              this.mobAttackPlayer(rt.def.damage, player, rt.aggroTarget);
            }
          } else {
            const step = Math.min(dist, MOB_CHASE_SPEED * dt);
            mob.x += ((player.x - mob.x) / dist) * step;
            mob.y += ((player.y - mob.y) / dist) * step;
          }
        }
        return;
      }

      // --- Возврат к точке спавна после потери агро ---
      if (rt.state === 'return') {
        const dist = Math.hypot(spawnPx.x - mob.x, spawnPx.y - mob.y);
        if (dist < 4) {
          rt.state = 'wander';
          rt.nextDecisionAt = 0;
        } else {
          const step = Math.min(dist, MOB_CHASE_SPEED * dt);
          mob.x += ((spawnPx.x - mob.x) / dist) * step;
          mob.y += ((spawnPx.y - mob.y) / dist) * step;
        }
        return;
      }

      // --- Блуждание + проверка агро ---
      let nearestDist = Infinity;
      let nearestSessionId: string | null = null;
      this.state.players.forEach((player, sessionId) => {
        if (player.mapId !== mob.mapId || player.hp <= 0) return;
        const d = Math.hypot(player.x - mob.x, player.y - mob.y);
        if (d <= rt.def.aggroRadius && d < nearestDist) {
          nearestDist = d;
          nearestSessionId = sessionId;
        }
      });
      if (nearestSessionId) {
        rt.state = 'chase';
        rt.aggroTarget = nearestSessionId;
        return;
      }

      if (now >= rt.nextDecisionAt) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * rt.def.wanderRadius;
        rt.targetX = spawnPx.x + Math.cos(angle) * radius;
        rt.targetY = spawnPx.y + Math.sin(angle) * radius;
        rt.nextDecisionAt = now + 2000 + Math.random() * 3000;
      }

      const dx = rt.targetX - mob.x;
      const dy = rt.targetY - mob.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 2) {
        const step = Math.min(dist, MOB_SPEED * dt);
        mob.x += (dx / dist) * step;
        mob.y += (dy / dist) * step;
      }
    });
  }

  // Плавное восстановление ресурса класса (энергия/заряды/патроны) и
  // угасание "разогрева" у Красноармейца — тикает постоянно, не только
  // в бою (разогрев падает до 0 и вне боя, как и задумано).
  private tickResources() {
    const dt = MOB_TICK_MS / 1000;

    this.state.players.forEach((player) => {
      const rc = RESOURCES[player.faction as keyof typeof RESOURCES];
      if (!rc) return;

      if (player.resource1 < rc.max1) {
        player.resource1 = Math.min(rc.max1, player.resource1 + rc.regen1PerSec * dt);
      }

      if (rc.max2 !== undefined && rc.regen2PerSec) {
        player.resource2 = Math.max(0, player.resource2 - rc.regen2PerSec * dt);
      }
    });
  }

  private applyMobDamage(mobId: string, mob: Mob, amount: number, killer: Client) {
    mob.hp = Math.max(0, mob.hp - amount);
    if (mob.hp === 0) {
      mob.alive = false;
      const rt = this.mobRuntime.get(mobId);
      if (rt) {
        rt.respawnAt = Date.now() + rt.def.respawnMs;
        rt.state = 'wander';
        rt.aggroTarget = null;
      }

      const killerPlayer = this.state.players.get(killer.sessionId);
      if (killerPlayer) {
        const copperDrop = rollCurrencyDrop(mob.maxHp);
        killerPlayer.copper += copperDrop;
        const lootItemId = rollLootItem();
        if (lootItemId) this.addItem(killerPlayer, lootItemId, 1);
        killer.send('loot', { copper: copperDrop, itemId: lootItemId, mobName: mob.name });

        this.awardXp(killer.sessionId, killerPlayer, xpForMobKill(mob.level));
      }
    }
  }

  private awardXp(sessionId: string, player: Player, amount: number) {
    player.xp += amount;
    let leveledUp = false;
    while (player.xp >= xpToNextLevel(player.level)) {
      player.xp -= xpToNextLevel(player.level);
      player.level += 1;
      leveledUp = true;
    }
    if (leveledUp) {
      this.recalcMaxHp(player);
      player.hp = player.maxHp; // левелап — приятный бонус, полное исцеление
      const client = this.clients.find((c) => c.sessionId === sessionId);
      client?.send('level_up', { level: player.level });
    }
  }

  // Максимум HP = база уровня + сумма бонусов надетого снаряжения.
  // Вызывать при: левелапе, экипировке/снятии предмета, входе в игру.
  private recalcMaxHp(player: Player) {
    let bonus = 0;
    player.equipment.forEach((itemId) => {
      const item = ITEMS[itemId];
      if (item?.hpBonus) bonus += item.hpBonus;
    });
    const newMax = maxHpForLevel(player.level) + bonus;
    if (player.hp > newMax) player.hp = newMax; // не даём "перелечиться" сверх нового максимума
    player.maxHp = newMax;
  }

  private mobAttackPlayer(damage: number, player: Player, sessionId: string) {
    player.hp = Math.max(0, player.hp - damage);
    if (player.hp === 0) this.scheduleRespawn(sessionId);
  }

  // ---------- Игроки ----------

  private applyPlayerDamage(sessionId: string, target: Player, amount: number) {
    target.hp = Math.max(0, target.hp - amount);
    if (target.hp === 0) {
      this.scheduleRespawn(sessionId);
    }
  }

  private scheduleRespawn(sessionId: string) {
    setTimeout(() => {
      const player = this.state.players.get(sessionId);
      if (!player) return; // игрок уже вышел

      const mapDef = MAPS[player.mapId];
      const respawnPoint = mapDef ?? MAPS[startingMapId(player.faction as any)];
      player.x = respawnPoint.spawn.x * TILE + TILE / 2;
      player.y = respawnPoint.spawn.y * TILE + TILE / 2;
      player.hp = player.maxHp;
      this.lastMoveTime.set(sessionId, Date.now());

      const client = this.clients.find((c) => c.sessionId === sessionId);
      client?.send('respawn', { x: player.x, y: player.y });
    }, RESPAWN_DELAY_MS);
  }

  onJoin(client: Client, options: { nickname?: string; faction?: string }) {
    const faction = resolveFaction(options?.faction);
    const mapId = startingMapId(faction);
    const mapDef = MAPS[mapId];

    const player = new Player();
    player.x = mapDef.spawn.x * TILE + TILE / 2;
    player.y = mapDef.spawn.y * TILE + TILE / 2;
    player.mapId = mapId;
    player.faction = faction;
    player.charClass = FACTION_CLASS[faction];
    player.nickname = options?.nickname?.slice(0, 20) || 'Безымянный';
    player.copper = 150; // стартовый капитал — хватит на пару дешёвых покупок у торговца
    player.level = 1;
    player.xp = 0;
    this.recalcMaxHp(player);
    player.hp = player.maxHp;

    const rc = RESOURCES[faction];
    player.resource1 = rc.max1;
    player.resource2 = 0;

    this.state.players.set(client.sessionId, player);
    this.lastMoveTime.set(client.sessionId, Date.now());
    console.log(`[Явь] ${player.nickname} (${player.charClass}) вошёл в мир: ${mapId}`);

    this.notifyFriends(player.nickname, 'friend_online');
  }

  private notifyFriends(nickname: string, event: 'friend_online' | 'friend_offline') {
    const friends = this.friendsOf.get(nickname);
    if (!friends || friends.size === 0) return;

    for (const client of this.clients) {
      const p = this.state.players.get(client.sessionId);
      if (p && friends.has(p.nickname)) {
        client.send(event, { name: nickname });
      }
    }
  }

  onLeave(client: Client) {
    const player = this.state.players.get(client.sessionId);

    const tradeId = this.activeTradeOf.get(client.sessionId);
    if (tradeId) {
      const session = this.trades.get(tradeId);
      if (session) this.closeTrade(session, true, 'Партнёр покинул игру');
    }

    this.state.players.delete(client.sessionId);
    this.lastMoveTime.delete(client.sessionId);
    this.lastSkillTime.delete(client.sessionId);
    console.log(`[Явь] ${player?.nickname ?? client.sessionId} покинул мир`);

    if (player) this.notifyFriends(player.nickname, 'friend_offline');
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

// Переводит вектор "куда бить" в одно из 4 направлений — используется,
// чтобы автоматически развернуть персонажа лицом к цели при ударе.
function vectorToDir(dx: number, dy: number): string {
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}
