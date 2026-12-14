import type { LucideIcon } from 'lucide-react';
import {
  Clapperboard,
  Coffee,
  Disc3,
  Gamepad2,
  Laugh,
  MoonStar,
  Wind,
  Zap,
} from 'lucide-react';
import type { MediaType, MoodId, Status, ToneId } from '../types';

export interface MediaMeta {
  /** Название раздела: «Кино», «Игры», «Музыка». */
  label: string;
  /** Название одной вещи: «Кино», «Игра», «Музыка». */
  typeLabel: string;
  icon: LucideIcon;
  color: string;
  creatorLabel: string;
  creatorPlaceholder: string;
  genrePlaceholder: string;
  defaultTone: ToneId;
  defaultSymbol: string;
  defaultDuration: number;
  statusLabels: Record<Status, string>;
}

export const MEDIA: Record<MediaType, MediaMeta> = {
  movie: {
    label: 'Кино',
    typeLabel: 'Кино',
    icon: Clapperboard,
    color: '#ff9b7b',
    creatorLabel: 'Режиссёр',
    creatorPlaceholder: 'Например, Дени Вильнёв',
    genrePlaceholder: 'Фантастика',
    defaultTone: 'coral',
    defaultSymbol: '🎬',
    defaultDuration: 110,
    statusLabels: {
      want: 'Хочу посмотреть',
      doing: 'Смотрю',
      done: 'Просмотрено',
    },
  },
  game: {
    label: 'Игры',
    typeLabel: 'Игра',
    icon: Gamepad2,
    color: '#b79cff',
    creatorLabel: 'Разработчик',
    creatorPlaceholder: 'Например, Supergiant Games',
    genrePlaceholder: 'Рогалик',
    defaultTone: 'violet',
    defaultSymbol: '🎮',
    defaultDuration: 90,
    statusLabels: {
      want: 'Хочу поиграть',
      doing: 'Играю',
      done: 'Пройдено',
    },
  },
  music: {
    label: 'Музыка',
    typeLabel: 'Музыка',
    icon: Disc3,
    color: '#7fe3c8',
    creatorLabel: 'Исполнитель',
    creatorPlaceholder: 'Например, Daft Punk',
    genrePlaceholder: 'Электроника',
    defaultTone: 'mint',
    defaultSymbol: '🎵',
    defaultDuration: 45,
    statusLabels: {
      want: 'Хочу послушать',
      doing: 'Слушаю',
      done: 'Прослушано',
    },
  },
};

export const MEDIA_ORDER: MediaType[] = ['movie', 'game', 'music'];

export interface MoodMeta {
  id: MoodId;
  label: string;
  icon: LucideIcon;
}

export const MOODS: MoodMeta[] = [
  { id: 'cozy', label: 'Уютное', icon: Coffee },
  { id: 'light', label: 'Лёгкое', icon: Wind },
  { id: 'drive', label: 'Драйв', icon: Zap },
  { id: 'deep', label: 'Погружение', icon: MoonStar },
  { id: 'laugh', label: 'Смешное', icon: Laugh },
];

export const MOOD_MAP = Object.fromEntries(MOODS.map((mood) => [mood.id, mood])) as Record<
  MoodId,
  MoodMeta
>;

export const STATUS_META: Record<Status, { short: string; color: string }> = {
  want: { short: 'В планах', color: '#ffcf8a' },
  doing: { short: 'В процессе', color: '#9dbbff' },
  done: { short: 'Готово', color: '#8fe3bd' },
};

export interface TimeOption {
  value: number;
  label: string;
}

export const TIME_OPTIONS: TimeOption[] = [
  { value: 60, label: 'Час' },
  { value: 120, label: 'Пару часов' },
  { value: 180, label: 'Весь вечер' },
];

export const TONE_LABELS: Record<ToneId, string> = {
  amber: 'Янтарь',
  rose: 'Роза',
  violet: 'Сирень',
  ocean: 'Океан',
  mint: 'Мята',
  lime: 'Лайм',
  coral: 'Коралл',
  plum: 'Слива',
  night: 'Ночь',
};
