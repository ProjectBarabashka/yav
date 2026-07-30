export type FactionId = 'slavic' | 'china' | 'ussr';

export interface FactionDef {
  id: FactionId;
  title: string;       // название фракции
  className: string;   // название стартового класса
  color: number;        // основной цвет спрайта/акцентов
  accent: number;       // вторичный цвет (для UI, порталов и т.д.)
  tagline: string;      // короткое описание для экрана выбора
}

// Плейсхолдер-лор — креативный директор (это ты) волен переименовать
// фракции/классы как угодно, менять нужно только здесь, код их не хардкодит.
export const FACTIONS: Record<FactionId, FactionDef> = {
  slavic: {
    id: 'slavic',
    title: 'Родъ',
    className: 'Богатырь',
    color: 0xdaa520,
    accent: 0x2e4d2e,
    tagline: 'Сила земли и предков'
  },
  china: {
    id: 'china',
    title: 'Небесная Династия',
    className: 'Ушу-монах',
    color: 0xc62828,
    accent: 0xffd54f,
    tagline: 'Дисциплина тела и духа'
  },
  ussr: {
    id: 'ussr',
    title: 'Советский Альянс',
    className: 'Красноармеец',
    color: 0xb0413e,
    accent: 0x757575,
    tagline: 'Воля стали и коллектива'
  }
};

export const FACTION_LIST: FactionDef[] = Object.values(FACTIONS);
