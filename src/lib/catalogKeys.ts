import type { CatalogItem, Item } from '../types';

export function normalizeCatalogText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('ru')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

type KeySource = Pick<Item | CatalogItem, 'type' | 'title' | 'creator' | 'year'> & {
  musicKind?: 'album' | 'track';
};

/** Стабильный ключ дедупликации для пользовательских и каталожных карточек. */
export function catalogKeyFor(item: KeySource): string {
  if (item.type === 'music') {
    const kind = item.musicKind === 'track' ? 'track' : 'album';
    return `music:${kind}:${normalizeCatalogText(item.creator)}:${normalizeCatalogText(item.title)}`;
  }
  return `${item.type}:${normalizeCatalogText(item.title)}:${item.year ?? ''}`;
}
