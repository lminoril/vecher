import type { Item } from '../types';

function normalize(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('ru')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MOVIE_GENRE_RU: Record<string, string> = {
  action: 'Боевик',
  adventure: 'Приключения',
  animation: 'Анимация',
  biography: 'Биография',
  comedy: 'Комедия',
  crime: 'Криминал',
  documentary: 'Документальный',
  drama: 'Драма',
  family: 'Семейный',
  fantasy: 'Фэнтези',
  history: 'История',
  horror: 'Ужасы',
  music: 'Музыка',
  musical: 'Мюзикл',
  mystery: 'Детектив',
  romance: 'Романтика',
  'sci-fi': 'Фантастика',
  'film-noir': 'Нуар',
  sport: 'Спорт',
  thriller: 'Триллер',
  war: 'Военный',
  western: 'Вестерн',
};

const MOVIE_MOODS: Record<string, string[]> = {
  action: ['drive'],
  adventure: ['drive', 'deep'],
  animation: ['light', 'cozy'],
  biography: ['deep'],
  comedy: ['laugh', 'light'],
  crime: ['deep', 'drive'],
  documentary: ['deep'],
  drama: ['deep'],
  family: ['cozy', 'light'],
  fantasy: ['deep', 'cozy'],
  history: ['deep'],
  horror: ['drive', 'deep'],
  mystery: ['deep'],
  romance: ['cozy'],
  'sci-fi': ['deep'],
  sport: ['drive'],
  thriller: ['deep', 'drive'],
  war: ['deep'],
  western: ['drive'],
  music: ['light'],
  musical: ['cozy', 'light'],
};

function movieMoods(genres: string[]): Item['moods'] {
  const result: string[] = [];
  for (const genre of genres) {
    for (const mood of MOVIE_MOODS[genre.toLowerCase()] ?? []) {
      if (!result.includes(mood)) result.push(mood);
    }
  }
  if (result.length === 0) result.push('deep');
  return result.slice(0, 3) as Item['moods'];
}

function movieCreator(meta: Record<string, unknown>): string {
  for (const field of [meta.director, meta.writer]) {
    if (Array.isArray(field)) {
      const value = field.find((entry) => typeof entry === 'string' && entry.trim());
      if (value) return String(value).trim();
    } else if (typeof field === 'string' && field.trim()) {
      return field.split(',')[0].trim();
    }
  }
  return '';
}

/** Нужно ли ещё раз обогатить импортированную карточку. */
export function needsEnrichment(item: Item): boolean {
  if (item.id.startsWith('letterboxd-')) return !item.coverUrl || !item.genre.trim();
  if (item.id.startsWith('spotify-')) return !item.coverUrl;
  return false;
}

async function findMovieArtwork(item: Item, signal?: AbortSignal): Promise<Partial<Item> | null> {
  const query = encodeURIComponent(item.title.trim());
  if (!query) return null;
  const data = await fetchJson(
    `https://v3-cinemeta.strem.io/catalog/movie/top/search=${query}.json`,
    signal,
  );
  if (!isRecord(data) || !Array.isArray(data.metas)) return null;
  const wantedTitle = normalize(item.title);
  let best: { score: number; poster: string; meta: Record<string, unknown> } | null = null;
  for (const raw of data.metas) {
    if (!isRecord(raw)) continue;
    const title = typeof raw.name === 'string' ? raw.name : '';
    const releaseYear = Number.parseInt(String(raw.releaseInfo ?? raw.year ?? ''), 10);
    const poster = typeof raw.poster === 'string' ? raw.poster : '';
    if (!title || !poster) continue;
    const candidateTitle = normalize(title);
    let score = 0;
    if (candidateTitle === wantedTitle) score += 60;
    else if (candidateTitle.includes(wantedTitle) || wantedTitle.includes(candidateTitle)) score += 30;
    else continue;
    if (item.year !== null && Number.isFinite(releaseYear)) {
      const diff = Math.abs(item.year - releaseYear);
      if (diff === 0) score += 40;
      else if (diff === 1) score += 15;
      else continue;
    }
    if (!best || score > best.score) best = { score, poster, meta: raw };
  }
  if (!best) return null;
  const patch: Partial<Item> = {};
  if (!item.coverUrl) patch.coverUrl = best.poster.replace('/poster/small/', '/poster/medium/');
  let meta = best.meta;
  // Поиск Cinemeta отдаёт краткие метаданные без жанров и длительности —
  // дозапрашиваем полную карточку фильма по IMDb id.
  if ((!Array.isArray(meta.genres) || !meta.runtime) && typeof meta.id === 'string' && meta.id) {
    try {
      const detail = await fetchJson(
        `https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(meta.id)}.json`,
        signal,
      );
      if (isRecord(detail) && isRecord(detail.meta)) meta = { ...meta, ...detail.meta };
    } catch {
      // если подробности не загрузились, хотя бы сохраним найденную обложку
    }
  }
  const genres = (Array.isArray(meta.genres) ? meta.genres : [])
    .filter((genre): genre is string => typeof genre === 'string' && genre.trim().length > 0)
    .map((genre) => genre.toLowerCase());
  if (!item.genre.trim() && genres.length > 0) {
    const ruGenres = [...new Set(genres.map((genre) => MOVIE_GENRE_RU[genre] ?? genre))];
    patch.genre = ruGenres.slice(0, 2).join(', ');
    patch.moods = movieMoods(genres);
  }
  if (!item.creator.trim()) {
    const creator = movieCreator(meta);
    if (creator) patch.creator = creator;
  }
  if (!item.genre.trim()) {
    const runtimeMatch = String(meta.runtime ?? '').match(/\d+/);
    const runtimeMin = runtimeMatch ? Number(runtimeMatch[0]) : 0;
    if (runtimeMin >= 20 && runtimeMin <= 500 && runtimeMin !== item.durationMin) {
      patch.durationMin = Math.round(runtimeMin);
    }
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

function matchScore(candidateAlbum: string, candidateArtist: string, album: string, artist: string): number {
  const ca = normalize(candidateAlbum);
  const aa = normalize(candidateArtist);
  const wa = normalize(album);
  const wb = normalize(artist);
  if (!ca || !aa || !wa || !wb) return -1;
  let score = 0;
  if (ca === wa) score += 60;
  else if (ca.includes(wa) || wa.includes(ca)) score += 28;
  else return -1;
  if (aa === wb) score += 40;
  else if (aa.includes(wb) || wb.includes(aa)) score += 20;
  else return -1;
  return score;
}

async function findAlbumArtwork(item: Item, signal?: AbortSignal): Promise<Partial<Item> | null> {
  const term = `${item.creator} ${item.title}`.trim();
  if (!term || !item.title.trim()) return null;
  const data = await fetchJson(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=album&limit=8&country=us`,
    signal,
  );
  if (!isRecord(data) || !Array.isArray(data.results)) return null;
  let best: { score: number; result: Record<string, unknown> } | null = null;
  for (const raw of data.results) {
    if (!isRecord(raw)) continue;
    const album = typeof raw.collectionName === 'string' ? raw.collectionName : '';
    const artist = typeof raw.artistName === 'string' ? raw.artistName : '';
    const artwork = typeof raw.artworkUrl100 === 'string' ? raw.artworkUrl100 : '';
    if (!album || !artist || !artwork) continue;
    const score = matchScore(album, artist, item.title, item.creator);
    if (score < 0) continue;
    if (!best || score > best.score) best = { score, result: raw };
  }
  if (!best) return null;
  const { result } = best;
  const artwork = String(result.artworkUrl100);
  const patch: Partial<Item> = {
    coverUrl: artwork.replace(/100x100bb\.jpg$/, '600x600bb.jpg'),
  };
  if (item.year === null && typeof result.releaseDate === 'string') {
    const year = Number.parseInt(result.releaseDate.slice(0, 4), 10);
    if (Number.isFinite(year)) patch.year = year;
  }
  if (typeof result.trackCount === 'number' && result.trackCount > 0) {
    patch.durationMin = Math.min(140, Math.max(20, Math.round(result.trackCount * 3.45)));
  }
  return patch;
}

/**
 * Ищет обложку для импортированной карточки:
 * Letterboxd → поиск Cinemeta, Spotify → поиск альбома в iTunes.
 * Возвращает только патч полей, чтобы не перетереть ручные правки.
 */
export async function findArtwork(item: Item, signal?: AbortSignal): Promise<Partial<Item> | null> {
  if (!needsEnrichment(item)) return null;
  if (item.id.startsWith('letterboxd-')) return findMovieArtwork(item, signal);
  if (item.id.startsWith('spotify-')) return findAlbumArtwork(item, signal);
  return null;
}
