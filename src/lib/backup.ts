import { MEDIA } from './meta';
import { MEDIA_TYPES, MOOD_IDS, STATUSES, TONE_IDS } from '../types';
import type { HistoryEntry, Item, MediaType, MoodId, Status, ToneId } from '../types';

export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: 'vecher';
  version: number;
  exportedAt: string;
  items: Item[];
  history: HistoryEntry[];
}

export type ImportMode = 'replace' | 'merge';

const MEDIA_SET = new Set<string>(MEDIA_TYPES);
const MOOD_SET = new Set<string>(MOOD_IDS);
const STATUS_SET = new Set<string>(STATUSES);
const TONE_SET = new Set<string>(TONE_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function optionalUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function parseItem(value: unknown, index: number): Item {
  const label = `Карточка №${index + 1}`;
  if (!isRecord(value)) throw new Error(`${label}: ожидался объект.`);
  const type = typeof value.type === 'string' && MEDIA_SET.has(value.type)
    ? (value.type as MediaType)
    : null;
  if (!type) throw new Error(`${label}: неизвестный формат.`);
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const title = typeof value.title === 'string' ? value.title.trim() : '';
  if (!id || !title) throw new Error(`${label}: не хватает названия или идентификатора.`);
  if (typeof value.status !== 'string' || !STATUS_SET.has(value.status)) {
    throw new Error(`${label}: неизвестный статус.`);
  }
  if (typeof value.durationMin !== 'number' || !Number.isFinite(value.durationMin) || value.durationMin <= 0) {
    throw new Error(`${label}: некорректная длительность.`);
  }
  if (!Array.isArray(value.moods) || value.moods.length === 0) {
    throw new Error(`${label}: не указано настроение.`);
  }
  const moods = value.moods.filter(
    (mood): mood is MoodId => typeof mood === 'string' && MOOD_SET.has(mood),
  );
  if (moods.length === 0) throw new Error(`${label}: неизвестное настроение.`);

  let year: number | null = null;
  if (value.year !== null && value.year !== undefined) {
    if (typeof value.year !== 'number' || !Number.isInteger(value.year) || value.year < 1000 || value.year > 2200) {
      throw new Error(`${label}: некорректный год.`);
    }
    year = value.year;
  }

  const ratingRaw = typeof value.rating === 'number' && Number.isFinite(value.rating) ? value.rating : 0;
  const musicKind =
    type === 'music' && (value.musicKind === 'track' || value.musicKind === 'album')
      ? value.musicKind
      : undefined;
  const now = Date.now();
  const createdAt = typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : now;
  const updatedAt = typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : createdAt;

  return {
    id,
    title,
    creator: optionalText(value.creator).trim(),
    type,
    genre: optionalText(value.genre).trim(),
    year,
    durationMin: Math.round(value.durationMin),
    moods: [...new Set(moods)],
    status: value.status as Status,
    rating: Math.min(5, Math.max(0, Math.round(ratingRaw * 2) / 2)),
    note: optionalText(value.note),
    favorite: Boolean(value.favorite),
    tone: typeof value.tone === 'string' && TONE_SET.has(value.tone)
      ? (value.tone as ToneId)
      : MEDIA[type].defaultTone,
    symbol: typeof value.symbol === 'string' && value.symbol.trim()
      ? value.symbol.slice(0, 16)
      : MEDIA[type].defaultSymbol,
    ...(optionalUrl(value.coverUrl) ? { coverUrl: optionalUrl(value.coverUrl) } : {}),
    ...(optionalUrl(value.catalogId) ? { catalogId: optionalUrl(value.catalogId) } : {}),
    ...(musicKind ? { musicKind } : {}),
    createdAt,
    updatedAt,
  };
}

function parseHistory(value: unknown, index: number): HistoryEntry {
  const label = `Запись истории №${index + 1}`;
  if (!isRecord(value)) throw new Error(`${label}: ожидался объект.`);
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const title = typeof value.title === 'string' ? value.title.trim() : '';
  if (!id || !title) throw new Error(`${label}: не хватает данных.`);
  const type = typeof value.type === 'string' && MEDIA_SET.has(value.type)
    ? (value.type as MediaType)
    : null;
  if (!type) throw new Error(`${label}: неизвестный формат.`);
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) {
    throw new Error(`${label}: некорректная дата.`);
  }
  const coverUrl = optionalUrl(value.coverUrl);
  return {
    id,
    itemId: optionalText(value.itemId),
    title,
    type,
    tone: typeof value.tone === 'string' && TONE_SET.has(value.tone)
      ? (value.tone as ToneId)
      : MEDIA[type].defaultTone,
    symbol: typeof value.symbol === 'string' && value.symbol.trim()
      ? value.symbol.slice(0, 16)
      : MEDIA[type].defaultSymbol,
    ...(coverUrl ? { coverUrl } : {}),
    at: value.at,
  };
}

export function createBackup(items: Item[], history: HistoryEntry[]): BackupFile {
  return {
    app: 'vecher',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    items,
    history,
  };
}

export function serializeBackup(items: Item[], history: HistoryEntry[]): string {
  return JSON.stringify(createBackup(items, history), null, 2);
}

/** Читает и проверяет выгрузку. Бросает понятную ошибку, если файл не подходит. */
export function parseBackup(raw: string): BackupFile {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Вставь текст выгрузки или выбери JSON-файл.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Не получилось прочитать JSON. Проверь, что выгрузка скопирована целиком.');
  }

  if (!isRecord(parsed) || parsed.app !== 'vecher') {
    throw new Error('Это не выгрузка «Вечера». Нужен файл, созданный в настройках приложения.');
  }
  if (typeof parsed.version !== 'number' || parsed.version > BACKUP_VERSION) {
    throw new Error('Эта выгрузка создана более новой версией «Вечера». Обнови приложение и попробуй снова.');
  }
  if (!Array.isArray(parsed.items) || !Array.isArray(parsed.history)) {
    throw new Error('В выгрузке не хватает полки или истории.');
  }

  const items = parsed.items.map(parseItem);
  const itemIds = new Set<string>();
  for (const item of items) {
    if (itemIds.has(item.id)) throw new Error('В выгрузке повторяются id карточек. Файл повреждён.');
    itemIds.add(item.id);
  }
  const history = parsed.history.map(parseHistory);

  return {
    app: 'vecher',
    version: BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    items,
    history,
  };
}

export function mergeItems(current: Item[], incoming: Item[]): Item[] {
  const byId = new Map<string, Item>();
  for (const item of current) byId.set(item.id, item);
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) byId.set(item.id, item);
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

export function mergeHistory(current: HistoryEntry[], incoming: HistoryEntry[]): HistoryEntry[] {
  const byId = new Map<string, HistoryEntry>();
  for (const entry of current) byId.set(entry.id, entry);
  for (const entry of incoming) byId.set(entry.id, entry);
  return [...byId.values()].sort((a, b) => b.at - a.at);
}
