import { useMemo, useState } from 'react';
import { LibraryBig, Plus, Search, X } from 'lucide-react';
import { matchesQuery } from '../lib/evening';
import { plural } from '../lib/format';
import { MEDIA, MEDIA_ORDER, STATUS_META } from '../lib/meta';
import { STATUSES } from '../types';
import type { Item, MediaType, Status } from '../types';
import { ItemCard } from '../components/ItemCard';
import { PageHeader } from '../components/PageHeader';

type TypeTab = 'all' | MediaType;
type StatusTab = 'all' | Status;

interface LibraryViewProps {
  items: Item[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

export function LibraryView({ items, onAdd, onEdit, onToggleFavorite }: LibraryViewProps) {
  const [typeFilter, setTypeFilter] = useState<TypeTab>('all');
  const [statusFilter, setStatusFilter] = useState<StatusTab>('all');
  const [query, setQuery] = useState('');
  const [musicFilter, setMusicFilter] = useState<'album' | 'track'>('album');

  const counts = useMemo(() => {
    const result: Record<TypeTab, number> = {
      all: items.length,
      movie: 0,
      game: 0,
      music: 0,
    };
    for (const item of items) result[item.type] += 1;
    return result;
  }, [items]);

  const visible = useMemo(
    () =>
      items
        .filter(
          (item) =>
            (typeFilter === 'all' || item.type === typeFilter) &&
            (typeFilter !== 'music' ||
              (musicFilter === 'track' ? item.musicKind === 'track' : item.musicKind !== 'track')) &&
            (statusFilter === 'all' || item.status === statusFilter) &&
            matchesQuery(item, query),
        )
        .sort((a, b) => b.createdAt - a.createdAt),
    [items, typeFilter, statusFilter, query, musicFilter],
  );

  const tabs: { id: TypeTab; label: string; icon: typeof LibraryBig }[] = [
    { id: 'all', label: 'Всё', icon: LibraryBig },
    ...MEDIA_ORDER.map((type) => ({
      id: type as TypeTab,
      label: MEDIA[type].label,
      icon: MEDIA[type].icon,
    })),
  ];

  const hasFilters = typeFilter !== 'all' || statusFilter !== 'all' || query.trim() !== '';

  function resetFilters() {
    setTypeFilter('all');
    setStatusFilter('all');
    setQuery('');
    setMusicFilter('album');
  }

  return (
    <>
      <PageHeader
        title="Твоя полка"
        subtitle="Всё, что хочется посмотреть, пройти и послушать — в одном месте."
        onAdd={onAdd}
      />

      {items.length === 0 ? (
        <section className="empty-state empty-state--shelf">
          <span className="empty-state__icon">
            <LibraryBig size={34} strokeWidth={1.5} />
          </span>
          <span className="eyebrow">Пока пусто</span>
          <h2>Здесь будет твоя полка</h2>
          <p>
            Добавь фильм, игру или альбом, который давно ждёт своего вечера. Дальше «Вечер»
            сам подберёт момент.
          </p>
          <button type="button" className="btn btn--primary btn--lg" onClick={onAdd}>
            <Plus size={18} /> Добавить первое желание
          </button>
        </section>
      ) : (
        <>
          <div className="library-toolbar">
            <div className="lib-tabs" role="tablist" aria-label="Раздел полки">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={typeFilter === tab.id}
                    className={`lib-tab ${typeFilter === tab.id ? 'is-active' : ''}`}
                    data-type={tab.id === 'all' ? undefined : tab.id}
                    onClick={() => setTypeFilter(tab.id)}
                  >
                    <Icon size={15} strokeWidth={1.9} />
                    {tab.label}
                    <span className="lib-tab__count">{counts[tab.id]}</span>
                  </button>
                );
              })}
            </div>

            <div className="search">
              <Search size={17} strokeWidth={1.8} className="search__icon" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Найти на полке"
                aria-label="Поиск по полке"
              />
              {query && (
                <button
                  type="button"
                  className="search__clear"
                  onClick={() => setQuery('')}
                  aria-label="Очистить поиск"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          <div className="library-sub">
            {typeFilter === 'music' && (
              <div className="music-kind-switch" role="group" aria-label="Формат музыки">
                <button
                  type="button"
                  className={`music-kind-btn ${musicFilter === 'album' ? 'is-active' : ''}`}
                  aria-pressed={musicFilter === 'album'}
                  onClick={() => setMusicFilter('album')}
                >
                  Альбомы
                </button>
                <button
                  type="button"
                  className={`music-kind-btn ${musicFilter === 'track' ? 'is-active' : ''}`}
                  aria-pressed={musicFilter === 'track'}
                  onClick={() => setMusicFilter('track')}
                >
                  Треки
                </button>
              </div>
            )}
            <div className="status-filter" role="group" aria-label="Фильтр по статусу">
              <button
                type="button"
                className={`status-chip ${statusFilter === 'all' ? 'is-active' : ''}`}
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
              >
                Все
              </button>
              {STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`status-chip ${statusFilter === status ? 'is-active' : ''}`}
                  data-status={status}
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                >
                  <span className="status-dot" />
                  {STATUS_META[status].short}
                </button>
              ))}
            </div>
            <span className="library-found">
              {hasFilters
                ? `Найдено: ${visible.length} ${plural(visible.length, ['карточка', 'карточки', 'карточек'])}`
                : `${items.length} ${plural(items.length, ['желание', 'желания', 'желаний'])} на полке`}
            </span>
          </div>

          {visible.length === 0 ? (
            <section className="empty-state empty-state--filtered">
              <span className="empty-state__icon">
                <Search size={30} strokeWidth={1.5} />
              </span>
              <h2>Под такие фильтры ничего не попалось</h2>
              <p>Попробуй изменить запрос или сбросить фильтры — на полке точно что-то есть.</p>
              <button type="button" className="btn btn--ghost btn--lg" onClick={resetFilters}>
                Показать всё
              </button>
            </section>
          ) : (
            <div className="library-grid">
              {visible.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  onEdit={onEdit}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
