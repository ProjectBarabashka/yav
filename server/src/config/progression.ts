export const BASE_MAX_HP = 100;
export const HP_PER_LEVEL = 10;

// Сколько опыта нужно для перехода С этого уровня на следующий.
export function xpToNextLevel(level: number): number {
  return 80 + level * 40;
}

// Опыт за убийство моба — зависит от уровня моба, не от игрока
// (мобы на 5+ уровней выше почти невозможно забить соло на старте —
// баланс черновой, крутить тут).
export function xpForMobKill(mobLevel: number): number {
  return 15 + mobLevel * 12;
}

export function maxHpForLevel(level: number): number {
  return BASE_MAX_HP + (level - 1) * HP_PER_LEVEL;
}
