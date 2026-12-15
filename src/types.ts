export const MEDIA_TYPES = ['movie', 'game', 'music'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const MOOD_IDS = ['cozy', 'light', 'drive', 'deep', 'laugh'] as const;
export type MoodId = (typeof MOOD_IDS)[number];

export const STATUSES = ['want', 'doing', 'done'] as const;
export type Status = (typeof STATUSES)[number];

export const TONE_IDS = [
  'amber',
  'rose',
  'violet',
  'ocean',
  'mint',
  'lime',
  'coral',
  'plum',
  'night',
] as const;
export type ToneId = (typeof TONE_IDS)[number];

export const VIEWS = ['evening', 'discover', 'library', 'stats', 'settings'] as const;
export type View = (typeof VIEWS)[number];

export interface Item {
  id: string;
  title: string;
  /** Режиссёр, разработчик или исполнитель. */
  creator: string;
  type: MediaType;
  genre: string;
  year: number | null;
  /** Сколько минут нужно на один заход: фильм, альбом или игровая сессия. */
  durationMin: number;
  moods: MoodId[];
  status: Status;
  /** 0 — ещё без оценки, 0.5–5 — звёзды с половинами (как в Letterboxd). */
  rating: number;
  note: string;
  favorite: boolean;
  tone: ToneId;
  symbol: string;
  /** Внешний постер из каталога рекомендаций или своя картинка (в будущем). */
  coverUrl?: string;
  /** id карточки каталога, из которой добавлена вещь — чтобы не добавлять дважды. */
  catalogId?: string;
  /** Для музыки: альбом или отдельный трек. У старых карточек без поля — альбом. */
  musicKind?: 'album' | 'track';
  createdAt: number;
  updatedAt: number;
}

export type ItemDraft = Omit<Item, 'id' | 'createdAt' | 'updatedAt'>;

export interface HistoryEntry {
  id: string;
  itemId: string;
  title: string;
  type: MediaType;
  tone: ToneId;
  symbol: string;
  coverUrl?: string;
  at: number;
}

export interface EveningFilters {
  /** Доступное время в минутах. */
  time: number;
  mood: MoodId | null;
  type: MediaType | 'any';
}

/** Позиция встроенного каталога «Открытия». */
export interface CatalogItem {
  id: string;
  title: string;
  creator: string;
  type: MediaType;
  genre: string;
  year: number | null;
  durationMin: number;
  moods: MoodId[];
  description: string;
  coverUrl: string;
  tone: ToneId;
  symbol: string;
  source: 'cinemeta' | 'steam' | 'itunes' | 'deezer' | 'community';
  /** Для музыки: альбом или трек (у старых записей — альбом). */
  musicKind?: 'album' | 'track';
}

export interface CatalogFile {
  version: number;
  generatedAt: string;
  sources: string[];
  items: CatalogItem[];
}
