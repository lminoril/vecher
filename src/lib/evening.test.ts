import { describe, expect, it } from 'vitest';
import { createSeedItems } from '../data/seed';
import type { HistoryEntry, Item } from '../types';
import {
  DEFAULT_FILTERS,
  getCandidates,
  matchesQuery,
  pickEvening,
} from './evening';

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    title: `Вещь ${id}`,
    creator: '',
    type: 'movie',
    genre: '',
    year: null,
    durationMin: 60,
    moods: ['cozy'],
    status: 'want',
    rating: 0,
    note: '',
    favorite: false,
    tone: 'amber',
    symbol: '🎬',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function historyEntry(itemId: string, index: number): HistoryEntry {
  return {
    id: `h-${index}`,
    itemId,
    title: itemId,
    type: 'movie',
    tone: 'amber',
    symbol: '🎬',
    at: index,
  };
}

describe('getCandidates', () => {
  const items = createSeedItems(1_700_000_000_000);

  it('returns the expected number of candidates for the default evening', () => {
    const candidates = getCandidates(items, DEFAULT_FILTERS);
    expect(candidates).toHaveLength(13);
  });

  it('never suggests something already done', () => {
    const candidates = getCandidates(items, DEFAULT_FILTERS);
    expect(candidates.some((item) => item.id === 'inception')).toBe(false);
    expect(candidates.some((item) => item.id === 'random-access-memories')).toBe(false);
    expect(candidates.every((item) => item.status !== 'done')).toBe(true);
  });

  it('filters by time, format and mood', () => {
    const short = getCandidates(items, { time: 60, mood: null, type: 'any' });
    expect(short.map((item) => item.id).sort()).toEqual(
      [
        'billie-album',
        'currents',
        'dark-side',
        'gruppa-krovi',
        'in-rainbows',
        'stardew-valley',
        'unpacking',
      ].sort(),
    );

    const music = getCandidates(items, { time: 180, mood: null, type: 'music' });
    expect(music).toHaveLength(5);
    expect(music.every((item) => item.type === 'music')).toBe(true);

    const cozyHour = getCandidates(items, { time: 60, mood: 'cozy', type: 'any' });
    expect(cozyHour.map((item) => item.id).sort()).toEqual(
      ['in-rainbows', 'stardew-valley', 'unpacking'].sort(),
    );

    const nothing = getCandidates(items, { time: 60, mood: 'laugh', type: 'any' });
    expect(nothing).toEqual([]);
  });
});

describe('pickEvening', () => {
  it('returns null when there is nothing to pick from', () => {
    expect(pickEvening([], [])).toBeNull();
  });

  it('uses favorite weight and a predictable random source', () => {
    const a = makeItem('a');
    const b = makeItem('b', { favorite: true });
    // Вес a = 1, вес b = 1.7, сумма = 2.7.
    expect(pickEvening([a, b], [], () => 0.2)?.id).toBe('a');
    expect(pickEvening([a, b], [], () => 0.6)?.id).toBe('b');
  });

  it('avoids recently chosen evenings when there is an alternative', () => {
    const a = makeItem('a');
    const b = makeItem('b');
    const c = makeItem('c');
    const history = [historyEntry('a', 1)];
    expect(pickEvening([a, b, c], history, () => 0)?.id).toBe('b');
    expect(pickEvening([a, b, c], [], () => 0)?.id).toBe('a');
  });

  it('does not immediately repeat the last item if there is another one', () => {
    const a = makeItem('a');
    const b = makeItem('b');
    const history = [historyEntry('a', 1), historyEntry('x', 2)];
    expect(pickEvening([a, b], history, () => 0)?.id).toBe('b');
  });

  it('falls back to the full pool if everything was chosen recently', () => {
    const a = makeItem('a');
    const b = makeItem('b');
    const history = [historyEntry('a', 1), historyEntry('b', 2)];
    expect(pickEvening([a, b], history, () => 0)?.id).toBe('b');
    expect(pickEvening([a], [historyEntry('a', 1)], () => 0)?.id).toBe('a');
  });

  it('stays inside the candidate list for any random value', () => {
    const a = makeItem('a');
    const b = makeItem('b', { favorite: true });
    for (const random of [0, 0.25, 0.5, 0.75, 0.999999, 1]) {
      const picked = pickEvening([a, b], [], () => random);
      expect(['a', 'b']).toContain(picked?.id);
    }
  });
});

describe('matchesQuery', () => {
  const items = createSeedItems(1_700_000_000_000);

  it('finds by title, creator or genre regardless of case', () => {
    expect(items.filter((item) => matchesQuery(item, 'ДЮНА')).map((item) => item.id)).toEqual([
      'dune-two',
    ]);
    expect(items.filter((item) => matchesQuery(item, 'radiohead')).map((item) => item.id)).toEqual([
      'in-rainbows',
    ]);
    expect(items.filter((item) => matchesQuery(item, 'детектив')).map((item) => item.id)).toEqual([
      'knives-out',
    ]);
  });

  it('returns everything for an empty or whitespace-only query', () => {
    for (const item of items) {
      expect(matchesQuery(item, '')).toBe(true);
      expect(matchesQuery(item, '   ')).toBe(true);
    }
    expect(items.filter((item) => matchesQuery(item, 'нет-такого-слова'))).toEqual([]);
  });
});
