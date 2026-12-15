import type { CatalogItem, Item } from '../types';
import { loadCatalog } from './catalog';
import { catalogKeyFor } from './catalogKeys';
import { insertSharedRows } from './cloud';
import { supabase } from './supabase';

export interface ShareResult {
  added: number;
  alreadyKnown: number;
  skipped: number;
}

function shareable(item: Item): boolean {
  return (
    (item.id.startsWith('letterboxd-') || item.id.startsWith('spotify-')) &&
    item.title.trim().length > 0 &&
    (item.type === 'movie' || item.type === 'music')
  );
}

export function buildCommunityItem(item: Item): CatalogItem {
  const fallbackGenre = item.type === 'movie' ? 'Кино' : item.musicKind === 'track' ? 'Трек' : 'Альбом';
  return {
    id: `shared-local-${catalogKeyFor(item)}`,
    title: item.title,
    creator: item.creator,
    type: item.type,
    genre: item.genre || fallbackGenre,
    year: item.year,
    durationMin: item.durationMin > 0 ? item.durationMin : item.type === 'movie' ? 120 : 3,
    moods: item.moods.length > 0 ? [...item.moods] : ['light'],
    description: item.note.trim() || `${item.title}${item.creator ? ` — ${item.creator}` : ''}.`,
    coverUrl: item.coverUrl ?? '',
    tone: item.tone,
    symbol: item.symbol,
    source: 'community',
    ...(item.musicKind ? { musicKind: item.musicKind } : {}),
  };
}

/**
 * Отправляет импортированные фильмы и музыку в общий каталог.
 * Дубликаты по каталогу и по уже загруженным вещам не создаются.
 */
export async function publishImportedItems(items: Item[]): Promise<ShareResult> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('Сначала войди в аккаунт.');
  const imported = items.filter(shareable);
  if (imported.length === 0) return { added: 0, alreadyKnown: 0, skipped: 0 };

  const catalog = await loadCatalog();
  const knownKeys = new Set(catalog.map((entry) => catalogKeyFor(entry)));
  const alreadyKnown = imported.filter((item) => knownKeys.has(catalogKeyFor(item))).length;
  const unique = new Map<string, Item>();
  for (const item of imported) {
    const key = catalogKeyFor(item);
    if (knownKeys.has(key)) continue;
    // В общий каталог отдаём только вещи с настоящей обложкой.
    if (!item.coverUrl || !/^https?:\/\//.test(item.coverUrl)) continue;
    if (!unique.has(key)) unique.set(key, item);
  }
  const rows = [...unique.entries()].map(([catalog_key, item]) => ({
    catalog_key,
    contributor_id: userData.user.id,
    item: buildCommunityItem(item),
  }));
  const added = await insertSharedRows(rows);
  return {
    added,
    alreadyKnown,
    skipped: imported.length - alreadyKnown - rows.length,
  };
}
