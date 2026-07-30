// Зеркало server/src/config/progression.ts — только для отображения
// (сам расчёт левелапа авторитетно делает сервер).
export function xpToNextLevel(level: number): number {
  return 80 + level * 40;
}
