import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatHistoryTime,
  formatToday,
  greetingForHour,
  plural,
} from './format';

describe('formatDuration', () => {
  it('formats minutes and hours in Russian', () => {
    expect(formatDuration(0)).toBe('0 мин');
    expect(formatDuration(42)).toBe('42 мин');
    expect(formatDuration(60)).toBe('1 ч');
    expect(formatDuration(74)).toBe('1 ч 14 мин');
    expect(formatDuration(166)).toBe('2 ч 46 мин');
  });
});

describe('plural', () => {
  const forms: [string, string, string] = ['вечер', 'вечера', 'вечеров'];

  it('uses the correct form for Russian numbers', () => {
    expect(plural(1, forms)).toBe('вечер');
    expect(plural(2, forms)).toBe('вечера');
    expect(plural(4, forms)).toBe('вечера');
    expect(plural(5, forms)).toBe('вечеров');
    expect(plural(11, forms)).toBe('вечеров');
    expect(plural(12, forms)).toBe('вечеров');
    expect(plural(14, forms)).toBe('вечеров');
    expect(plural(21, forms)).toBe('вечер');
    expect(plural(22, forms)).toBe('вечера');
    expect(plural(25, forms)).toBe('вечеров');
    expect(plural(101, forms)).toBe('вечер');
    expect(plural(112, forms)).toBe('вечеров');
  });
});

describe('greetingForHour', () => {
  it('changes with the time of day', () => {
    expect(greetingForHour(0)).toBe('Доброй ночи');
    expect(greetingForHour(4)).toBe('Доброй ночи');
    expect(greetingForHour(5)).toBe('Доброе утро');
    expect(greetingForHour(11)).toBe('Доброе утро');
    expect(greetingForHour(12)).toBe('Добрый день');
    expect(greetingForHour(17)).toBe('Добрый день');
    expect(greetingForHour(18)).toBe('Добрый вечер');
    expect(greetingForHour(22)).toBe('Добрый вечер');
    expect(greetingForHour(23)).toBe('Доброй ночи');
  });
});

describe('date helpers', () => {
  it('capitalizes the long date', () => {
    const text = formatToday(new Date(2026, 11, 14, 21, 30));
    expect(text).toMatch(/^[А-ЯЁ]/);
    expect(text.toLowerCase()).toContain('декабря');
  });

  it('formats today, yesterday and older dates', () => {
    const now = new Date(2026, 11, 14, 21, 30).getTime();
    const today = new Date(2026, 11, 14, 10, 5).getTime();
    const yesterday = new Date(2026, 11, 13, 19, 30).getTime();
    const older = new Date(2026, 11, 11, 21, 0).getTime();

    expect(formatHistoryTime(today, now)).toBe('Сегодня, 10:05');
    expect(formatHistoryTime(yesterday, now)).toBe('Вчера, 19:30');
    expect(formatHistoryTime(older, now)).toMatch(/^11 декабря, \d{2}:\d{2}$/);
  });
});
