import { Client, Room } from 'colyseus.js';

// Если клиент открыт через отдельный dev-сервер Vite (порт 5173,
// обычный "npm run dev" при разработке) — сервер всегда на localhost:2567.
// Иначе (клиент отдан ЭТИМ ЖЕ сервером — прод-режим или доступ через
// туннель/публичный IP для тестеров) — подключаемся на тот же host:port,
// откуда загружена страница, с авто-выбором ws/wss под http/https.
const isViteDevServer = window.location.port === '5173';
const SERVER_URL = isViteDevServer
  ? 'ws://localhost:2567'
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

export interface RemotePlayerState {
  x: number;
  y: number;
  nickname: string;
  charClass: string;
  faction: string;
  mapId: string;
}

export class RoomClient {
  private client: Client;
  public room: Room | null = null;

  constructor() {
    this.client = new Client(SERVER_URL);
  }

  async connect(nickname: string, faction: string): Promise<Room> {
    this.room = await this.client.joinOrCreate('game_room', { nickname, faction });
    return this.room;
  }

  sendMove(x: number, y: number, dir: string) {
    this.room?.send('move', { x, y, dir });
  }

  usePortal() {
    this.room?.send('use_portal');
  }

  useSkill(targetType: 'player' | 'mob', targetId: string) {
    this.room?.send('use_skill', { targetType, targetId });
  }

  buyFromVendor(vendorId: string, itemId: string) {
    this.room?.send('vendor_buy', { vendorId, itemId });
  }

  sellToVendor(vendorId: string, itemId: string, count: number) {
    this.room?.send('vendor_sell', { vendorId, itemId, count });
  }

  useItem(itemId: string) {
    this.room?.send('use_item', { itemId });
  }

  equipItem(itemId: string) {
    this.room?.send('equip_item', { itemId });
  }

  unequipItem(slot: string) {
    this.room?.send('unequip_item', { slot });
  }

  tradeRequest(targetId: string) {
    this.room?.send('trade_request', { targetId });
  }

  tradeRespond(fromId: string, accept: boolean) {
    this.room?.send('trade_respond', { fromId, accept });
  }

  tradeUpdateOffer(tradeId: string, copper: number, items: Record<string, number>) {
    this.room?.send('trade_update_offer', { tradeId, copper, items });
  }

  tradeReady(tradeId: string, ready: boolean) {
    this.room?.send('trade_ready', { tradeId, ready });
  }

  tradeCancel(tradeId: string) {
    this.room?.send('trade_cancel', { tradeId });
  }

  sendChat(text: string) {
    this.room?.send('chat_send', { text });
  }

  sendWhisper(targetId: string, text: string) {
    this.room?.send('whisper_send', { targetId, text });
  }

  friendRequest(targetId: string) {
    this.room?.send('friend_request', { targetId });
  }

  friendRespond(fromId: string, accept: boolean) {
    this.room?.send('friend_respond', { fromId, accept });
  }

  requestFriendList() {
    this.room?.send('friend_list');
  }

  disconnect() {
    this.room?.leave();
  }
}
