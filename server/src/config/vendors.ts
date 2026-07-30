export interface VendorDef {
  id: string;
  mapId: string;
  name: string;
  x: number; // тайл
  y: number;
  stock: string[]; // id предметов из ITEMS с buyPrice > 0
}

export const VENDORS: VendorDef[] = [
  { id: 'vendor_slavic', mapId: 'home_slavic', name: 'Купец Ставр', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot', 'rusty_sword', 'leather_armor', 'lucky_charm'] },
  { id: 'vendor_china', mapId: 'home_china', name: 'Торговец Ли', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot', 'rusty_sword', 'leather_armor', 'lucky_charm'] },
  { id: 'vendor_ussr', mapId: 'home_ussr', name: 'Завхоз Кузьмич', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot', 'rusty_sword', 'leather_armor', 'lucky_charm'] }
];
