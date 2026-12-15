import type { CatalogItem, HistoryEntry, Item } from '../types';
import { supabase } from './supabase';

export interface RemoteState {
  items: Item[];
  history: HistoryEntry[];
  updatedAt: string;
}

export interface SharedRow {
  id: string;
  catalog_key: string;
  item: CatalogItem;
}

export async function loadRemoteState(userId: string): Promise<RemoteState | null> {
  const { data, error } = await supabase
    .from('user_state')
    .select('items,history,updated_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    items: Array.isArray(data.items) ? (data.items as Item[]) : [],
    history: Array.isArray(data.history) ? (data.history as HistoryEntry[]) : [],
    updatedAt: String(data.updated_at ?? ''),
  };
}

export async function saveRemoteState(
  userId: string,
  items: Item[],
  history: HistoryEntry[],
): Promise<void> {
  const { error } = await supabase.from('user_state').upsert(
    {
      user_id: userId,
      items,
      history,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(error.message);
}

export async function fetchSharedRows(): Promise<SharedRow[]> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return [];
  const { data, error } = await supabase
    .from('shared_items')
    .select('id,catalog_key,item')
    .eq('status', 'approved')
    .order('created_at', { ascending: true })
    .limit(5000)
    .abortSignal(AbortSignal.timeout(3500));
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as SharedRow[]) : [];
}

export async function insertSharedRows(
  rows: { catalog_key: string; contributor_id: string; item: CatalogItem }[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const { data, error } = await supabase
    .from('shared_items')
    .upsert(rows, { onConflict: 'catalog_key', ignoreDuplicates: true })
    .select('id');
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data.length : 0;
}
