export interface MobDef {
  id: string;         // уникальный id спавна на карте
  name: string;
  level: number;
  mapId: string;
  spawnX: number;      // тайл
  spawnY: number;
  wanderRadius: number; // px от точки спавна
  aggroRadius: number;   // px — если игрок подошёл ближе, моб атакует
  maxHp: number;
  damage: number;       // урон атаки моба по игроку
  respawnMs: number;
}

// По паре мобов на локацию — тематически привязаны к фракции карты.
// Креативный директор волен переименовывать/перебалансировать без
// изменения кода — просто правь эти объекты.
export const MOBS: MobDef[] = [
  // --- Пограничье Яви (neutral_slavic) ---
  { id: 'sl_n_wolf_1', name: 'Лесной волк', level: 2, mapId: 'neutral_slavic', spawnX: 24, spawnY: 16, wanderRadius: 180, aggroRadius: 160, maxHp: 40, damage: 5, respawnMs: 8000 },
  { id: 'sl_n_wolf_2', name: 'Лесной волк', level: 2, mapId: 'neutral_slavic', spawnX: 56, spawnY: 44, wanderRadius: 180, aggroRadius: 160, maxHp: 40, damage: 5, respawnMs: 8000 },
  { id: 'sl_n_upyr_1', name: 'Упырь-падальщик', level: 3, mapId: 'neutral_slavic', spawnX: 40, spawnY: 12, wanderRadius: 140, aggroRadius: 175, maxHp: 60, damage: 8, respawnMs: 12000 },

  // --- Славянская весь (home_slavic) ---
  { id: 'sl_h_domovoy_1', name: 'Хмурый домовой', level: 3, mapId: 'home_slavic', spawnX: 30, spawnY: 20, wanderRadius: 120, aggroRadius: 175, maxHp: 30, damage: 4, respawnMs: 6000 },
  { id: 'sl_h_medved_1', name: 'Медведь-шатун', level: 6, mapId: 'home_slavic', spawnX: 50, spawnY: 40, wanderRadius: 200, aggroRadius: 220, maxHp: 90, damage: 12, respawnMs: 15000 },

  // --- Застава Династии (neutral_china) ---
  { id: 'ch_n_bandit_1', name: 'Разбойник границы', level: 2, mapId: 'neutral_china', spawnX: 24, spawnY: 16, wanderRadius: 180, aggroRadius: 160, maxHp: 45, damage: 6, respawnMs: 8000 },
  { id: 'ch_n_bandit_2', name: 'Разбойник границы', level: 2, mapId: 'neutral_china', spawnX: 56, spawnY: 44, wanderRadius: 180, aggroRadius: 160, maxHp: 45, damage: 6, respawnMs: 8000 },
  { id: 'ch_n_spirit_1', name: 'Голодный дух', level: 3, mapId: 'neutral_china', spawnX: 40, spawnY: 12, wanderRadius: 140, aggroRadius: 175, maxHp: 55, damage: 7, respawnMs: 12000 },

  // --- Небесный удел (home_china) ---
  { id: 'ch_h_guard_1', name: 'Отступник-страж', level: 4, mapId: 'home_china', spawnX: 30, spawnY: 20, wanderRadius: 120, aggroRadius: 190, maxHp: 65, damage: 9, respawnMs: 10000 },
  { id: 'ch_h_tiger_1', name: 'Горный тигр', level: 6, mapId: 'home_china', spawnX: 50, spawnY: 40, wanderRadius: 200, aggroRadius: 220, maxHp: 95, damage: 13, respawnMs: 15000 },

  // --- Индустриальный рубеж (neutral_ussr) ---
  { id: 'us_n_mutant_1', name: 'Заводской мутант', level: 2, mapId: 'neutral_ussr', spawnX: 24, spawnY: 16, wanderRadius: 180, aggroRadius: 160, maxHp: 50, damage: 7, respawnMs: 8000 },
  { id: 'us_n_mutant_2', name: 'Заводской мутант', level: 2, mapId: 'neutral_ussr', spawnX: 56, spawnY: 44, wanderRadius: 180, aggroRadius: 160, maxHp: 50, damage: 7, respawnMs: 8000 },
  { id: 'us_n_drone_1', name: 'Сбойный дрон', level: 2, mapId: 'neutral_ussr', spawnX: 40, spawnY: 12, wanderRadius: 140, aggroRadius: 160, maxHp: 35, damage: 9, respawnMs: 9000 },

  // --- Красный посёлок (home_ussr) ---
  { id: 'us_h_deserter_1', name: 'Дезертир', level: 4, mapId: 'home_ussr', spawnX: 30, spawnY: 20, wanderRadius: 120, aggroRadius: 190, maxHp: 55, damage: 8, respawnMs: 10000 },
  { id: 'us_h_golem_1', name: 'Бронированный голем', level: 7, mapId: 'home_ussr', spawnX: 50, spawnY: 40, wanderRadius: 200, aggroRadius: 235, maxHp: 110, damage: 15, respawnMs: 18000 }
];
