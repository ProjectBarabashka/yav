export type EquipSlot = 'weapon' | 'armor' | 'trinket';

export interface ItemDef {
  id: string;
  name: string;
  color: number; // для плейсхолдер-иконки
  sellPrice: number; // сколько дают NPC при продаже (в меди)
  buyPrice: number;  // сколько стоит у торговца (в меди, 0 = не продаётся торговцем)
  description: string;
  equipSlot?: EquipSlot;   // если задано — предмет можно надеть
  hpBonus?: number;         // бонус к максимальному HP при экипировке
  damageBonus?: number;     // бонус к урону скилла при экипировке (только weapon)
  usable?: boolean;         // если задано — можно "использовать" из инвентаря
  healAmount?: number;      // для usable-предметов с лечением
}

// Общий пул предметов — пока безликие "материалы", под будущий крафт,
// плюс базовое стартовое снаряжение и расходники. Креативный директор
// может переименовать/добавить без изменения кода движка экономики.
export const ITEMS: Record<string, ItemDef> = {
  wolf_pelt: { id: 'wolf_pelt', name: 'Волчья шкура', color: 0x8d6e63, sellPrice: 40, buyPrice: 0, description: 'Плотная шкура, ценится скорняками.' },
  spirit_dust: { id: 'spirit_dust', name: 'Духовная пыль', color: 0xba68c8, sellPrice: 60, buyPrice: 0, description: 'Остаётся после нечисти и духов.' },
  scrap_metal: { id: 'scrap_metal', name: 'Металлолом', color: 0x90a4ae, sellPrice: 30, buyPrice: 0, description: 'Ржавые детали, годятся на переплавку.' },
  healing_herb: {
    id: 'healing_herb', name: 'Целебная трава', color: 0x66bb6a, sellPrice: 50, buyPrice: 120,
    description: 'Восстанавливает 40 HP при использовании.', usable: true, healAmount: 40
  },
  iron_ingot: { id: 'iron_ingot', name: 'Железный слиток', color: 0xb0bec5, sellPrice: 150, buyPrice: 300, description: 'Основа для будущего крафта снаряжения.' },
  silk_ribbon: { id: 'silk_ribbon', name: 'Шёлковая лента', color: 0xe91e8c, sellPrice: 80, buyPrice: 0, description: 'Тонкая работа, высоко ценится на востоке.' },

  rusty_sword: {
    id: 'rusty_sword', name: 'Ржавый клинок', color: 0x9e9e9e, sellPrice: 100, buyPrice: 250,
    description: 'Простое оружие. +4 к урону скилла.', equipSlot: 'weapon', damageBonus: 4
  },
  leather_armor: {
    id: 'leather_armor', name: 'Кожаный доспех', color: 0x6d4c41, sellPrice: 120, buyPrice: 280,
    description: 'Лёгкая броня. +25 к максимальному HP.', equipSlot: 'armor', hpBonus: 25
  },
  lucky_charm: {
    id: 'lucky_charm', name: 'Оберег удачи', color: 0xffd54f, sellPrice: 90, buyPrice: 220,
    description: 'Славянский оберег. +15 к максимальному HP.', equipSlot: 'trinket', hpBonus: 15
  }
};

// Общий лут-пул для мобов (пока один на всех — простая точка входа,
// потом можно привязать конкретные предметы к конкретным мобам).
export const COMMON_LOOT_POOL = ['wolf_pelt', 'spirit_dust', 'scrap_metal', 'healing_herb', 'iron_ingot', 'silk_ribbon'];
export const LOOT_DROP_CHANCE = 0.35;

// ---------- Валюта: медь / серебро / золото ----------
// Храним всё как единое целое число "медь" — так проще математика
// (сложение/вычитание без переносов между разрядами), а в медь/серебро/
// золото форматируем только для отображения.
// 100 меди = 1 серебро, 100 серебра = 1 золото (10000 меди = 1 золото).
export const COPPER_PER_SILVER = 100;
export const SILVER_PER_GOLD = 100;
export const COPPER_PER_GOLD = COPPER_PER_SILVER * SILVER_PER_GOLD;

export interface CurrencyBreakdown {
  gold: number;
  silver: number;
  copper: number;
}

export function toCurrency(totalCopper: number): CurrencyBreakdown {
  const gold = Math.floor(totalCopper / COPPER_PER_GOLD);
  const silver = Math.floor((totalCopper % COPPER_PER_GOLD) / COPPER_PER_SILVER);
  const copper = totalCopper % COPPER_PER_SILVER;
  return { gold, silver, copper };
}

export function rollCurrencyDrop(maxHp: number): number {
  // Мобы роняют только медь и (у крепких мобов) немного серебра —
  // ни один моб не должен ронять золото, это бы обесценило экономику.
  // Потолок специально далеко от 1 золота (10000 меди).
  const base = Math.round(maxHp * 3);
  const variance = Math.max(1, Math.round(base * 0.4));
  const amount = Math.max(5, base + Math.floor(Math.random() * variance * 2) - variance);
  return Math.min(amount, 450); // хардкап — даже с самого жирного моба не больше ~4 серебра
}

export function rollLootItem(): string | null {
  if (Math.random() > LOOT_DROP_CHANCE) return null;
  return COMMON_LOOT_POOL[Math.floor(Math.random() * COMMON_LOOT_POOL.length)];
}
