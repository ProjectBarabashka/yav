import type { FactionId } from './factions';

export type ResourceMode = 'bar' | 'pips';

export interface ResourceDisplay {
  max1: number;
  label1: string;
  mode1: ResourceMode;
  color1: number;
  max2?: number;
  label2?: string;
  color2?: number;
}

// Ресурс класса — визуальное отражение серверной механики (см.
// server/src/config/skills.ts -> RESOURCES). Смысл значений там же:
//   slavic — энергия (полоса)
//   china  — заряды удара (дискретные "пипсы")
//   ussr   — патроны (пипсы) + разогрев от попаданий (полоса)
export const RESOURCE_DISPLAY: Record<FactionId, ResourceDisplay> = {
  slavic: { max1: 100, label1: 'Энергия', mode1: 'bar', color1: 0xffca28 },
  china: { max1: 7, label1: 'Заряды', mode1: 'pips', color1: 0x4fc3f7 },
  ussr: { max1: 12, label1: 'Патроны', mode1: 'pips', color1: 0xbdbdbd, max2: 100, label2: 'Разогрев', color2: 0xff5722 }
};
