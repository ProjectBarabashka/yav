import type { FactionId } from './factions';

export const TILE = 32;
export const MAP_TILES_W = 80;
export const MAP_TILES_H = 60;

export interface MapTheme {
  ground: number;
  path: number;
  decor: number;
}

// Цветовые темы окружения по фракциям. Пока это просто тонированные
// плейсхолдеры — когда появятся тайлсеты/арт, сюда добавляем texture key
// вместо цвета, GameScene менять почти не придётся.
export const THEMES: Record<FactionId, MapTheme> = {
  slavic: { ground: 0x2e4d2e, path: 0x6b5a45, decor: 0x1f5c2e },
  china: { ground: 0x1b5e20, path: 0x9e9e9e, decor: 0xb71c1c },
  ussr: { ground: 0x545454, path: 0x3a3a3a, decor: 0x37474f }
};

export type MapKind = 'neutral' | 'home';

export interface Portal {
  x: number; // тайл
  y: number;
  targetMapId: string;
  targetX: number; // тайл на целевой карте
  targetY: number;
}

export interface MapDef {
  id: string;
  faction: FactionId;
  kind: MapKind;
  title: string;
  widthTiles: number;
  heightTiles: number;
  spawn: { x: number; y: number }; // точка входа при первом коннекте (только для neutral)
  portal: Portal;
}

function makeFactionMaps(faction: FactionId, titleNeutral: string, titleHome: string): MapDef[] {
  const neutralId = `neutral_${faction}`;
  const homeId = `home_${faction}`;
  return [
    {
      id: neutralId,
      faction,
      kind: 'neutral',
      title: titleNeutral,
      widthTiles: MAP_TILES_W,
      heightTiles: MAP_TILES_H,
      spawn: { x: 40, y: 30 },
      portal: { x: 74, y: 30, targetMapId: homeId, targetX: 8, targetY: 30 }
    },
    {
      id: homeId,
      faction,
      kind: 'home',
      title: titleHome,
      widthTiles: MAP_TILES_W,
      heightTiles: MAP_TILES_H,
      spawn: { x: 40, y: 30 },
      portal: { x: 4, y: 30, targetMapId: neutralId, targetX: 70, targetY: 30 }
    }
  ];
}

export const MAPS: Record<string, MapDef> = Object.fromEntries(
  [
    ...makeFactionMaps('slavic', 'Пограничье Яви', 'Славянская весь'),
    ...makeFactionMaps('china', 'Застава Династии', 'Небесный удел'),
    ...makeFactionMaps('ussr', 'Индустриальный рубеж', 'Красный посёлок')
  ].map((m) => [m.id, m])
);

export function startingMapId(faction: FactionId): string {
  return `neutral_${faction}`;
}
