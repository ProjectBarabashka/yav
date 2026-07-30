export type FactionId = 'slavic' | 'china' | 'ussr';

export const TILE = 32;
export const MAP_TILES_W = 80;
export const MAP_TILES_H = 60;

export interface Portal {
  x: number;
  y: number;
  targetMapId: string;
  targetX: number;
  targetY: number;
}

export interface MapDef {
  id: string;
  faction: FactionId;
  widthTiles: number;
  heightTiles: number;
  spawn: { x: number; y: number };
  portal: Portal;
}

function makeFactionMaps(faction: FactionId): MapDef[] {
  const neutralId = `neutral_${faction}`;
  const homeId = `home_${faction}`;
  return [
    {
      id: neutralId,
      faction,
      widthTiles: MAP_TILES_W,
      heightTiles: MAP_TILES_H,
      spawn: { x: 40, y: 30 },
      portal: { x: 74, y: 30, targetMapId: homeId, targetX: 8, targetY: 30 }
    },
    {
      id: homeId,
      faction,
      widthTiles: MAP_TILES_W,
      heightTiles: MAP_TILES_H,
      spawn: { x: 40, y: 30 },
      portal: { x: 4, y: 30, targetMapId: neutralId, targetX: 70, targetY: 30 }
    }
  ];
}

export const MAPS: Record<string, MapDef> = Object.fromEntries(
  [...makeFactionMaps('slavic'), ...makeFactionMaps('china'), ...makeFactionMaps('ussr')].map((m) => [m.id, m])
);

export function startingMapId(faction: FactionId): string {
  return `neutral_${faction}`;
}

// Радиус (в пикселях), в пределах которого разрешено активировать портал —
// защита от активации портала телепортом/читом издалека.
export const PORTAL_TRIGGER_RADIUS = TILE * 1.5;
