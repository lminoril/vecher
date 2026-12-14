import { describe, expect, it } from 'vitest';
import { createSeedHistory, createSeedItems } from '../data/seed';
import {
  BACKUP_VERSION,
  createBackup,
  mergeHistory,
  mergeItems,
  parseBackup,
  serializeBackup,
} from './backup';
import type { HistoryEntry, Item } from '../types';

const now = 1_800_000_000_000;

describe('backup: экспорт и импорт', () => {
  it('сериализует и читает полку с историей без потерь', () => {
    const items = createSeedItems(now);
    items[0] = {
      ...items[0],
      coverUrl: 'https://example.com/poster.jpg',
      catalogId: 'cine-tt0000001',
    };
    const history = createSeedHistory(now);
    const raw = serializeBackup(items, history);
    const parsed = parseBackup(raw);

    expect(parsed.app).toBe('vecher');
    expect(parsed.version).toBe(BACKUP_VERSION);
    expect(parsed.items).toHaveLength(items.length);
    expect(parsed.history).toHaveLength(history.length);
    expect(parsed.items[0].coverUrl).toBe('https://example.com/poster.jpg');
    expect(parsed.items[0].catalogId).toBe('cine-tt0000001');
    expect(parsed.items[1].note).toBe(items[1].note);
    expect(parsed.history[0].at).toBe(history[0].at);
  });

  it('принимает пустую полку и пустую историю', () => {
    const parsed = parseBackup(serializeBackup([], []));
    expect(parsed.items).toEqual([]);
    expect(parsed.history).toEqual([]);
  });

  it('отклоняет не-JSON, чужой файл, битую карточку и новую версию', () => {
    expect(() => parseBackup('')).toThrow(/Вставь текст/);
    expect(() => parseBackup('not json')).toThrow(/JSON/);
    expect(() => parseBackup('{"app":"other"}')).toThrow(/не выгрузка/);
    expect(() => parseBackup('{"app":"vecher","version":99,"items":[],"history":[]}')).toThrow(/более новой/);

    const base = createBackup(createSeedItems(now), []);
    const broken = structuredClone(base) as unknown as { items: Record<string, unknown>[] };
    delete broken.items[0].title;
    expect(() => parseBackup(JSON.stringify(broken))).toThrow(/не хватает названия/);

    const noMoods = structuredClone(base) as unknown as { items: Record<string, unknown>[] };
    noMoods.items[0].moods = [];
    expect(() => parseBackup(JSON.stringify(noMoods))).toThrow(/настроение/);

    const duplicate = structuredClone(base);
    duplicate.items.push(duplicate.items[0]);
    expect(() => parseBackup(JSON.stringify(duplicate))).toThrow(/повторяются/);
  });

  it('дополняет старую карточку недостающими полями', () => {
    const minimal = {
      id: 'old-1',
      title: 'Старая карточка',
      type: 'movie',
      status: 'want',
      durationMin: 90,
      moods: ['cozy'],
    };
    const parsed = parseBackup(JSON.stringify({
      app: 'vecher',
      version: 1,
      items: [minimal],
      history: [],
    }));
    const item = parsed.items[0];
    expect(item.favorite).toBe(false);
    expect(item.rating).toBe(0);
    expect(item.creator).toBe('');
    expect(item.tone).toBe('coral');
    expect(item.symbol).toBe('🎬');
  });

  it('сливает по id: более свежая карточка побеждает, лишние записи сохраняются', () => {
    const items = createSeedItems(now);
    const current: Item[] = [items[0], items[1]];
    const incoming: Item[] = [
      { ...items[1], title: 'Новое название', updatedAt: now + 10 },
      { ...items[2], id: 'new-item', createdAt: now + 10 },
    ];
    const merged = mergeItems(current, incoming);
    expect(merged).toHaveLength(3);
    expect(merged.find((item) => item.id === items[1].id)?.title).toBe('Новое название');
    expect(merged.some((item) => item.id === 'new-item')).toBe(true);

    const old: HistoryEntry[] = [{ ...createSeedHistory(now)[0], id: 'h1', at: 1 }];
    const fresh: HistoryEntry[] = [
      { ...old[0], at: 3 },
      { ...old[0], id: 'h2', at: 2 },
    ];
    const history = mergeHistory(old, fresh);
    expect(history.map((entry) => entry.id)).toEqual(['h1', 'h2']);
    expect(history[0].at).toBe(3);
    expect(history).toHaveLength(2);
  });
});
