import type { CatalogFile, CatalogItem, Item } from '../types';
import { MEDIA_TYPES, MOOD_IDS, TONE_IDS } from '../types';
import { catalogKeyFor } from './catalogKeys';
import { fetchSharedRows } from './cloud';

function isCatalogItem(value: unknown): value is CatalogItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.creator === 'string' &&
    typeof item.type === 'string' &&
    (MEDIA_TYPES as readonly string[]).includes(item.type) &&
    typeof item.genre === 'string' &&
    (item.year === null || typeof item.year === 'number') &&
    typeof item.durationMin === 'number' &&
    item.durationMin > 0 &&
    Array.isArray(item.moods) &&
    item.moods.every((mood) => typeof mood === 'string' && (MOOD_IDS as readonly string[]).includes(mood)) &&
    typeof item.description === 'string' &&
    typeof item.coverUrl === 'string' &&
    typeof item.tone === 'string' &&
    (TONE_IDS as readonly string[]).includes(item.tone) &&
    typeof item.symbol === 'string' &&
    typeof item.source === 'string' &&
    (item.musicKind === undefined || item.musicKind === 'album' || item.musicKind === 'track')
  );
}

export async function loadCatalog(signal?: AbortSignal): Promise<CatalogItem[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}catalog.json`, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (typeof data !== 'object' || data === null) throw new Error('Некорректный формат каталога');
  const file = data as Partial<CatalogFile>;
  if (file.version !== 1 || !Array.isArray(file.items) || !file.items.every(isCatalogItem)) {
    throw new Error('Каталог повреждён');
  }
  const staticItems = file.items as CatalogItem[];
  let shared: CatalogItem[] = [];
  try {
    const rows = await fetchSharedRows();
    const seen = new Set(staticItems.map((item) => catalogKeyFor(item)));
    for (const row of rows) {
      if (!isCatalogItem(row.item)) continue;
      const key = row.catalog_key || catalogKeyFor(row.item);
      if (seen.has(key)) continue;
      seen.add(key);
      shared.push({ ...row.item, id: `community-${row.id}`, source: 'community' });
    }
  } catch {
    // Без сети приложение продолжает работать со встроенным каталогом.
  }
  return [...staticItems, ...shared];
}

export function catalogItemToItem(catalog: CatalogItem, id: string, now: number): Item {
  return {
    id,
    title: catalog.title,
    creator: catalog.creator,
    type: catalog.type,
    genre: catalog.genre,
    year: catalog.year,
    durationMin: catalog.durationMin,
    moods: [...catalog.moods],
    status: 'want',
    rating: 0,
    note: catalog.description,
    favorite: false,
    tone: catalog.tone,
    symbol: catalog.symbol,
    coverUrl: catalog.coverUrl,
    catalogId: catalog.id,
    ...(catalog.musicKind ? { musicKind: catalog.musicKind } : {}),
    createdAt: now,
    updatedAt: now,
  };
}
