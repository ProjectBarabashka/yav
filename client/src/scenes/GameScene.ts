import Phaser from 'phaser';
import { getStateCallbacks } from 'colyseus.js';
import { RoomClient } from '../network/RoomClient';
import { MAPS, TILE, startingMapId, MapDef, THEMES } from '../config/maps';
import { FACTIONS, FactionId } from '../config/factions';
import { SKILLS, SkillDef } from '../config/skills';
import { ITEMS, formatCurrency, toCurrency } from '../config/items';
import { VENDORS, VendorDef } from '../config/vendors';
import { RESOURCE_DISPLAY } from '../config/resources';
import { xpToNextLevel } from '../config/progression';

const SPEED = 160;
const PORTAL_RADIUS = TILE * 1.5;
const MAX_HP = 100;

interface RemoteRecord {
  state: any;
  sprite?: Phaser.GameObjects.Sprite;
  label?: Phaser.GameObjects.Text;
  hpBarBg?: Phaser.GameObjects.Rectangle;
  hpBarFill?: Phaser.GameObjects.Rectangle;
  lastHp: number;
}

interface MobRecord {
  state: any;
  sprite?: Phaser.GameObjects.Sprite;
  label?: Phaser.GameObjects.Text;
  hpBarBg?: Phaser.GameObjects.Rectangle;
  hpBarFill?: Phaser.GameObjects.Rectangle;
  lastHp: number;
}

export class GameScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key };
  private keyE!: Phaser.Input.Keyboard.Key;
  private skillSlotKeys!: Phaser.Input.Keyboard.Key[];
  private keyK!: Phaser.Input.Keyboard.Key;
  private room?: RoomClient;
  private remotePlayers: Map<string, RemoteRecord> = new Map();
  private mobs: Map<string, MobRecord> = new Map();
  private nickname: string;
  private faction!: FactionId;
  private currentMapId!: string;
  private worldObjects: Phaser.GameObjects.GameObject[] = [];
  private portalSprite?: Phaser.GameObjects.Sprite;
  private uiCamera!: Phaser.Cameras.Scene2D.Camera;
  private portalPrompt!: Phaser.GameObjects.Text;
  private skillSlotTexts: Phaser.GameObjects.Text[] = [];
  private talentPanel?: Phaser.GameObjects.Container;
  private talentPanelOpen = false;
  private ownSessionId?: string;
  private lastDir = 'down';
  private localHpBarBg?: Phaser.GameObjects.Rectangle;
  private localHpBarFill?: Phaser.GameObjects.Rectangle;
  private localPrevHp = MAX_HP;
  private localMaxHp = MAX_HP;
  private playerLevel = 1;
  private playerXp = 0;
  private skillReadyAt = 0;
  private isDead = false;
  private targetType: 'player' | 'mob' | null = null;
  private targetId: string | null = null;
  private targetRing?: Phaser.GameObjects.Arc;
  private targetFrame!: Phaser.GameObjects.Container;
  private targetNameText!: Phaser.GameObjects.Text;
  private targetHpBarBg!: Phaser.GameObjects.Rectangle;
  private targetHpBarFill!: Phaser.GameObjects.Rectangle;
  private keyTab!: Phaser.Input.Keyboard.Key;
  private noTargetToast?: Phaser.GameObjects.Text;
  private skillBarContainer!: Phaser.GameObjects.Container;
  private iconBarContainer!: Phaser.GameObjects.Container;

  // ---------- Юнит-фрейм (HP + ресурс класса) ----------
  private unitFrame!: Phaser.GameObjects.Container;
  private ufHpBarFill!: Phaser.GameObjects.Rectangle;
  private ufHpText!: Phaser.GameObjects.Text;
  private ufLevelText!: Phaser.GameObjects.Text;
  private ufRes1BarFill?: Phaser.GameObjects.Rectangle;
  private ufRes1Pips: Phaser.GameObjects.Rectangle[] = [];
  private ufRes1Text!: Phaser.GameObjects.Text;
  private ufRes2BarFill?: Phaser.GameObjects.Rectangle;
  private ufRes2Text?: Phaser.GameObjects.Text;
  private resource1 = 0;
  private resource2 = 0;

  // ---------- Миникарта ----------
  private minimapContainer!: Phaser.GameObjects.Container;
  private minimapBg!: Phaser.GameObjects.Rectangle;
  private minimapContent!: Phaser.GameObjects.Container;
  private minimapZoom = 1;
  private readonly minimapSize = 176;
  private readonly minimapBaseRadius = 700; // мировых px видно на зуме 1

  // ---------- Экономика/трейд ----------
  private keyI!: Phaser.Input.Keyboard.Key;
  private keyT!: Phaser.Input.Keyboard.Key;
  private gold = 0;
  private inventory: Map<string, number> = new Map();
  private inventoryPanel!: Phaser.GameObjects.Container;
  private inventoryOpen = false;
  private equipment: Map<string, string> = new Map(); // slot -> itemId
  private characterPanel!: Phaser.GameObjects.Container;
  private characterOpen = false;
  private keyC!: Phaser.Input.Keyboard.Key;
  private vendorSprites: Phaser.GameObjects.GameObject[] = [];
  private vendorPanel!: Phaser.GameObjects.Container;
  private vendorPanelOpen = false;
  private currentVendor: VendorDef | null = null;
  private tradeIncomingPanel!: Phaser.GameObjects.Container;
  private tradePanel!: Phaser.GameObjects.Container;
  private tradeOpen = false;
  private currentTradeId: string | null = null;
  private tradePartnerName = '';
  private myTradeOffer: { copper: number; items: Record<string, number> } = { copper: 0, items: {} };
  private theirTradeOffer: { copper: number; items: Record<string, number> } = { copper: 0, items: {} };
  private myTradeReady = false;
  private theirTradeReady = false;

  // ---------- Чат/друзья/контекстное меню ----------
  private chatLog!: Phaser.GameObjects.Container;
  private chatLogLines: Phaser.GameObjects.Text[] = [];
  private chatInputDom!: Phaser.GameObjects.DOMElement;
  private chatInputEl!: HTMLInputElement;
  private friendsPanel!: Phaser.GameObjects.Container;
  private friendsOpen = false;
  private friendIncomingPanel!: Phaser.GameObjects.Container;
  private contextMenu!: Phaser.GameObjects.Container;
  private keyF!: Phaser.Input.Keyboard.Key;

  constructor() {
    super('GameScene');
    this.nickname = 'Странник_' + Math.floor(Math.random() * 1000);
  }

  create(data: { faction: FactionId }) {
    this.faction = data.faction;
    this.currentMapId = startingMapId(this.faction);

    this.setupUiCamera();
    this.buildWorld(MAPS[this.currentMapId]);
    this.buildPlayer(MAPS[this.currentMapId]);
    this.buildCamera(MAPS[this.currentMapId]);
    this.buildInput();
    this.buildHud();
    this.connectToServer();
  }

  private buildHud() {
    this.buildUnitFrame();
    this.buildMinimap();

    const skill = SKILLS[this.faction];
    const slotSize = 44;
    const slotGap = 8;
    const totalWidth = slotSize * 4 + slotGap * 3;

    this.skillBarContainer = this.add.container(0, 0).setScrollFactor(0).setDepth(10000);

    for (let i = 0; i < 4; i++) {
      const localX = -totalWidth / 2 + i * (slotSize + slotGap) + slotSize / 2;
      const learned = i === 0;
      const bg = this.add.rectangle(localX, 0, slotSize, slotSize, learned ? 0x2a2a2a : 0x1a1a1a, 0.85)
        .setStrokeStyle(2, learned ? SKILLS[this.faction].color : 0x444444);
      const keyLabel = this.add.text(localX - slotSize / 2 + 6, -slotSize / 2 + 2, `${i + 1}`, {
        fontSize: '11px', color: '#999999'
      });
      const nameLabel = this.add.text(localX, 0, learned ? skill.name.split(' ')[0] : '—', {
        fontSize: '10px', color: learned ? '#ffffff' : '#555555', align: 'center', wordWrap: { width: slotSize - 6 }
      }).setOrigin(0.5);
      this.skillBarContainer.add([bg, keyLabel, nameLabel]);
      this.skillSlotTexts.push(bg as any, keyLabel, nameLabel);
    }

    this.buildTalentPanel();
    this.buildTargetFrame();
    this.buildInventoryPanel();
    this.buildCharacterPanel();
    this.buildVendorPanel();
    this.buildTradeUI();
    this.buildChat();
    this.buildFriendsPanel();
    this.buildContextMenu();
    this.buildIconBar();

    this.portalPrompt = this.add.text(0, 0, 'Портал рядом — переход...', {
      fontSize: '14px',
      color: '#ffffff',
      backgroundColor: '#8e24aacc',
      padding: { x: 10, y: 6 }
    }).setOrigin(0.5).setScrollFactor(0).setDepth(10000).setVisible(false);

    this.repositionHud();
    this.scale.on('resize', () => this.repositionHud());
    window.addEventListener('resize', () => this.repositionHud());

    // HUD виден только UI-камере — игровая (зумируемая) камера его не
    // рисует, иначе он бы дублировался вторым, кривым слоем поверх.
    this.hideFromMain([
      this.unitFrame, this.minimapContainer, this.skillBarContainer,
      this.portalPrompt, this.targetFrame, this.talentPanel, this.inventoryPanel,
      this.characterPanel, this.vendorPanel, this.tradePanel, this.friendsPanel, this.tradeIncomingPanel,
      this.friendIncomingPanel, this.iconBarContainer, this.chatLog, this.contextMenu
    ]);
  }

  // Централизованный пересчёт позиций всего HUD — вызывается один раз
  // при старте и на каждый resize окна. Используем РЕАЛЬНЫЙ размер окна
  // браузера (window.innerWidth/innerHeight), а не this.scale.width/height —
  // на некоторых системах (масштабирование экрана Windows и т.п.) они могут
  // расходиться, из-за чего элементы у правого/нижнего края уезжают за
  // пределы видимой области. Все панели построены как контейнеры с
  // ДОЧЕРНИМИ элементами на локальных offset'ах, поэтому здесь достаточно
  // двигать сам контейнер, а не перестраивать его.
  private repositionHud() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.resizeCameraViewport();

    this.unitFrame?.setPosition(12 + 110, 12 + 35);
    this.minimapContainer?.setPosition(w - 12 - this.minimapSize / 2, 12 + this.minimapSize / 2);
    (this.minimapContainer as any)?._updateMask?.();

    this.skillBarContainer?.setPosition(w / 2, h - 50);
    this.portalPrompt?.setPosition(w / 2, h - 100);
    this.targetFrame?.setPosition(w / 2, 46);

    this.talentPanel?.setPosition(w / 2, h / 2);
    this.inventoryPanel?.setPosition(w / 2, h / 2);
    this.characterPanel?.setPosition(w / 2, h / 2);
    this.vendorPanel?.setPosition(w / 2, h / 2);
    this.tradePanel?.setPosition(w / 2, h / 2);
    this.friendsPanel?.setPosition(w / 2, h / 2);
    this.tradeIncomingPanel?.setPosition(w / 2, h / 2 - 150);
    this.friendIncomingPanel?.setPosition(w / 2, h / 2 - 260);

    const iconSize = 42, iconGap = 6, iconCount = 4;
    this.iconBarContainer?.setPosition(
      w - 12 - iconSize / 2 - (iconSize + iconGap) * (iconCount - 1),
      h - 50
    );

    const chatW = 360, chatH = 150;
    this.chatLog?.setPosition(chatW / 2 + 10, h - chatH / 2 - 46);
    this.chatInputDom?.setPosition(chatW / 2 + 10, h - 26);
  }

  // ---------- Юнит-фрейм (HP + ресурс класса) ----------

  private buildUnitFrame() {
    const w = 220, h = 70;
    const rd = RESOURCE_DISPLAY[this.faction];
    const barX = -w / 2 + 52;
    const barW = w - 62;

    const bg = this.add.rectangle(0, 0, w, h, 0x0a0a0a, 0.72).setStrokeStyle(1, 0x444444);
    const portrait = this.add.rectangle(-w / 2 + 24, 0, 44, 44, FACTIONS[this.faction].color, 1)
      .setStrokeStyle(2, 0xffffff, 0.6);
    this.ufLevelText = this.add.text(-w / 2 + 24, 26, 'Ур. 1', {
      fontSize: '9px', color: '#ffffff', backgroundColor: '#000000a0', padding: { x: 4, y: 1 }
    }).setOrigin(0.5);

    const hpBarBg = this.add.rectangle(barX, -20, barW, 14, 0x000000, 0.6).setOrigin(0, 0.5);
    this.ufHpBarFill = this.add.rectangle(barX, -20, barW, 14, 0x4caf50).setOrigin(0, 0.5);
    this.ufHpText = this.add.text(barX + barW / 2, -20, '100/100', { fontSize: '10px', color: '#ffffff' }).setOrigin(0.5);

    const items: Phaser.GameObjects.GameObject[] = [bg, portrait, this.ufLevelText, hpBarBg, this.ufHpBarFill, this.ufHpText];

    if (rd.mode1 === 'bar') {
      const res1BarBg = this.add.rectangle(barX, 0, barW, 12, 0x000000, 0.6).setOrigin(0, 0.5);
      this.ufRes1BarFill = this.add.rectangle(barX, 0, barW, 12, rd.color1).setOrigin(0, 0.5);
      this.ufRes1Text = this.add.text(barX + barW / 2, 0, rd.label1, { fontSize: '9px', color: '#ffffff' }).setOrigin(0.5);
      items.push(res1BarBg, this.ufRes1BarFill, this.ufRes1Text);
    } else {
      const gap = 3;
      const pipSize = Math.min(15, (barW - (rd.max1 - 1) * gap) / rd.max1);
      for (let i = 0; i < rd.max1; i++) {
        const px = barX + i * (pipSize + gap) + pipSize / 2;
        const pip = this.add.rectangle(px, 0, pipSize, pipSize, rd.color1).setStrokeStyle(1, 0x000000, 0.5);
        this.ufRes1Pips.push(pip);
        items.push(pip);
      }
      this.ufRes1Text = this.add.text(-w / 2 + 8, -20 + 16 - 2, rd.label1, { fontSize: '8px', color: '#999999' }).setOrigin(0, 0.5);
    }

    if (rd.max2) {
      const res2BarBg = this.add.rectangle(barX, 20, barW, 10, 0x000000, 0.6).setOrigin(0, 0.5);
      this.ufRes2BarFill = this.add.rectangle(barX, 20, 0, 10, rd.color2 ?? 0xff5722).setOrigin(0, 0.5);
      this.ufRes2Text = this.add.text(barX + barW / 2, 20, rd.label2 ?? '', { fontSize: '9px', color: '#ffffff' }).setOrigin(0.5);
      items.push(res2BarBg, this.ufRes2BarFill, this.ufRes2Text);
    }

    this.unitFrame = this.add.container(0, 0, items).setScrollFactor(0).setDepth(10000);
  }

  private updateUnitFrame() {
    const hpRatio = Phaser.Math.Clamp(this.localPrevHp / this.localMaxHp, 0, 1);
    this.ufHpBarFill.width = (220 - 62) * hpRatio;
    this.ufHpBarFill.setFillStyle(hpRatio > 0.4 ? 0x4caf50 : 0xe53935);
    this.ufHpText.setText(`${Math.round(this.localPrevHp)}/${Math.round(this.localMaxHp)}`);
    this.ufLevelText.setText(`Ур. ${this.playerLevel}`);

    const rd = RESOURCE_DISPLAY[this.faction];
    if (rd.mode1 === 'bar' && this.ufRes1BarFill) {
      const ratio = Phaser.Math.Clamp(this.resource1 / rd.max1, 0, 1);
      this.ufRes1BarFill.width = (220 - 62) * ratio;
      this.ufRes1Text.setText(`${rd.label1} ${Math.round(this.resource1)}/${rd.max1}`);
    } else if (this.ufRes1Pips.length > 0) {
      const filled = Math.floor(this.resource1 + 0.001);
      this.ufRes1Pips.forEach((pip, i) => pip.setFillStyle(i < filled ? rd.color1 : 0x2a2a2a));
    }

    if (rd.max2 && this.ufRes2BarFill && this.ufRes2Text) {
      const ratio = Phaser.Math.Clamp(this.resource2 / rd.max2, 0, 1);
      this.ufRes2BarFill.width = (220 - 62) * ratio;
      this.ufRes2Text.setText(`${rd.label2} ${Math.round(this.resource2)}`);
    }
  }

  // ---------- Миникарта ----------

  private buildMinimap() {
    const s = this.minimapSize;
    this.minimapBg = this.add.rectangle(0, 0, s, s, 0x2e4d2e, 1).setStrokeStyle(2, 0x666666);

    const zoomOutBtn = this.add.text(-s / 2 + 4, s / 2 - 4, '−', {
      fontSize: '16px', color: '#ffffff', backgroundColor: '#222222', padding: { x: 8, y: 2 }
    }).setOrigin(0, 1).setInteractive({ useHandCursor: true }).setScrollFactor(0);
    const zoomInBtn = this.add.text(s / 2 - 4, s / 2 - 4, '+', {
      fontSize: '16px', color: '#ffffff', backgroundColor: '#222222', padding: { x: 8, y: 2 }
    }).setOrigin(1, 1).setInteractive({ useHandCursor: true }).setScrollFactor(0);
    zoomOutBtn.on('pointerdown', () => { this.minimapZoom = Phaser.Math.Clamp(this.minimapZoom - 0.25, 0.5, 3); });
    zoomInBtn.on('pointerdown', () => { this.minimapZoom = Phaser.Math.Clamp(this.minimapZoom + 0.25, 0.5, 3); });

    // Маска, чтобы иконки миникарты не вылезали за её рамку при скролле
    const maskShape = this.make.graphics({});
    maskShape.fillRect(0, 0, s - 4, s - 4);

    this.minimapContent = this.add.container(0, 0);
    this.minimapContainer = this.add.container(0, 0, [this.minimapBg, this.minimapContent, zoomOutBtn, zoomInBtn])
      .setScrollFactor(0).setDepth(10000);

    const updateMask = () => {
      maskShape.setPosition(this.minimapContainer.x - (s - 4) / 2, this.minimapContainer.y - (s - 4) / 2);
    };
    updateMask();
    this.minimapContent.setMask(maskShape.createGeometryMask());
    (this.minimapContainer as any)._updateMask = updateMask;
  }

  private updateMinimap() {
    this.minimapContent.removeAll(true);
    (this.minimapContainer as any)._updateMask?.();

    const radius = this.minimapBaseRadius / this.minimapZoom;
    const scale = (this.minimapSize - 16) / 2 / radius;
    const mapDef = MAPS[this.currentMapId];

    this.minimapBg.setFillStyle(THEMES[mapDef.faction].ground, 1);

    const plot = (wx: number, wy: number, color: number, size: number, isSquare = false) => {
      const dx = (wx - this.player.x) * scale;
      const dy = (wy - this.player.y) * scale;
      if (Math.hypot(dx, dy) > this.minimapSize / 2 - 8) return;
      const dot = isSquare
        ? this.add.rectangle(dx, dy, size, size, color)
        : this.add.circle(dx, dy, size, color);
      this.minimapContent.add(dot);
    };

    // Границы карты (мир не бесконечный) — тонкая светлая рамка,
    // видна только когда игрок достаточно близко к краю.
    const worldW = mapDef.widthTiles * TILE;
    const worldH = mapDef.heightTiles * TILE;
    const boundsLeft = (0 - this.player.x) * scale;
    const boundsTop = (0 - this.player.y) * scale;
    const boundsRight = (worldW - this.player.x) * scale;
    const boundsBottom = (worldH - this.player.y) * scale;
    const boundsGfx = this.add.graphics();
    boundsGfx.lineStyle(2, 0xffffff, 0.5);
    boundsGfx.strokeRect(boundsLeft, boundsTop, boundsRight - boundsLeft, boundsBottom - boundsTop);
    this.minimapContent.add(boundsGfx);

    // Дорога/тропа через карту — тонкая полоса того же оттенка, что и
    // на самой карте, чтобы миникарта хоть немного отражала местность.
    const pathY = (Math.floor(mapDef.heightTiles / 2) * TILE + TILE / 2 - this.player.y) * scale;
    const pathGfx = this.add.graphics();
    pathGfx.fillStyle(THEMES[mapDef.faction].path, 0.9);
    pathGfx.fillRect(boundsLeft, pathY - TILE * scale, boundsRight - boundsLeft, TILE * scale * 2);
    this.minimapContent.add(pathGfx);

    // Портал — фиолетовый квадрат
    const portalPx = { x: mapDef.portal.x * TILE + TILE / 2, y: mapDef.portal.y * TILE + TILE / 2 };
    plot(portalPx.x, portalPx.y, 0x8e24aa, 8, true);

    // Торговцы — жёлтые квадраты ("строения/НПС")
    VENDORS.filter((v) => v.mapId === mapDef.id).forEach((v) => {
      plot(v.x * TILE + TILE / 2, v.y * TILE + TILE / 2, 0xffd700, 7, true);
    });

    // Другие игроки на этой же карте — голубые точки
    this.remotePlayers.forEach((rec) => {
      if (rec.state.mapId === this.currentMapId) {
        plot(rec.state.x, rec.state.y, 0x64b5f6, 4);
      }
    });

    // Сам игрок — всегда в центре, белая точка с обводкой
    const me = this.add.circle(0, 0, 5, 0xffffff).setStrokeStyle(1, 0x000000);
    this.minimapContent.add(me);

    // Мобы намеренно НЕ показываем на миникарте.
  }

  private buildTalentPanel() {
    const w = 420, h = 320;
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;

    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.95).setStrokeStyle(2, 0xf0e6d2);
    const title = this.add.text(0, -h / 2 + 24, 'Дерево талантов', {
      fontSize: '18px', color: '#f0e6d2', fontStyle: 'bold'
    }).setOrigin(0.5);
    const faction = FACTIONS[this.faction];
    const subtitle = this.add.text(0, -h / 2 + 50, `${faction.className} · ${faction.title}`, {
      fontSize: '13px', color: '#aaaaaa'
    }).setOrigin(0.5);
    const skill = SKILLS[this.faction];
    const learned = this.add.text(0, -20, `✓ ${skill.name}\n(слот 1, уже изучен)`, {
      fontSize: '14px', color: '#f0d878', align: 'center'
    }).setOrigin(0.5);
    const soon = this.add.text(0, 60, 'Слоты 2–4 и ветки прокачки — в разработке.\nСкоро здесь будут очки навыков и выбор специализации.', {
      fontSize: '12px', color: '#888888', align: 'center', wordWrap: { width: w - 60 }
    }).setOrigin(0.5);
    const closeHint = this.add.text(0, h / 2 - 20, 'Нажми K, чтобы закрыть', {
      fontSize: '11px', color: '#666666'
    }).setOrigin(0.5);

    this.talentPanel = this.add.container(cx, cy, [bg, title, subtitle, learned, soon, closeHint])
      .setScrollFactor(0).setDepth(20000).setVisible(false);
  }

  private toggleTalentPanel() {
    this.talentPanelOpen = !this.talentPanelOpen;
    this.talentPanel?.setVisible(this.talentPanelOpen);
  }

  private buildTargetFrame() {
    const w = 220, h = 46;
    const bg = this.add.rectangle(0, 0, w, h, 0x0a0a0a, 0.85).setStrokeStyle(1, 0x666666);
    this.targetNameText = this.add.text(-w / 2 + 10, -h / 2 + 6, '', {
      fontSize: '13px', color: '#ffffff', fontStyle: 'bold'
    });
    this.targetHpBarBg = this.add.rectangle(-w / 2 + 10, 10, w - 20, 8, 0x000000, 0.6).setOrigin(0, 0.5);
    this.targetHpBarFill = this.add.rectangle(-w / 2 + 10, 10, w - 20, 8, 0xe53935).setOrigin(0, 0.5);

    this.targetFrame = this.add.container(this.scale.width / 2, 46, [bg, this.targetNameText, this.targetHpBarBg, this.targetHpBarFill])
      .setScrollFactor(0).setDepth(10000).setVisible(false);
  }

  private setTarget(type: 'player' | 'mob', id: string) {
    this.targetType = type;
    this.targetId = id;
    this.targetFrame.setVisible(true);
  }

  private clearTarget() {
    this.targetType = null;
    this.targetId = null;
    this.targetFrame.setVisible(false);
    this.targetRing?.destroy();
    this.targetRing = undefined;
  }

  private getTargetRecord(): { x: number; y: number; hp: number; maxHp: number; name: string } | null {
    if (!this.targetType || !this.targetId) return null;
    if (this.targetType === 'mob') {
      const rec = this.mobs.get(this.targetId);
      if (!rec || rec.state.mapId !== this.currentMapId || !rec.state.alive) return null;
      return { x: rec.state.x, y: rec.state.y, hp: rec.state.hp, maxHp: rec.state.maxHp, name: `[${rec.state.level}] ${rec.state.name}` };
    } else {
      const rec = this.remotePlayers.get(this.targetId);
      if (!rec || rec.state.mapId !== this.currentMapId || rec.state.hp <= 0) return null;
      return { x: rec.state.x, y: rec.state.y, hp: rec.state.hp, maxHp: rec.state.maxHp || MAX_HP, name: `[${rec.state.level ?? 1}] ${rec.state.nickname} (${rec.state.charClass})` };
    }
  }

  private updateTargetUI() {
    const t = this.getTargetRecord();
    if (!t) {
      if (this.targetId) this.clearTarget(); // цель умерла/ушла/недостижима
      return;
    }

    this.targetNameText.setText(t.name);
    const ratio = Phaser.Math.Clamp(t.hp / t.maxHp, 0, 1);
    this.targetHpBarFill.width = (220 - 20) * ratio;

    if (!this.targetRing) {
      this.targetRing = this.add.circle(t.x, t.y, 18).setStrokeStyle(2, 0xffee58, 0.9);
      this.hideFromUI(this.targetRing);
    }
    this.targetRing.setPosition(t.x, t.y);
    this.targetRing.setDepth(t.y - 1);
  }

  private handleTargeting() {
    if (!Phaser.Input.Keyboard.JustDown(this.keyTab)) return;

    interface Candidate { type: 'player' | 'mob'; id: string; x: number; y: number }
    const candidates: Candidate[] = [];

    this.mobs.forEach((rec, id) => {
      if (rec.state.mapId === this.currentMapId && rec.state.alive) {
        candidates.push({ type: 'mob', id, x: rec.state.x, y: rec.state.y });
      }
    });
    this.remotePlayers.forEach((rec, id) => {
      if (rec.state.mapId === this.currentMapId && rec.state.hp > 0) {
        candidates.push({ type: 'player', id, x: rec.state.x, y: rec.state.y });
      }
    });

    if (candidates.length === 0) {
      this.showToast('Нет доступных целей');
      return;
    }

    candidates.sort((a, b) => {
      const da = Phaser.Math.Distance.Between(this.player.x, this.player.y, a.x, a.y);
      const db = Phaser.Math.Distance.Between(this.player.x, this.player.y, b.x, b.y);
      return da - db;
    });

    const currentIndex = candidates.findIndex((c) => c.type === this.targetType && c.id === this.targetId);
    const next = candidates[(currentIndex + 1) % candidates.length];
    this.setTarget(next.type, next.id);
  }

  private showToast(text: string) {
    this.noTargetToast?.destroy();
    this.noTargetToast = this.add.text(this.scale.width / 2, 90, text, {
      fontSize: '13px',
      color: '#ffffff',
      backgroundColor: '#00000090',
      padding: { x: 10, y: 5 }
    }).setOrigin(0.5).setScrollFactor(0).setDepth(10000);
    this.hideFromMain(this.noTargetToast);
    this.tweens.add({
      targets: this.noTargetToast,
      alpha: 0,
      delay: 700,
      duration: 400,
      onComplete: () => this.noTargetToast?.destroy()
    });
  }

  // ---------- Инвентарь ----------

  // Рисует валюту значками (медь/серебро/золото) вместо текстовых
  // подписей — цвет монеты и так понятен без надписи "медь"/"золото".
  // Возвращает созданные объекты (для добавления в нужный контейнер).
  private renderCurrencyIcons(x: number, y: number, totalCopper: number, fontSize = '12px'): Phaser.GameObjects.GameObject[] {
    const { gold, silver, copper } = toCurrency(totalCopper);
    const denominations: { amount: number; color: number }[] = [];
    if (gold > 0) denominations.push({ amount: gold, color: 0xffd700 });
    if (silver > 0 || gold > 0) denominations.push({ amount: silver, color: 0xc0c0c0 });
    denominations.push({ amount: copper, color: 0xb87333 });

    const objects: Phaser.GameObjects.GameObject[] = [];
    let curX = x;
    denominations.forEach((d) => {
      const icon = this.add.circle(curX + 6, y, 6, d.color).setStrokeStyle(1, 0x000000, 0.5);
      const text = this.add.text(curX + 15, y, `${d.amount}`, { fontSize, color: '#ffffff' }).setOrigin(0, 0.5);
      objects.push(icon, text);
      curX += 15 + text.width + 12;
    });
    return objects;
  }

  private buildInventoryPanel() {
    const w = 320, h = 360;
    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.95).setStrokeStyle(2, 0xf0e6d2);
    const title = this.add.text(0, -h / 2 + 22, 'Инвентарь', { fontSize: '18px', color: '#f0e6d2', fontStyle: 'bold' }).setOrigin(0.5);
    const currencyRow = this.add.container(0, -h / 2 + 50);
    currencyRow.setName('currencyRow');
    const closeHint = this.add.text(0, h / 2 - 18, 'Нажми I, чтобы закрыть', { fontSize: '11px', color: '#666666' }).setOrigin(0.5);
    const listContainer = this.add.container(0, -h / 2 + 75);
    listContainer.setName('list');

    this.inventoryPanel = this.add.container(this.scale.width / 2, this.scale.height / 2, [bg, title, currencyRow, listContainer, closeHint])
      .setScrollFactor(0).setDepth(21000).setVisible(false);
  }

  private toggleInventory() {
    this.inventoryOpen = !this.inventoryOpen;
    this.inventoryPanel.setVisible(this.inventoryOpen);
    if (this.inventoryOpen) this.refreshInventoryPanel();
  }

  private refreshInventoryPanel() {
    const currencyRow = this.inventoryPanel.getByName('currencyRow') as Phaser.GameObjects.Container;
    currencyRow.removeAll(true);
    const icons = this.renderCurrencyIcons(-40, 0, this.gold, '13px');
    currencyRow.add(icons);

    const list = this.inventoryPanel.getByName('list') as Phaser.GameObjects.Container;
    list.removeAll(true);

    let row = 0;
    this.inventory.forEach((count, itemId) => {
      if (count <= 0) return;
      const item = ITEMS[itemId];
      if (!item) return;
      const y = row * 34;
      const swatch = this.add.rectangle(-130, y, 18, 18, item.color);
      const label = this.add.text(-110, y, `${item.name} ×${count}`, { fontSize: '12px', color: '#ffffff' }).setOrigin(0, 0.5);
      list.add([swatch, label]);

      if (item.usable) {
        const useBtn = this.add.text(120, y, 'Исп.', {
          fontSize: '10px', color: '#ffffff', backgroundColor: '#2e7d32', padding: { x: 6, y: 3 }
        }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
        useBtn.on('pointerdown', () => this.room?.useItem(itemId));
        list.add(useBtn);
      } else if (item.equipSlot) {
        const equipBtn = this.add.text(120, y, 'Надеть', {
          fontSize: '10px', color: '#ffffff', backgroundColor: '#5c4a2e', padding: { x: 6, y: 3 }
        }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
        equipBtn.on('pointerdown', () => this.room?.equipItem(itemId));
        list.add(equipBtn);
      }
      row++;
    });

    if (row === 0) {
      list.add(this.add.text(0, 10, 'Пусто — иди убей кого-нибудь.', { fontSize: '12px', color: '#666666' }).setOrigin(0.5));
    }
  }

  // ---------- Торговец ----------

  // ---------- Персонаж (статы + слоты экипировки) ----------

  private buildCharacterPanel() {
    const w = 320, h = 380;
    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.95).setStrokeStyle(2, 0xf0e6d2);
    const title = this.add.text(0, -h / 2 + 22, '', { fontSize: '17px', color: '#f0e6d2', fontStyle: 'bold' }).setOrigin(0.5).setName('title');
    const statsText = this.add.text(0, -h / 2 + 52, '', { fontSize: '12px', color: '#cccccc', align: 'center', lineSpacing: 4 }).setOrigin(0.5).setName('stats');

    const xpBarBg = this.add.rectangle(-w / 2 + 20, -h / 2 + 90, w - 40, 10, 0x000000, 0.6).setOrigin(0, 0.5);
    const xpBarFill = this.add.rectangle(-w / 2 + 20, -h / 2 + 90, 0, 10, 0x64b5f6).setOrigin(0, 0.5).setName('xpBarFill');
    const xpText = this.add.text(0, -h / 2 + 90, '', { fontSize: '9px', color: '#ffffff' }).setOrigin(0.5).setName('xpText');

    const slotsHeader = this.add.text(-w / 2 + 20, -h / 2 + 120, 'Снаряжение', { fontSize: '13px', color: '#ffd54f', fontStyle: 'bold' }).setOrigin(0, 0.5);
    const slotsList = this.add.container(0, -h / 2 + 150).setName('slotsList');

    const closeHint = this.add.text(0, h / 2 - 18, 'Нажми C, чтобы закрыть', { fontSize: '11px', color: '#666666' }).setOrigin(0.5);

    this.characterPanel = this.add.container(this.scale.width / 2, this.scale.height / 2,
      [bg, title, statsText, xpBarBg, xpBarFill, xpText, slotsHeader, slotsList, closeHint])
      .setScrollFactor(0).setDepth(21000).setVisible(false);
  }

  private toggleCharacterPanel() {
    this.characterOpen = !this.characterOpen;
    this.characterPanel.setVisible(this.characterOpen);
    if (this.characterOpen) this.refreshCharacterPanel();
  }

  private refreshCharacterPanel() {
    const faction = FACTIONS[this.faction];
    (this.characterPanel.getByName('title') as Phaser.GameObjects.Text).setText(`${faction.className} — уровень ${this.playerLevel}`);

    const need = xpToNextLevel(this.playerLevel);
    const ratio = Phaser.Math.Clamp(this.playerXp / need, 0, 1);
    (this.characterPanel.getByName('xpBarFill') as Phaser.GameObjects.Rectangle).width = (320 - 40) * ratio;
    (this.characterPanel.getByName('xpText') as Phaser.GameObjects.Text).setText(`Опыт: ${this.playerXp} / ${need}`);

    const weaponBonus = ITEMS[this.equipment.get('weapon') ?? '']?.damageBonus ?? 0;
    const hpBonus = Array.from(this.equipment.values()).reduce((sum, id) => sum + (ITEMS[id]?.hpBonus ?? 0), 0);
    (this.characterPanel.getByName('stats') as Phaser.GameObjects.Text).setText(
      `Максимум HP: ${this.localMaxHp} (снаряжение: +${hpBonus})\nБонус урона от оружия: +${weaponBonus}`
    );

    const slotsList = this.characterPanel.getByName('slotsList') as Phaser.GameObjects.Container;
    slotsList.removeAll(true);

    const slotLabels: Record<string, string> = { weapon: 'Оружие', armor: 'Броня', trinket: 'Оберег' };
    (['weapon', 'armor', 'trinket'] as const).forEach((slot, i) => {
      const y = i * 44;
      const itemId = this.equipment.get(slot);
      const item = itemId ? ITEMS[itemId] : null;

      const swatch = this.add.rectangle(-130, y, 30, 30, item?.color ?? 0x2a2a2a).setStrokeStyle(1, 0x666666);
      const slotName = this.add.text(-105, y - 8, slotLabels[slot], { fontSize: '10px', color: '#888888' }).setOrigin(0, 0.5);
      const itemName = this.add.text(-105, y + 8, item ? item.name : '— пусто —', {
        fontSize: '12px', color: item ? '#ffffff' : '#555555'
      }).setOrigin(0, 0.5);
      slotsList.add([swatch, slotName, itemName]);

      if (item) {
        const unequipBtn = this.add.text(130, y, 'Снять', {
          fontSize: '10px', color: '#ffffff', backgroundColor: '#7a2e2e', padding: { x: 6, y: 3 }
        }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
        unequipBtn.on('pointerdown', () => this.room?.unequipItem(slot));
        slotsList.add(unequipBtn);
      }
    });
  }

  private buildVendorPanel() {
    const w = 340, h = 460;
    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.95).setStrokeStyle(2, 0x8e6b3a);
    const title = this.add.text(0, -h / 2 + 22, '', { fontSize: '16px', color: '#f0e6d2', fontStyle: 'bold' }).setOrigin(0.5).setName('title');
    const currencyRow = this.add.container(0, -h / 2 + 46).setName('currencyRow');
    const buyHeader = this.add.text(-w / 2 + 16, -h / 2 + 66, 'Купить', { fontSize: '13px', color: '#ffd54f', fontStyle: 'bold' }).setOrigin(0, 0.5);
    const listContainer = this.add.container(0, -h / 2 + 88).setName('list');
    const sellHeader = this.add.text(-w / 2 + 16, 40, 'Продать', { fontSize: '13px', color: '#ffd54f', fontStyle: 'bold' }).setOrigin(0, 0.5).setName('sellHeader');
    const sellList = this.add.container(0, 62).setName('sellList');
    const closeBtn = this.add.text(0, h / 2 - 20, 'Закрыть', {
      fontSize: '12px', color: '#ffffff', backgroundColor: '#333333', padding: { x: 10, y: 5 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
    closeBtn.on('pointerdown', () => this.closeVendor());

    this.vendorPanel = this.add.container(this.scale.width / 2, this.scale.height / 2,
      [bg, title, currencyRow, buyHeader, listContainer, sellHeader, sellList, closeBtn])
      .setScrollFactor(0).setDepth(21000).setVisible(false);
  }

  private openVendor(vendor: VendorDef) {
    this.currentVendor = vendor;
    this.vendorPanelOpen = true;
    this.vendorPanel.setVisible(true);
    this.refreshVendorPanel();
  }

  private closeVendor() {
    this.vendorPanelOpen = false;
    this.currentVendor = null;
    this.vendorPanel.setVisible(false);
  }

  private refreshVendorPanel() {
    if (!this.currentVendor) return;
    (this.vendorPanel.getByName('title') as Phaser.GameObjects.Text).setText(this.currentVendor.name);

    const currencyRow = this.vendorPanel.getByName('currencyRow') as Phaser.GameObjects.Container;
    currencyRow.removeAll(true);
    currencyRow.add(this.renderCurrencyIcons(-30, 0, this.gold, '12px'));

    const list = this.vendorPanel.getByName('list') as Phaser.GameObjects.Container;
    list.removeAll(true);

    this.currentVendor.stock.forEach((itemId, i) => {
      const item = ITEMS[itemId];
      if (!item) return;
      const y = i * 40;
      const swatch = this.add.rectangle(-130, y, 18, 18, item.color);
      const label = this.add.text(-108, y, `${item.name}`, { fontSize: '12px', color: '#ffffff' }).setOrigin(0, 0.5);
      const priceObjs = this.renderCurrencyIcons(-108, y + 16, item.buyPrice, '10px');
      const canAfford = this.gold >= item.buyPrice;
      const buyBtn = this.add.text(120, y, 'Купить', {
        fontSize: '11px',
        color: canAfford ? '#ffffff' : '#666666',
        backgroundColor: canAfford ? '#2e7d32' : '#333333',
        padding: { x: 8, y: 4 }
      }).setOrigin(0.5).setInteractive({ useHandCursor: canAfford }).setScrollFactor(0);
      if (canAfford) {
        buyBtn.on('pointerdown', () => this.room?.buyFromVendor(this.currentVendor!.id, itemId));
      }
      list.add([swatch, label, ...priceObjs, buyBtn]);
    });

    this.refreshSellList();
  }

  private refreshSellList() {
    if (!this.currentVendor) return;
    const sellList = this.vendorPanel.getByName('sellList') as Phaser.GameObjects.Container;
    sellList.removeAll(true);

    const sellableIds = Array.from(this.inventory.entries()).filter(([itemId, count]) => {
      const item = ITEMS[itemId];
      return item && item.sellPrice > 0 && count > 0;
    });

    if (sellableIds.length === 0) {
      sellList.add(this.add.text(0, 0, 'Нечего продать', { fontSize: '11px', color: '#666666' }).setOrigin(0.5));
      return;
    }

    sellableIds.forEach(([itemId, count], i) => {
      const item = ITEMS[itemId];
      const y = i * 32;
      const swatch = this.add.rectangle(-130, y, 14, 14, item.color);
      const label = this.add.text(-118, y, `${item.name} ×${count}`, { fontSize: '11px', color: '#ffffff' }).setOrigin(0, 0.5);
      const priceObjs = this.renderCurrencyIcons(30, y, item.sellPrice, '10px');
      const sellBtn = this.add.text(140, y, 'Продать', {
        fontSize: '10px', color: '#ffffff', backgroundColor: '#7a5c2e', padding: { x: 6, y: 3 }
      }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
      sellBtn.on('pointerdown', () => this.room?.sellToVendor(this.currentVendor!.id, itemId, 1));
      sellList.add([swatch, label, ...priceObjs, sellBtn]);
    });
  }

  // ---------- Трейд между игроками ----------

  private buildTradeUI() {
    // Всплывающее приглашение
    const iw = 300, ih = 110;
    const ibg = this.add.rectangle(0, 0, iw, ih, 0x14100c, 0.97).setStrokeStyle(2, 0xf0e6d2);
    const itext = this.add.text(0, -25, '', { fontSize: '13px', color: '#ffffff', align: 'center', wordWrap: { width: iw - 30 } }).setOrigin(0.5).setName('text');
    const acceptBtn = this.add.text(-60, 25, 'Принять', {
      fontSize: '12px', color: '#ffffff', backgroundColor: '#2e7d32', padding: { x: 10, y: 5 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0).setName('accept');
    const declineBtn = this.add.text(60, 25, 'Отклонить', {
      fontSize: '12px', color: '#ffffff', backgroundColor: '#7a2e2e', padding: { x: 10, y: 5 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0).setName('decline');

    this.tradeIncomingPanel = this.add.container(this.scale.width / 2, this.scale.height / 2 - 150, [ibg, itext, acceptBtn, declineBtn])
      .setScrollFactor(0).setDepth(22000).setVisible(false);

    // Окно трейда
    const w = 460, h = 380;
    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.97).setStrokeStyle(2, 0xf0e6d2);
    const title = this.add.text(0, -h / 2 + 20, '', { fontSize: '15px', color: '#f0e6d2', fontStyle: 'bold' }).setOrigin(0.5).setName('title');

    const myCol = this.add.container(-w / 4, -h / 2 + 55).setName('myCol');
    const theirCol = this.add.container(w / 4, -h / 2 + 55).setName('theirCol');
    const divider = this.add.rectangle(0, 10, 2, h - 100, 0x444444);

    const myLabel = this.add.text(-w / 4, -h / 2 + 40, 'Моё предложение', { fontSize: '11px', color: '#999999' }).setOrigin(0.5);
    const theirLabel = this.add.text(w / 4, -h / 2 + 40, 'Предложение партнёра', { fontSize: '11px', color: '#999999' }).setOrigin(0.5);

    const readyBtn = this.add.text(-90, h / 2 - 24, 'Готов', {
      fontSize: '13px', color: '#ffffff', backgroundColor: '#555555', padding: { x: 14, y: 6 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0).setName('readyBtn');
    const theirReadyText = this.add.text(90, h / 2 - 24, '', { fontSize: '12px', color: '#999999' }).setOrigin(0.5).setName('theirReadyText');
    const cancelBtn = this.add.text(0, h / 2 - 24, 'Отмена', {
      fontSize: '12px', color: '#ffffff', backgroundColor: '#7a2e2e', padding: { x: 10, y: 5 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);

    readyBtn.on('pointerdown', () => {
      this.myTradeReady = !this.myTradeReady;
      if (this.currentTradeId) this.room?.tradeReady(this.currentTradeId, this.myTradeReady);
      this.refreshTradePanel();
    });
    cancelBtn.on('pointerdown', () => {
      if (this.currentTradeId) this.room?.tradeCancel(this.currentTradeId);
      this.closeTradeWindow();
    });

    this.tradePanel = this.add.container(this.scale.width / 2, this.scale.height / 2, [
      bg, title, myLabel, theirLabel, divider, myCol, theirCol, readyBtn, theirReadyText, cancelBtn
    ]).setScrollFactor(0).setDepth(22000).setVisible(false);
  }

  private showTradeIncoming(fromId: string, fromName: string) {
    const text = this.tradeIncomingPanel.getByName('text') as Phaser.GameObjects.Text;
    text.setText(`${fromName} предлагает обмен`);

    const acceptBtn = this.tradeIncomingPanel.getByName('accept') as Phaser.GameObjects.Text;
    const declineBtn = this.tradeIncomingPanel.getByName('decline') as Phaser.GameObjects.Text;
    acceptBtn.removeAllListeners();
    declineBtn.removeAllListeners();
    acceptBtn.on('pointerdown', () => {
      this.room?.tradeRespond(fromId, true);
      this.tradeIncomingPanel.setVisible(false);
    });
    declineBtn.on('pointerdown', () => {
      this.room?.tradeRespond(fromId, false);
      this.tradeIncomingPanel.setVisible(false);
    });

    this.tradeIncomingPanel.setVisible(true);
  }

  private openTradeWindow(tradeId: string, partnerName: string) {
    this.currentTradeId = tradeId;
    this.tradePartnerName = partnerName;
    this.myTradeOffer = { copper: 0, items: {} };
    this.theirTradeOffer = { copper: 0, items: {} };
    this.myTradeReady = false;
    this.theirTradeReady = false;
    this.tradeOpen = true;
    this.tradePanel.setVisible(true);
    (this.tradePanel.getByName('title') as Phaser.GameObjects.Text).setText(`Обмен с ${partnerName}`);
    this.refreshTradePanel();
  }

  private closeTradeWindow() {
    this.tradeOpen = false;
    this.currentTradeId = null;
    this.tradePanel.setVisible(false);
  }

  private sendMyOfferUpdate() {
    if (this.currentTradeId) {
      this.room?.tradeUpdateOffer(this.currentTradeId, this.myTradeOffer.copper, this.myTradeOffer.items);
    }
    this.myTradeReady = false;
    this.refreshTradePanel();
  }

  private refreshTradePanel() {
    const myCol = this.tradePanel.getByName('myCol') as Phaser.GameObjects.Container;
    const theirCol = this.tradePanel.getByName('theirCol') as Phaser.GameObjects.Container;
    myCol.removeAll(true);
    theirCol.removeAll(true);

    // --- моя колонка: золото со степпером ---
    myCol.add(this.renderCurrencyIcons(-40, 0, this.myTradeOffer.copper, '12px'));
    const steps = [-10, -1, 1, 10];
    steps.forEach((delta, i) => {
      const btn = this.add.text(-60 + i * 40, 20, delta > 0 ? `+${delta}` : `${delta}`, {
        fontSize: '11px', color: '#ffffff', backgroundColor: '#333333', padding: { x: 6, y: 3 }
      }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
      btn.on('pointerdown', () => {
        this.myTradeOffer.copper = Phaser.Math.Clamp(this.myTradeOffer.copper + delta, 0, this.gold);
        this.sendMyOfferUpdate();
      });
      myCol.add(btn);
    });

    // --- моя колонка: предметы ---
    let row = 0;
    this.inventory.forEach((owned, itemId) => {
      if (owned <= 0) return;
      const item = ITEMS[itemId];
      if (!item) return;
      const offered = this.myTradeOffer.items[itemId] ?? 0;
      const y = 50 + row * 26;
      const label = this.add.text(-90, y, `${item.name.slice(0, 12)} ${offered}/${owned}`, { fontSize: '10px', color: '#ffffff' }).setOrigin(0, 0.5);
      const minusBtn = this.add.text(70, y, '−', { fontSize: '12px', color: '#ffffff', backgroundColor: '#333333', padding: { x: 6, y: 1 } }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
      const plusBtn = this.add.text(95, y, '+', { fontSize: '12px', color: '#ffffff', backgroundColor: '#333333', padding: { x: 6, y: 1 } }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0);
      minusBtn.on('pointerdown', () => {
        if (offered <= 0) return;
        this.myTradeOffer.items[itemId] = offered - 1;
        if (this.myTradeOffer.items[itemId] === 0) delete this.myTradeOffer.items[itemId];
        this.sendMyOfferUpdate();
      });
      plusBtn.on('pointerdown', () => {
        if (offered >= owned) return;
        this.myTradeOffer.items[itemId] = offered + 1;
        this.sendMyOfferUpdate();
      });
      myCol.add([label, minusBtn, plusBtn]);
      row++;
    });

    // --- их колонка: только просмотр ---
    theirCol.add(this.renderCurrencyIcons(-40, 0, this.theirTradeOffer.copper, '12px'));
    let trow = 0;
    for (const [itemId, count] of Object.entries(this.theirTradeOffer.items)) {
      if (count <= 0) continue;
      const item = ITEMS[itemId];
      if (!item) continue;
      const y = 50 + trow * 26;
      const label = this.add.text(0, y, `${item.name} ×${count}`, { fontSize: '10px', color: '#ffffff' }).setOrigin(0.5);
      theirCol.add(label);
      trow++;
    }

    const readyBtn = this.tradePanel.getByName('readyBtn') as Phaser.GameObjects.Text;
    readyBtn.setText(this.myTradeReady ? 'Готов ✓' : 'Готов');
    readyBtn.setBackgroundColor(this.myTradeReady ? '#2e7d32' : '#555555');

    const theirReadyText = this.tradePanel.getByName('theirReadyText') as Phaser.GameObjects.Text;
    theirReadyText.setText(this.theirTradeReady ? 'Партнёр готов ✓' : 'Партнёр не готов');
  }

  // ---------- Чат ----------

  private buildChat() {
    const w = 360, h = 150;
    const cx = w / 2 + 10;
    const cy = this.scale.height - h / 2 - 46;
    const bg = this.add.rectangle(0, 0, w, h, 0x0a0a0a, 0.55).setStrokeStyle(1, 0x333333);
    this.chatLog = this.add.container(cx, cy, [bg]).setScrollFactor(0).setDepth(9000);

    const inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.maxLength = 200;
    inputEl.placeholder = 'Enter — написать, /w Ник текст — личное';
    inputEl.style.cssText = 'width:340px;padding:6px 8px;font-size:12px;background:#111418;color:#fff;border:1px solid #555;border-radius:4px;outline:none;font-family:sans-serif;';
    this.chatInputEl = inputEl;

    this.chatInputDom = this.add.dom(cx, this.scale.height - 26, inputEl)
      .setOrigin(0.5).setScrollFactor(0).setDepth(9001);

    // Контейнер, который Phaser создаёт под DOM-элементы, по умолчанию
    // растянут на весь канвас и может перехватывать клики по игре мимо
    // самого поля ввода. Явно ограничиваем интерактивность только полем.
    const domContainer = this.sys.game.domContainer;
    if (domContainer) domContainer.style.pointerEvents = 'none';
    inputEl.style.pointerEvents = 'auto';

    inputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.submitChatInput();
      else if (e.key === 'Escape') inputEl.blur();
    });

    this.input.keyboard!.on('keydown-ENTER', () => {
      if (document.activeElement !== inputEl) inputEl.focus();
    });
  }

  private appendChatLine(text: string, color = '#ffffff') {
    const w = 360;
    const line = this.add.text(-w / 2 + 8, 0, text, { fontSize: '11px', color, wordWrap: { width: w - 16 } });
    this.chatLogLines.push(line);
    this.chatLog.add(line);

    if (this.chatLogLines.length > 40) {
      this.chatLogLines.shift()?.destroy();
    }

    let y = 150 / 2 - 8;
    for (let i = this.chatLogLines.length - 1; i >= 0; i--) {
      const l = this.chatLogLines[i];
      y -= l.height + 2;
      l.setY(y);
    }
  }

  private submitChatInput() {
    const text = this.chatInputEl.value.trim();
    if (!text) {
      this.chatInputEl.blur();
      return;
    }

    if (text.startsWith('/w ')) {
      const rest = text.slice(3);
      const spaceIdx = rest.indexOf(' ');
      if (spaceIdx === -1) {
        this.appendChatLine('Формат: /w Никнейм сообщение', '#ff8888');
      } else {
        const targetName = rest.slice(0, spaceIdx);
        const msg = rest.slice(spaceIdx + 1).trim();
        const targetId = this.findSessionIdByNickname(targetName);
        if (!targetId || !msg) {
          this.appendChatLine(`Игрок «${targetName}» не найден рядом`, '#ff8888');
        } else {
          this.room?.sendWhisper(targetId, msg);
        }
      }
    } else {
      this.room?.sendChat(text);
    }

    this.chatInputEl.value = '';
    this.chatInputEl.blur();
  }

  private findSessionIdByNickname(name: string): string | null {
    for (const [id, rec] of this.remotePlayers) {
      if (rec.state.nickname === name) return id;
    }
    return null;
  }

  private openWhisperTo(name: string) {
    this.chatInputEl.value = `/w ${name} `;
    this.chatInputEl.focus();
  }

  // ---------- Друзья ----------

  private buildFriendsPanel() {
    const w = 260, h = 320;
    const bg = this.add.rectangle(0, 0, w, h, 0x14100c, 0.95).setStrokeStyle(2, 0xf0e6d2);
    const title = this.add.text(0, -h / 2 + 20, 'Друзья', { fontSize: '16px', color: '#f0e6d2', fontStyle: 'bold' }).setOrigin(0.5);
    const note = this.add.text(0, -h / 2 + 40, '(живёт до рестарта сервера — аккаунтов пока нет)', {
      fontSize: '9px', color: '#666666', align: 'center', wordWrap: { width: w - 30 }
    }).setOrigin(0.5);
    const list = this.add.container(0, -h / 2 + 68).setName('list');
    const closeHint = this.add.text(0, h / 2 - 16, 'Нажми F, чтобы закрыть', { fontSize: '11px', color: '#666666' }).setOrigin(0.5);

    this.friendsPanel = this.add.container(this.scale.width / 2, this.scale.height / 2, [bg, title, note, list, closeHint])
      .setScrollFactor(0).setDepth(21000).setVisible(false);

    const iw = 280, ih = 100;
    const ibg = this.add.rectangle(0, 0, iw, ih, 0x14100c, 0.97).setStrokeStyle(2, 0xf0e6d2);
    const itext = this.add.text(0, -22, '', { fontSize: '12px', color: '#ffffff', align: 'center', wordWrap: { width: iw - 30 } }).setOrigin(0.5).setName('text');
    const acceptBtn = this.add.text(-55, 20, 'Принять', {
      fontSize: '11px', color: '#ffffff', backgroundColor: '#2e7d32', padding: { x: 8, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0).setName('accept');
    const declineBtn = this.add.text(55, 20, 'Отклонить', {
      fontSize: '11px', color: '#ffffff', backgroundColor: '#7a2e2e', padding: { x: 8, y: 4 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true }).setScrollFactor(0).setName('decline');

    this.friendIncomingPanel = this.add.container(this.scale.width / 2, this.scale.height / 2 - 260, [ibg, itext, acceptBtn, declineBtn])
      .setScrollFactor(0).setDepth(22000).setVisible(false);
  }

  private toggleFriends() {
    this.friendsOpen = !this.friendsOpen;
    this.friendsPanel.setVisible(this.friendsOpen);
    if (this.friendsOpen) this.room?.requestFriendList();
  }

  private refreshFriendsPanel(list: { name: string; online: boolean }[]) {
    const listContainer = this.friendsPanel.getByName('list') as Phaser.GameObjects.Container;
    listContainer.removeAll(true);

    if (list.length === 0) {
      listContainer.add(
        this.add.text(0, 10, 'Пока никого.\nПКМ по игроку → «Добавить в друзья».', {
          fontSize: '11px', color: '#666666', align: 'center', wordWrap: { width: 220 }
        }).setOrigin(0.5)
      );
      return;
    }

    list.forEach((f, i) => {
      const y = i * 26;
      const dot = this.add.circle(-100, y, 4, f.online ? 0x4caf50 : 0x555555);
      const name = this.add.text(-90, y, f.name, { fontSize: '12px', color: f.online ? '#ffffff' : '#888888' }).setOrigin(0, 0.5);
      listContainer.add([dot, name]);
    });
  }

  private showFriendIncoming(fromId: string, fromName: string) {
    const text = this.friendIncomingPanel.getByName('text') as Phaser.GameObjects.Text;
    text.setText(`${fromName} хочет добавить тебя в друзья`);

    const acceptBtn = this.friendIncomingPanel.getByName('accept') as Phaser.GameObjects.Text;
    const declineBtn = this.friendIncomingPanel.getByName('decline') as Phaser.GameObjects.Text;
    acceptBtn.removeAllListeners();
    declineBtn.removeAllListeners();
    acceptBtn.on('pointerdown', () => {
      this.room?.friendRespond(fromId, true);
      this.friendIncomingPanel.setVisible(false);
    });
    declineBtn.on('pointerdown', () => {
      this.room?.friendRespond(fromId, false);
      this.friendIncomingPanel.setVisible(false);
    });

    this.friendIncomingPanel.setVisible(true);
  }

  // ---------- Контекстное меню (ПКМ по игроку) ----------

  private buildContextMenu() {
    this.contextMenu = this.add.container(0, 0).setScrollFactor(0).setDepth(23000).setVisible(false);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown() && this.contextMenu.visible) {
        this.contextMenu.setVisible(false);
      }
    });
  }

  private openContextMenu(screenX: number, screenY: number, targetId: string, targetName: string) {
    this.contextMenu.removeAll(true);

    const options: { label: string; disabled?: boolean; action?: () => void }[] = [
      { label: 'Добавить в друзья', action: () => { this.room?.friendRequest(targetId); this.showToast('Запрос дружбы отправлен'); } },
      { label: 'Написать в ЛС', action: () => this.openWhisperTo(targetName) },
      { label: 'Торговать', action: () => { this.room?.tradeRequest(targetId); this.showToast('Запрос на обмен отправлен'); } },
      { label: 'Гильдия (скоро)', disabled: true }
    ];

    const w = 190;
    const rowH = 28;
    const h = 10 + options.length * rowH;
    const bg = this.add.rectangle(w / 2, h / 2, w, h, 0x1a1a1a, 0.97).setStrokeStyle(1, 0x666666);
    const nameHeader = this.add.text(w / 2, 12, targetName, { fontSize: '10px', color: '#888888' }).setOrigin(0.5);
    const items: Phaser.GameObjects.GameObject[] = [bg, nameHeader];

    options.forEach((opt, i) => {
      const y = 26 + i * rowH + rowH / 2;
      const txt = this.add.text(14, y, opt.label, { fontSize: '12px', color: opt.disabled ? '#555555' : '#ffffff' }).setOrigin(0, 0.5);
      if (!opt.disabled) {
        txt.setInteractive({ useHandCursor: true }).setScrollFactor(0);
        txt.on('pointerover', () => txt.setColor('#ffd54f'));
        txt.on('pointerout', () => txt.setColor('#ffffff'));
        txt.on('pointerdown', () => {
          opt.action?.();
          this.contextMenu.setVisible(false);
        });
      }
      items.push(txt);
    });

    this.contextMenu.add(items);
    const clampedX = Math.min(screenX, this.scale.width - w - 10);
    const clampedY = Math.min(screenY, this.scale.height - h - 10);
    this.contextMenu.setPosition(clampedX, clampedY);
    this.contextMenu.setVisible(true);
  }

  // ---------- Иконки HUD ----------

  private buildIconBar() {
    const icons: { emoji: string; action: () => void }[] = [
      { emoji: '🎒', action: () => this.toggleInventory() },
      { emoji: '🧍', action: () => this.toggleCharacterPanel() },
      { emoji: '⭐', action: () => this.toggleTalentPanel() },
      { emoji: '👥', action: () => this.toggleFriends() }
    ];
    const size = 42, gap = 6;

    this.iconBarContainer = this.add.container(0, 0).setScrollFactor(0).setDepth(10000);

    icons.forEach((icon, i) => {
      const localX = i * (size + gap);
      const bg = this.add.rectangle(localX, 0, size, size, 0x1a1a1a, 0.85).setStrokeStyle(1, 0x666666)
        .setInteractive({ useHandCursor: true }).setScrollFactor(0);
      const label = this.add.text(localX, 0, icon.emoji, { fontSize: '18px' }).setOrigin(0.5);
      bg.on('pointerdown', icon.action);
      bg.on('pointerover', () => bg.setStrokeStyle(2, 0xffd54f));
      bg.on('pointerout', () => bg.setStrokeStyle(1, 0x666666));
      this.iconBarContainer.add([bg, label]);
    });
  }

  private clearWorld() {
    this.worldObjects.forEach((o) => o.destroy());
    this.worldObjects = [];
    this.portalSprite?.destroy();
    this.portalSprite = undefined;
    this.vendorSprites.forEach((s) => s.destroy());
    this.vendorSprites = [];
  }

  private buildWorld(mapDef: MapDef) {
    const theme = mapDef.faction;
    const decorCount = mapDef.kind === 'home' ? 360 : 160;

    for (let y = 0; y < mapDef.heightTiles; y++) {
      for (let x = 0; x < mapDef.widthTiles; x++) {
        const isPath = y === Math.floor(mapDef.heightTiles / 2);
        const tex = isPath ? `tile_path_${theme}` : `tile_ground_${theme}`;
        const img = this.add.image(x * TILE, y * TILE, tex).setOrigin(0).setDepth(-1000);
        this.worldObjects.push(img);
      }
    }

    for (let i = 0; i < decorCount; i++) {
      const x = Phaser.Math.Between(0, mapDef.widthTiles - 1) * TILE + TILE / 2;
      const y = Phaser.Math.Between(0, mapDef.heightTiles - 1) * TILE + TILE / 2;
      if (Math.abs(y - Math.floor(mapDef.heightTiles / 2) * TILE) < TILE) continue;
      const decor = this.add.image(x, y, `obj_decor_${theme}`);
      decor.setDepth(y);
      this.worldObjects.push(decor);
    }

    const portalPx = { x: mapDef.portal.x * TILE + TILE / 2, y: mapDef.portal.y * TILE + TILE / 2 };
    this.portalSprite = this.add.sprite(portalPx.x, portalPx.y, 'portal').setDepth(portalPx.y);
    this.tweens.add({
      targets: this.portalSprite,
      scale: { from: 0.9, to: 1.1 },
      duration: 900,
      yoyo: true,
      repeat: -1
    });

    VENDORS.filter((v) => v.mapId === mapDef.id).forEach((vendor) => {
      const vx = vendor.x * TILE + TILE / 2;
      const vy = vendor.y * TILE + TILE / 2;
      const sprite = this.add.sprite(vx, vy, 'vendor_npc').setDepth(vy);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', () => this.openVendor(vendor));
      const label = this.add.text(vx, vy - 24, vendor.name, { fontSize: '10px', color: '#ffd700' }).setOrigin(0.5).setDepth(vy);
      this.vendorSprites.push(sprite, label as any);
    });

    // Мир виден только игровой камере — UI-камера его не рисует.
    this.hideFromUI(this.worldObjects);
    this.hideFromUI(this.vendorSprites);
    if (this.portalSprite) this.hideFromUI(this.portalSprite);
  }

  private buildPlayer(mapDef: MapDef) {
    const spawnPx = { x: mapDef.spawn.x * TILE + TILE / 2, y: mapDef.spawn.y * TILE + TILE / 2 };
    const texKey = `player_local_${this.faction}`;

    if (!this.player) {
      this.player = this.physics.add.sprite(spawnPx.x, spawnPx.y, texKey);
      this.player.setCollideWorldBounds(true);
      this.hideFromUI(this.player);
    } else {
      this.player.setTexture(texKey);
      this.player.setPosition(spawnPx.x, spawnPx.y);
    }
    this.physics.world.setBounds(0, 0, mapDef.widthTiles * TILE, mapDef.heightTiles * TILE);

    if (!this.localHpBarBg) {
      this.localHpBarBg = this.add.rectangle(spawnPx.x, spawnPx.y - 24, 28, 4, 0x000000, 0.6).setDepth(20000);
      this.localHpBarFill = this.add.rectangle(spawnPx.x - 14, spawnPx.y - 24, 28, 4, 0x4caf50).setOrigin(0, 0.5).setDepth(20001);
      this.hideFromUI([this.localHpBarBg, this.localHpBarFill]);
    }
  }

  private buildCamera(mapDef: MapDef) {
    this.cameras.main.setBounds(0, 0, mapDef.widthTiles * TILE, mapDef.heightTiles * TILE);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.resizeCameraViewport();
  }

  // UI-камера — отдельная, зум всегда 1x, показывает только HUD
  // (см. hideFromMain/hideFromUI). Игровая камера может свободно
  // зумиться колесом мыши — HUD от этого никак не зависит.
  private setupUiCamera() {
    this.uiCamera = this.cameras.add(0, 0, window.innerWidth, window.innerHeight);
    this.uiCamera.setZoom(1);
    this.uiCamera.setScroll(0, 0);

    this.input.on('wheel', (_pointer: any, _objs: any, _dx: number, deltaY: number) => {
      if (this.isChatFocused()) return;
      const next = Phaser.Math.Clamp(this.cameras.main.zoom - deltaY * 0.001, 0.6, 2.5);
      this.cameras.main.setZoom(next);
    });
  }

  // Игровая камера рисует мир — прячем от неё HUD, иначе он будет
  // дублироваться (один раз зумленным, один раз через uiCamera).
  private hideFromMain(obj: Phaser.GameObjects.GameObject | (Phaser.GameObjects.GameObject | undefined)[] | undefined) {
    if (!obj) return;
    const list = Array.isArray(obj) ? obj.filter((o): o is Phaser.GameObjects.GameObject => !!o) : obj;
    this.cameras.main.ignore(list);
  }

  // UI-камера рисует только HUD — прячем от неё игровой мир, иначе
  // мир отрендерится второй раз без зума прямо под HUD-слоем.
  private hideFromUI(obj: Phaser.GameObjects.GameObject | Phaser.GameObjects.GameObject[]) {
    this.uiCamera?.ignore(obj);
  }

  // Вьюпорт камеры (область канвы, куда она рендерит мир) не всегда
  // сам подхватывает актуальный размер окна — растягиваем явно, иначе
  // остаётся чёрная полоса там, где камера просто не рисует.
  private resizeCameraViewport() {
    this.cameras.main.setViewport(0, 0, window.innerWidth, window.innerHeight);
    this.uiCamera?.setViewport(0, 0, window.innerWidth, window.innerHeight);
  }

  private buildInput() {
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = {
      W: this.input.keyboard!.addKey('W'),
      A: this.input.keyboard!.addKey('A'),
      S: this.input.keyboard!.addKey('S'),
      D: this.input.keyboard!.addKey('D')
    };
    this.keyE = this.input.keyboard!.addKey('E');
    this.skillSlotKeys = [
      this.input.keyboard!.addKey('ONE'),
      this.input.keyboard!.addKey('TWO'),
      this.input.keyboard!.addKey('THREE'),
      this.input.keyboard!.addKey('FOUR')
    ];
    this.keyK = this.input.keyboard!.addKey('K');
    this.keyI = this.input.keyboard!.addKey('I');
    this.keyT = this.input.keyboard!.addKey('T');
    this.keyF = this.input.keyboard!.addKey('F');
    this.keyC = this.input.keyboard!.addKey('C');
    this.input.mouse?.disableContextMenu();
    this.keyTab = this.input.keyboard!.addKey('TAB');
    // Отключаем стандартное поведение Tab в браузере (перевод фокуса),
    // иначе клавиша будет выходить из канваса вместо выбора цели.
    this.input.keyboard!.addCapture('TAB');
  }

  private async connectToServer() {
    this.room = new RoomClient();
    let room;
    try {
      room = await this.room.connect(this.nickname, this.faction);
    } catch (e) {
      console.warn('[Явь] Сервер недоступен, работаем в оффлайн-режиме прототипа:', e);
      return;
    }

    this.ownSessionId = room.sessionId;
    console.log('[Явь] Подключено к серверу, sessionId =', room.sessionId);

    room.onMessage('respawn', (msg: { x: number; y: number }) => {
      this.player.setPosition(msg.x, msg.y);
      this.isDead = false;
      this.player.setAlpha(1);
    });

    room.onMessage('skill_miss', () => {
      this.showToast('Промах — цель слишком далеко');
      this.skillReadyAt = 0; // сервер не тратил откат — не тратим и локально
    });

    room.onMessage('skill_no_resource', () => {
      const rd = RESOURCE_DISPLAY[this.faction];
      this.showToast(`Не хватает ресурса: ${rd.label1}`);
      this.skillReadyAt = 0;
    });

    room.onMessage('level_up', (msg: { level: number }) => {
      this.showToast(`✨ Новый уровень: ${msg.level}!`);
    });

    room.onMessage('skill_fx', (msg: { sessionId: string; mapId: string; fromX: number; fromY: number; toX: number; toY: number }) => {
      if (msg.mapId !== this.currentMapId) return;
      this.playSkillFx(msg.sessionId, msg.fromX, msg.fromY, msg.toX, msg.toY);
    });

    room.onMessage('loot', (msg: { copper: number; itemId: string | null; mobName: string }) => {
      const itemName = msg.itemId ? ITEMS[msg.itemId]?.name : null;
      this.showToast(`+${formatCurrency(msg.copper)}${itemName ? `, +${itemName}` : ''} (${msg.mobName})`);
    });

    room.onMessage('vendor_error', (msg: { reason: string }) => {
      this.showToast(msg.reason);
    });

    room.onMessage('vendor_bought', (msg: { itemId: string }) => {
      this.showToast(`Куплено: ${ITEMS[msg.itemId]?.name ?? msg.itemId}`);
      if (this.vendorPanelOpen) this.refreshVendorPanel();
    });

    room.onMessage('vendor_sold', (msg: { itemId: string; count: number }) => {
      this.showToast(`Продано: ${ITEMS[msg.itemId]?.name ?? msg.itemId} ×${msg.count}`);
      if (this.vendorPanelOpen) this.refreshVendorPanel();
      if (this.inventoryOpen) this.refreshInventoryPanel();
    });

    room.onMessage('item_used', (msg: { itemId: string; healed: number }) => {
      const name = ITEMS[msg.itemId]?.name ?? msg.itemId;
      this.showToast(msg.healed > 0 ? `${name}: +${msg.healed} HP` : `Использовано: ${name}`);
      if (this.inventoryOpen) this.refreshInventoryPanel();
    });

    room.onMessage('trade_incoming', (msg: { fromId: string; fromName: string }) => {
      this.showTradeIncoming(msg.fromId, msg.fromName);
    });

    room.onMessage('trade_declined', () => {
      this.showToast('Партнёр отклонил обмен');
    });

    room.onMessage('trade_open', (msg: { tradeId: string; partnerId: string; partnerName: string }) => {
      this.openTradeWindow(msg.tradeId, msg.partnerName);
    });

    room.onMessage('trade_sync', (msg: { tradeId: string; myOffer: { copper: number; items: Record<string, number> }; theirOffer: { copper: number; items: Record<string, number> }; myReady: boolean; theirReady: boolean }) => {
      if (msg.tradeId !== this.currentTradeId) return;
      this.myTradeOffer = msg.myOffer;
      this.theirTradeOffer = msg.theirOffer;
      this.myTradeReady = msg.myReady;
      this.theirTradeReady = msg.theirReady;
      this.refreshTradePanel();
    });

    room.onMessage('trade_complete', () => {
      this.showToast('Обмен завершён!');
      this.closeTradeWindow();
    });

    room.onMessage('trade_cancelled', (msg: { reason?: string }) => {
      if (this.tradeOpen) this.showToast(msg.reason ?? 'Обмен отменён');
      this.closeTradeWindow();
    });

    room.onMessage('chat_message', (msg: { sessionId: string; nickname: string; text: string }) => {
      const color = msg.sessionId === this.ownSessionId ? '#8ec9ff' : '#ffffff';
      this.appendChatLine(`${msg.nickname}: ${msg.text}`, color);
    });

    room.onMessage('whisper_message', (msg: { fromId: string; fromName: string; text: string }) => {
      this.appendChatLine(`${msg.fromName} → Вам: ${msg.text}`, '#e1bee7');
    });

    room.onMessage('whisper_sent', (msg: { toName: string; text: string }) => {
      this.appendChatLine(`Вам → ${msg.toName}: ${msg.text}`, '#ba68c8');
    });

    room.onMessage('whisper_error', (msg: { reason: string }) => {
      this.appendChatLine(msg.reason, '#ff8888');
    });

    room.onMessage('friend_incoming', (msg: { fromId: string; fromName: string }) => {
      this.showFriendIncoming(msg.fromId, msg.fromName);
    });

    room.onMessage('friend_added', (msg: { name: string }) => {
      this.showToast(`${msg.name} теперь в друзьях`);
      if (this.friendsOpen) this.room?.requestFriendList();
    });

    room.onMessage('friend_declined', (msg: { name: string }) => {
      this.showToast(`${msg.name} отклонил(а) дружбу`);
    });

    room.onMessage('friend_online', (msg: { name: string }) => {
      this.appendChatLine(`${msg.name} в сети`, '#81c784');
      if (this.friendsOpen) this.room?.requestFriendList();
    });

    room.onMessage('friend_offline', () => {
      if (this.friendsOpen) this.room?.requestFriendList();
    });

    room.onMessage('friend_list', (msg: { list: { name: string; online: boolean }[] }) => {
      this.refreshFriendsPanel(msg.list);
    });

    // Актуальный API @colyseus/schema v3 для колбэков состояния — это
    // getStateCallbacks(room), а не room.state.players.onAdd(...)
    // напрямую (последнее было в более старых версиях и сейчас выдаёт
    // "onAdd is not a function"). Прокси сам корректно ждёт гидратации
    // состояния — ручной wait на onStateChange больше не нужен.
    const $ = getStateCallbacks(room);

    try {
      $(room.state).players.onAdd((p: any, sessionId: string) => {
        if (sessionId === room.sessionId) {
          this.localPrevHp = p.hp;
          this.localMaxHp = p.maxHp;
          this.playerLevel = p.level;
          this.playerXp = p.xp;
          this.gold = p.copper;
          this.resource1 = p.resource1;
          this.resource2 = p.resource2;
          if (this.inventoryOpen) this.refreshInventoryPanel();
          p.inventory.forEach((count: number, itemId: string) => this.inventory.set(itemId, count));

          if (p.mapId && p.mapId !== this.currentMapId) {
            this.transitionToMap(p.mapId, p.x, p.y);
          }
          $(p).onChange(() => {
            if (p.mapId !== this.currentMapId) {
              this.transitionToMap(p.mapId, p.x, p.y);
            }
            if (p.hp < this.localPrevHp) {
              this.spawnDamageNumber(this.player.x, this.player.y, this.localPrevHp - p.hp);
              this.isDead = p.hp <= 0;
              this.player.setAlpha(this.isDead ? 0.35 : 1);
            }
            this.localPrevHp = p.hp;
            this.localMaxHp = p.maxHp;
            this.playerLevel = p.level;
            this.playerXp = p.xp;
            this.updateLocalHpBar(p.hp);
            this.gold = p.copper;
            this.resource1 = p.resource1;
            this.resource2 = p.resource2;
            if (this.inventoryOpen) this.refreshInventoryPanel();
            if (this.characterOpen) this.refreshCharacterPanel();
          });

          $(p).inventory.onAdd((count: number, itemId: string) => {
            this.inventory.set(itemId, count);
            if (this.inventoryOpen) this.refreshInventoryPanel();
            if (this.tradeOpen) this.refreshTradePanel();
          });
          $(p).inventory.onChange((count: number, itemId: string) => {
            this.inventory.set(itemId, count);
            if (this.inventoryOpen) this.refreshInventoryPanel();
            if (this.tradeOpen) this.refreshTradePanel();
          });
          $(p).inventory.onRemove((_count: number, itemId: string) => {
            this.inventory.delete(itemId);
            if (this.inventoryOpen) this.refreshInventoryPanel();
            if (this.tradeOpen) this.refreshTradePanel();
          });

          p.equipment.forEach((itemId: string, slot: string) => this.equipment.set(slot, itemId));
          $(p).equipment.onAdd((itemId: string, slot: string) => {
            this.equipment.set(slot, itemId);
            if (this.characterOpen) this.refreshCharacterPanel();
          });
          $(p).equipment.onChange((itemId: string, slot: string) => {
            this.equipment.set(slot, itemId);
            if (this.characterOpen) this.refreshCharacterPanel();
          });
          $(p).equipment.onRemove((_itemId: string, slot: string) => {
            this.equipment.delete(slot);
            if (this.characterOpen) this.refreshCharacterPanel();
          });

          this.updateLocalHpBar(p.hp);
          return;
        }

        const rec: RemoteRecord = { state: p, lastHp: p.hp };
        this.remotePlayers.set(sessionId, rec);
        this.refreshRemoteVisibility(sessionId);
        $(p).onChange(() => {
          if (p.hp < rec.lastHp && rec.sprite) {
            this.spawnDamageNumber(p.x, p.y, rec.lastHp - p.hp);
          }
          rec.lastHp = p.hp;
          this.refreshRemoteVisibility(sessionId);
        });
      });

      $(room.state).players.onRemove((_p: any, sessionId: string) => {
        this.destroyRemoteSprite(sessionId);
        this.remotePlayers.delete(sessionId);
      });
    } catch (e) {
      console.error('[Явь] Не удалось подписаться на players:', e);
    }

    try {
      $(room.state).mobs.onAdd((m: any, mobId: string) => {
        const rec: MobRecord = { state: m, lastHp: m.hp };
        this.mobs.set(mobId, rec);
        this.refreshMobVisibility(mobId);
        $(m).onChange(() => {
          if (m.hp < rec.lastHp && rec.sprite) {
            this.spawnDamageNumber(m.x, m.y, rec.lastHp - m.hp);
          }
          rec.lastHp = m.hp;
          this.refreshMobVisibility(mobId);
        });
      });
    } catch (e) {
      console.error('[Явь] Не удалось подписаться на mobs:', e);
    }
  }

  private updateLocalHpBar(hp: number) {
    if (!this.localHpBarFill) return;
    const ratio = Phaser.Math.Clamp(hp / MAX_HP, 0, 1);
    this.localHpBarFill.width = 28 * ratio;
    this.localHpBarFill.setFillStyle(ratio > 0.4 ? 0x4caf50 : 0xe53935);
  }

  private spawnDamageNumber(x: number, y: number, amount: number) {
    const text = this.add.text(x, y - 30, `-${amount}`, {
      fontSize: '14px',
      color: '#ff5252',
      fontStyle: 'bold'
    }).setOrigin(0.5).setDepth(30000);
    this.hideFromUI(text);
    this.tweens.add({
      targets: text,
      y: y - 60,
      alpha: 0,
      duration: 700,
      onComplete: () => text.destroy()
    });
  }

  private playSkillFx(sessionId: string, fromX: number, fromY: number, toX: number, toY: number) {
    const faction: FactionId = sessionId === this.ownSessionId
      ? this.faction
      : (this.remotePlayers.get(sessionId)?.state.faction ?? this.faction);

    const skill = SKILLS[faction];

    if (skill.shape === 'cleave') {
      this.fxCleave(toX, toY, skill);
    } else if (skill.shape === 'flurry') {
      this.fxFlurry(toX, toY, skill);
    } else {
      this.fxRanged(fromX, fromY, toX, toY, skill);
    }
  }

  private fxCleave(x: number, y: number, skill: SkillDef) {
    const g = this.add.graphics({ x, y }).setDepth(y + 1);
    this.hideFromUI(g);
    g.fillStyle(skill.color, 0.6);
    for (let i = 0; i < 3; i++) {
      const a = Phaser.Math.FloatBetween(0, Math.PI * 2);
      g.slice(0, 0, 22, a, a + 0.9, false);
    }
    g.fillPath();
    this.tweens.add({ targets: g, alpha: 0, scale: 1.4, duration: 220, onComplete: () => g.destroy() });
  }

  private fxFlurry(x: number, y: number, skill: SkillDef) {
    for (let i = 0; i < 4; i++) {
      this.time.delayedCall(i * 60, () => {
        const a = Phaser.Math.FloatBetween(0, Math.PI * 2);
        const g = this.add.graphics({ x, y }).setDepth(y + 1);
        this.hideFromUI(g);
        g.lineStyle(3, skill.color, 0.9);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
        g.strokePath();
        this.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
      });
    }
  }

  private fxRanged(fromX: number, fromY: number, toX: number, toY: number, skill: SkillDef) {
    const g = this.add.graphics().setDepth(Math.max(fromY, toY) + 1);
    this.hideFromUI(g);
    g.lineStyle(3, skill.color, 0.9);
    g.beginPath();
    g.moveTo(fromX, fromY);
    g.lineTo(toX, toY);
    g.strokePath();
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(toX, toY, 6);
    this.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() });
  }

  private refreshRemoteVisibility(sessionId: string) {
    const rec = this.remotePlayers.get(sessionId);
    if (!rec) return;
    const p = rec.state;
    const sameMap = p.mapId === this.currentMapId;

    if (sameMap && !rec.sprite) {
      const sprite = this.add.sprite(p.x, p.y, `player_remote_${p.faction || 'slavic'}`);
      sprite.setDepth(p.y);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        if (pointer.rightButtonDown()) {
          this.openContextMenu(pointer.x, pointer.y, sessionId, p.nickname);
        } else {
          this.setTarget('player', sessionId);
        }
      });
      const label = this.add.text(p.x, p.y - 22, p.nickname, { fontSize: '10px', color: '#ffffff' }).setOrigin(0.5);
      const hpBarBg = this.add.rectangle(p.x, p.y - 30, 24, 3, 0x000000, 0.6).setDepth(20000);
      const hpBarFill = this.add.rectangle(p.x - 12, p.y - 30, 24, 3, 0x4caf50).setOrigin(0, 0.5).setDepth(20001);
      rec.sprite = sprite;
      rec.label = label;
      rec.hpBarBg = hpBarBg;
      rec.hpBarFill = hpBarFill;
      this.hideFromUI([sprite, label, hpBarBg, hpBarFill]);
    } else if (!sameMap && rec.sprite) {
      this.destroyRemoteSprite(sessionId);
    } else if (sameMap && rec.sprite) {
      rec.sprite.setPosition(p.x, p.y);
      rec.sprite.setDepth(p.y);
      rec.sprite.setAlpha(p.hp <= 0 ? 0.35 : 1);
      rec.label?.setPosition(p.x, p.y - 22);
      rec.hpBarBg?.setPosition(p.x, p.y - 30);
      if (rec.hpBarFill) {
        const ratio = Phaser.Math.Clamp(p.hp / MAX_HP, 0, 1);
        rec.hpBarFill.setPosition(p.x - 12, p.y - 30);
        rec.hpBarFill.width = 24 * ratio;
        rec.hpBarFill.setFillStyle(ratio > 0.4 ? 0x4caf50 : 0xe53935);
      }
    }
  }

  private destroyRemoteSprite(sessionId: string) {
    const rec = this.remotePlayers.get(sessionId);
    if (!rec) return;
    rec.sprite?.destroy();
    rec.label?.destroy();
    rec.hpBarBg?.destroy();
    rec.hpBarFill?.destroy();
    rec.sprite = undefined;
    rec.label = undefined;
    rec.hpBarBg = undefined;
    rec.hpBarFill = undefined;
  }

  private refreshMobVisibility(mobId: string) {
    const rec = this.mobs.get(mobId);
    if (!rec) return;
    const m = rec.state;
    const visible = m.mapId === this.currentMapId && m.alive;

    if (visible && !rec.sprite) {
      const scale = Phaser.Math.Clamp(0.8 + m.maxHp / 200, 0.8, 1.4);
      const sprite = this.add.sprite(m.x, m.y, 'mob_generic').setScale(scale);
      sprite.setDepth(m.y);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', () => this.setTarget('mob', mobId));
      const label = this.add.text(m.x, m.y - 26 * scale, `[${m.level}] ${m.name}`, { fontSize: '10px', color: '#ffb3b3' }).setOrigin(0.5);
      const hpBarBg = this.add.rectangle(m.x, m.y - 34 * scale, 26, 3, 0x000000, 0.6).setDepth(20000);
      const hpBarFill = this.add.rectangle(m.x - 13, m.y - 34 * scale, 26, 3, 0xff5252).setOrigin(0, 0.5).setDepth(20001);
      rec.sprite = sprite;
      rec.label = label;
      rec.hpBarBg = hpBarBg;
      rec.hpBarFill = hpBarFill;
      this.hideFromUI([sprite, label, hpBarBg, hpBarFill]);
    } else if (!visible && rec.sprite) {
      this.destroyMobSprite(mobId);
    } else if (visible && rec.sprite) {
      const scale = rec.sprite.scale;
      rec.sprite.setPosition(m.x, m.y);
      rec.sprite.setDepth(m.y);
      rec.label?.setPosition(m.x, m.y - 26 * scale);
      rec.hpBarBg?.setPosition(m.x, m.y - 34 * scale);
      if (rec.hpBarFill) {
        const ratio = Phaser.Math.Clamp(m.hp / m.maxHp, 0, 1);
        rec.hpBarFill.setPosition(m.x - 13, m.y - 34 * scale);
        rec.hpBarFill.width = 26 * ratio;
      }
    }
  }

  private destroyMobSprite(mobId: string) {
    const rec = this.mobs.get(mobId);
    if (!rec) return;
    rec.sprite?.destroy();
    rec.label?.destroy();
    rec.hpBarBg?.destroy();
    rec.hpBarFill?.destroy();
    rec.sprite = undefined;
    rec.label = undefined;
    rec.hpBarBg = undefined;
    rec.hpBarFill = undefined;
  }

  private transitionToMap(mapId: string, x: number, y: number) {
    this.currentMapId = mapId;
    const mapDef = MAPS[mapId];
    this.faction = mapDef.faction;

    this.clearWorld();
    this.buildWorld(mapDef);
    this.player.setTexture(`player_local_${this.faction}`);
    this.player.setPosition(x, y);
    this.buildCamera(mapDef);
    this.clearTarget();
    if (this.vendorPanelOpen) this.closeVendor();

    this.remotePlayers.forEach((_rec, sessionId) => this.refreshRemoteVisibility(sessionId));
    this.mobs.forEach((_rec, mobId) => this.refreshMobVisibility(mobId));
  }

  update(_time: number, _delta: number) {
    if (this.isChatFocused()) {
      // Печатаем в чат — геймплейный ввод (WASD, скиллы, Tab и т.д.)
      // должен молчать, иначе будет двигать персонажа/бить скиллы
      // прямо во время набора текста.
      this.player.setVelocity(0, 0);
      this.updateTargetUI();
      this.updateLocalHpBarPosition();
      this.updateUnitFrame();
      this.updateMinimap();
      return;
    }

    this.handleMovement();
    this.handlePortal();
    this.handleTargeting();
    this.handleSkillInput();
    this.handleEconomyHotkeys();
    this.updateTargetUI();
    this.updateLocalHpBarPosition();
    this.updateUnitFrame();
    this.updateMinimap();
  }

  private isChatFocused(): boolean {
    return document.activeElement === this.chatInputEl;
  }

  private handleEconomyHotkeys() {
    if (Phaser.Input.Keyboard.JustDown(this.keyI)) {
      this.toggleInventory();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyC)) {
      this.toggleCharacterPanel();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyF)) {
      this.toggleFriends();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyT)) {
      if (this.tradeOpen) {
        // T повторно — ничего не делаем, окно закрывается кнопкой "Отмена"
      } else if (this.targetType === 'player' && this.targetId) {
        this.room?.tradeRequest(this.targetId);
        this.showToast('Запрос на обмен отправлен');
      } else {
        this.showToast('Выбери игрока как цель для обмена (клик или Tab)');
      }
    }
  }

  private updateLocalHpBarPosition() {
    this.localHpBarBg?.setPosition(this.player.x, this.player.y - 24);
    if (this.localHpBarFill) {
      this.localHpBarFill.x = this.player.x - 14;
      this.localHpBarFill.y = this.player.y - 24;
    }
  }

  private handleSkillInput() {
    if (Phaser.Input.Keyboard.JustDown(this.keyK)) {
      this.toggleTalentPanel();
    }

    if (this.isDead) return;

    // Пока изучен только слот 1 — остальные зарезервированы под будущие
    // способности класса (см. дерево талантов).
    if (Phaser.Input.Keyboard.JustDown(this.skillSlotKeys[0])) {
      if (!this.targetType || !this.targetId) {
        this.showToast('Нет цели — выбери мышью или клавишей Tab');
        return;
      }
      if (this.time.now < this.skillReadyAt) return;

      const skill = SKILLS[this.faction];
      this.skillReadyAt = this.time.now + skill.cooldownMs;
      this.room?.useSkill(this.targetType, this.targetId);
    }
  }

  private portalArmed = true; // сброшен = только что телепортировались, ждём выхода из радиуса

  private handlePortal() {
    const mapDef = MAPS[this.currentMapId];
    const portalPx = { x: mapDef.portal.x * TILE + TILE / 2, y: mapDef.portal.y * TILE + TILE / 2 };
    const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, portalPx.x, portalPx.y);
    const near = dist <= PORTAL_RADIUS;
    this.portalPrompt.setVisible(near);

    if (!near) {
      this.portalArmed = true;
      return;
    }

    if (this.portalArmed) {
      this.portalArmed = false; // предотвращаем повторную отправку, пока стоим в радиусе
      this.room?.usePortal();
    }

    // E остаётся как явный дублирующий способ (на случай если игрок
    // предпочитает управлять руками, а не полагаться на авто-триггер).
    if (Phaser.Input.Keyboard.JustDown(this.keyE)) {
      this.room?.usePortal();
    }
  }

  private handleMovement() {
    if (this.isDead) {
      this.player.setVelocity(0, 0);
      return;
    }

    const left = this.cursors.left.isDown || this.wasd.A.isDown;
    const right = this.cursors.right.isDown || this.wasd.D.isDown;
    const up = this.cursors.up.isDown || this.wasd.W.isDown;
    const down = this.cursors.down.isDown || this.wasd.S.isDown;

    let vx = 0;
    let vy = 0;
    if (left) vx -= 1;
    if (right) vx += 1;
    if (up) vy -= 1;
    if (down) vy += 1;

    if (vx !== 0 && vy !== 0) {
      vx *= Math.SQRT1_2;
      vy *= Math.SQRT1_2;
    }

    this.player.setVelocity(vx * SPEED, vy * SPEED);
    this.player.setDepth(this.player.y);

    if (vx !== 0 || vy !== 0) {
      const dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : (vy > 0 ? 'down' : 'up');
      this.lastDir = dir;
      this.room?.sendMove(this.player.x, this.player.y, dir);
    }
  }
}
