import type { FactionId } from './factions';

export type FxShape = 'cleave' | 'flurry' | 'ranged';

export interface SkillDef {
  name: string;
  cooldownMs: number;
  range: number;
  color: number;
  shape: FxShape;
}

export const SKILLS: Record<FactionId, SkillDef> = {
  slavic: { name: 'Богатырский замах', cooldownMs: 1500, range: 80, color: 0xdaa520, shape: 'cleave' },
  china: { name: 'Вихрь ударов', cooldownMs: 900, range: 70, color: 0xffd54f, shape: 'flurry' },
  ussr: { name: 'Прицельный залп', cooldownMs: 2000, range: 260, color: 0xff5252, shape: 'ranged' }
};
