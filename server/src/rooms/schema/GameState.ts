import { Schema, type, MapSchema } from '@colyseus/schema';

/**
 * Player — состояние одного персонажа, которое сервер
 * авторитетно синхронизирует со всеми клиентами в комнате.
 * Сюда позже добавляются: hp/mp, экипировка, активные баффы,
 * текущий скилл в анимации и т.д.
 */
export class Player extends Schema {
  @type('number') x: number = 0;
  @type('number') y: number = 0;
  @type('string') dir: string = 'down';
  @type('string') nickname: string = '';
  @type('string') charClass: string = '';
  @type('string') faction: string = '';
  @type('string') mapId: string = '';
  @type('number') hp: number = 100;
  @type('number') maxHp: number = 100;
  @type('number') copper: number = 0; // вся валюта хранится в меди, медь/серебро/золото — только для отображения
  @type({ map: 'number' }) inventory = new MapSchema<number>(); // itemId -> количество

  // Ресурс класса. Смысл зависит от фракции:
  //   slavic — энергия (0..100, тратится/восстанавливается плавно)
  //   china  — заряды удара (0..7, целое число)
  //   ussr   — патроны (0..12, целое число)
  @type('number') resource1: number = 0;
  // Только у ussr: "разогрев" (0..100) — растёт от попаданий, увеличивает
  // урон, сам по себе постоянно угасает вне зависимости от боя.
  @type('number') resource2: number = 0;

  @type('number') level: number = 1;
  @type('number') xp: number = 0;
  // Слот ('weapon'/'armor'/'trinket') -> itemId надетого предмета.
  @type({ map: 'string' }) equipment = new MapSchema<string>();
}

export class Mob extends Schema {
  @type('string') defId: string = '';
  @type('string') name: string = '';
  @type('number') level: number = 1;
  @type('string') mapId: string = '';
  @type('number') x: number = 0;
  @type('number') y: number = 0;
  @type('number') hp: number = 0;
  @type('number') maxHp: number = 0;
  @type('boolean') alive: boolean = true;
}

export class GameState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Mob }) mobs = new MapSchema<Mob>();
}
