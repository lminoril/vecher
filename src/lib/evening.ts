import type { EveningFilters, HistoryEntry, Item } from '../types';

export const DEFAULT_FILTERS: EveningFilters = {
  time: 120,
  mood: null,
  type: 'any',
};

/**
 * Кандидаты для подбора: только то, что ещё не освоено, подходит по времени,
 * формату и (если выбрано) настроению.
 */
export function getCandidates(items: Item[], filters: EveningFilters): Item[] {
  return items.filter((item) => {
    if (item.status === 'done') return false;
    if (filters.type !== 'any' && item.type !== filters.type) return false;
    if (item.durationMin > filters.time) return false;
    if (filters.mood && !item.moods.includes(filters.mood)) return false;
    return true;
  });
}

/**
 * Взвешенный случайный выбор. Избранное имеет чуть больший вес,
 * а недавно выбранные вечера по возможности не повторяются.
 */
export function pickEvening(
  candidates: Item[],
  history: HistoryEntry[],
  random: () => number = Math.random,
): Item | null {
  if (candidates.length === 0) return null;

  const recentIds = new Set(
    history
      .slice(0, 5)
      .map((entry) => entry.itemId)
      .filter(Boolean),
  );

  let pool = candidates.filter((item) => !recentIds.has(item.id));
  if (pool.length === 0) pool = candidates;

  // Не предлагаем только что выбранное, если есть альтернатива.
  const lastId = history[0]?.itemId;
  if (pool.length > 1) {
    const withoutLast = pool.filter((item) => item.id !== lastId);
    if (withoutLast.length > 0) pool = withoutLast;
  }

  const weights = pool.map((item) => (item.favorite ? 1.7 : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const roll = Math.min(Math.max(random(), 0), 0.999999999) * total;

  let cursor = 0;
  for (let index = 0; index < pool.length; index += 1) {
    cursor += weights[index];
    if (roll < cursor) return pool[index];
  }

  return pool[pool.length - 1];
}

export function normalizeQuery(query: string): string {
  return query.trim().toLocaleLowerCase('ru');
}

export function matchesQuery(item: Item, query: string): boolean {
  const needle = normalizeQuery(query);
  if (!needle) return true;
  return [item.title, item.creator, item.genre, item.note]
    .join(' ')
    .toLocaleLowerCase('ru')
    .includes(needle);
}
