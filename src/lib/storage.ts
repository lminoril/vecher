import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/**
 * Состояние, которое живёт в localStorage. Если данных ещё нет
 * или они повреждены, используется начальное значение.
 */
export function useStoredState<T>(
  key: string,
  initial: () => T,
  isValid: (value: unknown) => boolean,
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        if (isValid(parsed)) return parsed as T;
      }
    } catch {
      // localStorage может быть недоступен — тогда просто работаем в памяти.
    }
    return initial();
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Переполненное или закрытое хранилище не должно ломать интерфейс.
    }
  }, [key, state]);

  return [state, setState];
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
