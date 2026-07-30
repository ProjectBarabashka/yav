import type { FactionId } from './maps';

export interface SkillDef {
  name: string;
  cooldownMs: number;
  range: number;      // px
  damage: number;
}

// Баланс — черновой, креативный директор вправе менять цифры не трогая код.
// Ближники (slavic/china) — короткий радиус (нужно подойти вплотную).
// Дальник (ussr) — большой радиус (прицельный выстрел издалека).
export const SKILLS: Record<FactionId, SkillDef> = {
  slavic: { name: 'Богатырский замах', cooldownMs: 1500, range: 80, damage: 20 },
  china: { name: 'Вихрь ударов', cooldownMs: 900, range: 70, damage: 12 },
  ussr: { name: 'Прицельный залп', cooldownMs: 2000, range: 260, damage: 25 }
};

export const MAX_HP = 100;
export const RESPAWN_DELAY_MS = 3000;

export interface ResourceConfig {
  max1: number;
  cost1: number;
  regen1PerSec: number; // может быть дробным — расход/реген целыми игрок не заметит, копится плавно
  max2?: number;
  regen2PerSec?: number; // угасание resource2 (только ussr)
  heatPerHit?: number;   // прирост resource2 за удачный удар (только ussr)
}

// Ресурс класса — не просто число из воздуха, а игровая механика:
//   slavic — энергия, плавно тратится/восстанавливается (классика ближников)
//   china  — заряды удара, целые, копятся медленно (нельзя долбить нон-стоп)
//   ussr   — патроны (ограничивают спам) + разогрев (награда за меткость:
//            чем больше подряд попал, тем больше урон, но он всё время
//            остывает сам по себе, в бою и вне боя)
export const RESOURCES: Record<FactionId, ResourceConfig> = {
  slavic: { max1: 100, cost1: 30, regen1PerSec: 12 },
  china: { max1: 7, cost1: 1, regen1PerSec: 7 / 12 },
  ussr: { max1: 12, cost1: 1, regen1PerSec: 12 / 45, max2: 100, regen2PerSec: 6, heatPerHit: 15 }
};
