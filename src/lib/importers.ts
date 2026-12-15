import { strFromU8, unzipSync } from 'fflate';
import type { CatalogItem, Item, MediaType } from '../types';

export interface LetterboxdImportResult {
  kind: 'letterboxd';
  items: Item[];
  watched: number;
  watchlist: number;
  rated: number;
  skipped: number;
}

export interface SpotifyImportResult {
  kind: 'spotify';
  items: Item[];
  tracks: number;
  albums: number;
  skipped: number;
}

export type LibraryImportResult = LetterboxdImportResult | SpotifyImportResult;

const MOVIE_TONES = ['coral', 'amber', 'rose', 'plum', 'ocean', 'violet', 'mint', 'night'] as const;
const MUSIC_TONES = ['mint', 'lime', 'amber', 'plum', 'rose', 'ocean', 'violet'] as const;

function normalizeTitle(value: string): string {
  return value
    .toLocaleLowerCase('ru')
    .replace(/[’'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function parseYear(value: string): number | null {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) && number >= 1880 && number <= 2100 ? number : null;
}

function parseDate(value: string, fallback: number): number {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : fallback;
}

function parseCsv(text: string): Record<string, string>[] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  const headers = (rows.shift() ?? []).map((header) => header.trim().toLowerCase());
  return rows.map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, (cells[index] ?? '').trim()])),
  );
}

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

interface LetterboxdFilm {
  key: string;
  slug: string;
  title: string;
  year: number | null;
  status: 'want' | 'done';
  rating: number;
  date: number;
}

function filmKey(row: Record<string, string>): string {
  const uri = row['letterboxd uri'] ?? '';
  const match = uri.match(/\/film\/([^/?#]+)/i);
  if (match) return match[1].toLowerCase();
  return `${normalizeTitle(row.name ?? '')}-${row.year ?? ''}`;
}

function filmSlug(key: string): string {
  const clean = key.replace(/[^a-z0-9-]/g, '').slice(0, 70);
  return clean || stableHash(key);
}

function letterboxdItem(
  film: LetterboxdFilm,
  index: number,
  now: number,
  catalog?: Map<string, CatalogItem>,
): Item {
  const matched = catalog?.get(`${normalizeTitle(film.title)}|${film.year ?? ''}`);
  return {
    id: `letterboxd-${filmSlug(film.slug)}`,
    title: film.title,
    creator: matched?.creator ?? '',
    type: 'movie',
    genre: matched?.genre ?? '',
    year: film.year,
    durationMin: matched?.durationMin ?? 120,
    moods: matched ? [...matched.moods] : ['deep'],
    status: film.status,
    rating: film.rating,
    note: matched?.description ?? '',
    favorite: false,
    tone: matched?.tone ?? MOVIE_TONES[index % MOVIE_TONES.length],
    symbol: '🎬',
    ...(matched ? { coverUrl: matched.coverUrl, catalogId: matched.id } : {}),
    createdAt: now - index * 1000,
    updatedAt: now,
  };
}

/**
 * Импорт экспорта Letterboxd (ZIP из Settings → Import & Export → Export Your Data)
 * или отдельного CSV. Возвращает карточки для добавления/обновления на полке.
 */
export function parseLetterboxdExport(
  filename: string,
  bytes: Uint8Array,
  options: { now?: number; catalog?: CatalogItem[] } = {},
): LetterboxdImportResult {
  const now = options.now ?? Date.now();
  const csvFiles: Record<string, string> = {};
  if (isZip(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      throw new Error('Не получилось открыть ZIP. Скачай экспорт из Letterboxd ещё раз.');
    }
    const wanted = new Set(['watched.csv', 'watchlist.csv', 'ratings.csv', 'diary.csv']);
    for (const [name, data] of Object.entries(entries)) {
      const base = name.split('/').pop()?.toLowerCase() ?? '';
      if (wanted.has(base)) csvFiles[base] = strFromU8(data);
    }
    if (Object.keys(csvFiles).length === 0) {
      throw new Error('В ZIP не нашлись watched.csv, watchlist.csv, ratings.csv или diary.csv. Нужен полный экспорт данных Letterboxd.');
    }
  } else {
    const base = filename.toLowerCase();
    const target = base.includes('watchlist')
      ? 'watchlist.csv'
      : base.includes('rating')
        ? 'ratings.csv'
        : base.includes('diary')
          ? 'diary.csv'
          : 'watched.csv';
    csvFiles[target] = strFromU8(bytes);
  }

  const films = new Map<string, LetterboxdFilm>();
  let skipped = 0;

  function upsert(row: Record<string, string>, status: 'want' | 'done', dateKey = 'date') {
    const title = (row.name ?? '').trim();
    if (!title) {
      skipped += 1;
      return null;
    }
    const key = filmKey(row);
    const existing = films.get(key);
    const date = parseDate(row[dateKey] || row.date || '', now - films.size * 1000);
    if (existing) {
      if (status === 'done') {
        existing.status = 'done';
        existing.date = date;
      }
      if (!existing.title) existing.title = title;
      return existing;
    }
    const film: LetterboxdFilm = {
      key,
      slug: key,
      title,
      year: parseYear(row.year ?? ''),
      status,
      rating: 0,
      date,
    };
    films.set(key, film);
    return film;
  }

  if (csvFiles['watched.csv']) {
    for (const row of parseCsv(csvFiles['watched.csv'])) upsert(row, 'done');
  }
  if (csvFiles['diary.csv']) {
    for (const row of parseCsv(csvFiles['diary.csv'])) upsert(row, 'done', 'watched date');
  }
  if (csvFiles['watchlist.csv']) {
    for (const row of parseCsv(csvFiles['watchlist.csv'])) upsert(row, 'want');
  }
  if (csvFiles['ratings.csv']) {
    for (const row of parseCsv(csvFiles['ratings.csv'])) {
      const film = upsert(row, 'done');
      if (!film) continue;
      const number = Number.parseFloat(row.rating ?? '');
      if (Number.isFinite(number) && number > 0) {
        const stars = number > 5 && number <= 10 ? number / 2 : number;
        film.rating = Math.max(0.5, Math.min(5, Math.round(stars * 2) / 2));
      }
    }
  }

  if (films.size === 0) {
    throw new Error('В файле не нашлось фильмов. Проверь, что это экспорт Letterboxd.');
  }

  const catalog = new Map<string, CatalogItem>();
  for (const entry of options.catalog ?? []) {
    if (entry.type === 'movie') catalog.set(`${normalizeTitle(entry.title)}|${entry.year ?? ''}`, entry);
  }
  const items = [...films.values()].map((film, index) => letterboxdItem(film, index, now, catalog));
  return {
    kind: 'letterboxd',
    items,
    watched: items.filter((item) => item.status === 'done').length,
    watchlist: items.filter((item) => item.status === 'want').length,
    rated: items.filter((item) => item.rating > 0).length,
    skipped,
  };
}

function stringField(value: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return '';
}

interface SpotifyAlbumGroup {
  key: string;
  title: string;
  artist: string;
  tracks: number;
  savedAlbum: boolean;
}

function spotifyAlbumGroup(value: unknown, kind: 'track' | 'album'): { key: string; title: string; artist: string } | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (kind === 'track') {
    const album = stringField(record, ['album', 'albumName', 'album_name']);
    const artist = stringField(record, ['artist', 'artistName', 'artist_name']);
    if (!album || !artist) return null;
    return { key: `${normalizeTitle(artist)}|${normalizeTitle(album)}`, title: album, artist };
  }
  const album = stringField(record, ['album', 'albumName', 'album_name', 'name']);
  const artist = stringField(record, ['artist', 'artistName', 'artist_name']);
  if (!album || !artist) return null;
  return { key: `${normalizeTitle(artist)}|${normalizeTitle(album)}`, title: album, artist };
}

/**
 * Импорт музыки из экспорта аккаунта Spotify (ZIP) или YourLibrary.json.
 * Сохранённые треки группируются в альбомы; сохраняется только то, что есть в
 * массивах tracks / albums файла YourLibrary.json.
 */
export function parseSpotifyExport(
  _filename: string,
  bytes: Uint8Array,
  options: { now?: number } = {},
): SpotifyImportResult {
  const now = options.now ?? Date.now();
  const parsedFiles: unknown[] = [];

  if (isZip(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      throw new Error('Не получилось открыть ZIP. Скачай данные из Spotify ещё раз.');
    }
    for (const [name, data] of Object.entries(entries)) {
      if (!name.toLowerCase().endsWith('.json')) continue;
      try {
        parsedFiles.push(JSON.parse(strFromU8(data)));
      } catch {
        // пропускаем повреждённый или не относящийся к делу JSON
      }
    }
  } else {
    try {
      parsedFiles.push(JSON.parse(strFromU8(bytes)));
    } catch {
      throw new Error('Не получилось прочитать JSON. Выбери ZIP или YourLibrary.json из экспорта Spotify.');
    }
  }

  let tracksRows = 0;
  let albumsRows = 0;
  let skipped = 0;
  const groups = new Map<string, SpotifyAlbumGroup>();

  const ensureGroup = (base: { key: string; title: string; artist: string }) => {
    let group = groups.get(base.key);
    if (!group) {
      group = { ...base, tracks: 0, savedAlbum: false };
      groups.set(base.key, group);
    }
    return group;
  };

  function visit(value: unknown) {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.albums)) {
      for (const row of record.albums) {
        if (!row || typeof row !== 'object') continue;
        const base = spotifyAlbumGroup(row, 'album');
        if (!base) {
          skipped += 1;
          continue;
        }
        albumsRows += 1;
        ensureGroup(base).savedAlbum = true;
      }
    }
    if (Array.isArray(record.tracks)) {
      for (const row of record.tracks) {
        if (!row || typeof row !== 'object') continue;
        const base = spotifyAlbumGroup(row, 'track');
        if (!base) {
          skipped += 1;
          continue;
        }
        tracksRows += 1;
        ensureGroup(base).tracks += 1;
      }
    }
  }

  for (const parsed of parsedFiles) visit(parsed);
  if (groups.size === 0) {
    throw new Error('В файле не нашлись сохранённые треки или альбомы. Нужен YourLibrary.json (входит в ZIP «Download your data» из Spotify).');
  }

  const items = [...groups.values()].map((group, index): Item => ({
    id: `spotify-${stableHash(group.key)}`,
    title: group.title,
    creator: group.artist,
    type: 'music' as MediaType,
    genre: '',
    year: null,
    durationMin: 45,
    moods: ['light'],
    status: 'want',
    rating: 0,
    note: 'Импортировано из Spotify',
    favorite: false,
    tone: MUSIC_TONES[index % MUSIC_TONES.length],
    symbol: '💿',
    createdAt: now - index * 1000,
    updatedAt: now,
  }));

  return {
    kind: 'spotify',
    items,
    tracks: tracksRows,
    albums: albumsRows,
    skipped,
  };
}
