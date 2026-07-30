export interface VendorDef {
  id: string;
  mapId: string;
  name: string;
  x: number;
  y: number;
  stock: string[];
}

export const VENDORS: VendorDef[] = [
  { id: 'vendor_slavic', mapId: 'home_slavic', name: 'Купец Ставр', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot'] },
  { id: 'vendor_china', mapId: 'home_china', name: 'Торговец Ли', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot'] },
  { id: 'vendor_ussr', mapId: 'home_ussr', name: 'Завхоз Кузьмич', x: 36, y: 28, stock: ['healing_herb', 'iron_ingot'] }
];
