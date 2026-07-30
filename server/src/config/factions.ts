import type { FactionId } from './maps';

export const FACTION_CLASS: Record<FactionId, string> = {
  slavic: 'Богатырь',
  china: 'Ушу-монах',
  ussr: 'Красноармеец'
};

export function resolveFaction(input: unknown): FactionId {
  if (input === 'slavic' || input === 'china' || input === 'ussr') return input;
  return 'slavic'; // безопасный дефолт, если клиент прислал мусор
}
