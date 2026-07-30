export type EquipSlot = 'weapon' | 'armor' | 'trinket';

export interface ItemDef {
  id: string;
  name: string;
  color: number;
  buyPrice: number;
  sellPrice: number;
  description: string;
  equipSlot?: EquipSlot;
  hpBonus?: number;
  damageBonus?: number;
  usable?: boolean;
}

export const ITEMS: Record<string, ItemDef> = {
  wolf_pelt: { id: 'wolf_pelt', name: 'Волчья шкура', color: 0x8d6e63, buyPrice: 0, sellPrice: 40, description: 'Плотная шкура, ценится скорняками.' },
  spirit_dust: { id: 'spirit_dust', name: 'Духовная пыль', color: 0xba68c8, buyPrice: 0, sellPrice: 60, description: 'Остаётся после нечисти и духов.' },
  scrap_metal: { id: 'scrap_metal', name: 'Металлолом', color: 0x90a4ae, buyPrice: 0, sellPrice: 30, description: 'Ржавые детали, годятся на переплавку.' },
  healing_herb: { id: 'healing_herb', name: 'Целебная трава', color: 0x66bb6a, buyPrice: 120, sellPrice: 50, description: 'Восстанавливает 40 HP.', usable: true },
  iron_ingot: { id: 'iron_ingot', name: 'Железный слиток', color: 0xb0bec5, buyPrice: 300, sellPrice: 150, description: 'Основа для будущего крафта.' },
  silk_ribbon: { id: 'silk_ribbon', name: 'Шёлковая лента', color: 0xe91e8c, buyPrice: 0, sellPrice: 80, description: 'Тонкая работа, ценится на востоке.' },
  rusty_sword: { id: 'rusty_sword', name: 'Ржавый клинок', color: 0x9e9e9e, buyPrice: 250, sellPrice: 100, description: '+4 к урону скилла.', equipSlot: 'weapon', damageBonus: 4 },
  leather_armor: { id: 'leather_armor', name: 'Кожаный доспех', color: 0x6d4c41, buyPrice: 280, sellPrice: 120, description: '+25 к максимальному HP.', equipSlot: 'armor', hpBonus: 25 },
  lucky_charm: { id: 'lucky_charm', name: 'Оберег удачи', color: 0xffd54f, buyPrice: 220, sellPrice: 90, description: '+15 к максимальному HP.', equipSlot: 'trinket', hpBonus: 15 }
};

// ---------- Валюта: медь / серебро / золото ----------
// Сервер хранит всё как единое число "медь"; здесь только форматирование
// для отображения. 100 меди = 1 серебро, 100 серебра = 1 золото.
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

export function formatCurrency(totalCopper: number): string {
  const { gold, silver, copper } = toCurrency(totalCopper);
  const parts: string[] = [];
  if (gold > 0) parts.push(`${gold}З`);
  if (silver > 0 || gold > 0) parts.push(`${silver}С`);
  parts.push(`${copper}М`);
  return parts.join(' ');
}
