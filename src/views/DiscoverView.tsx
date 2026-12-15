import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Compass, LibraryBig, Search, Sparkles, TriangleAlert, X } from 'lucide-react';
import { CatalogCard } from '../components/CatalogCard';
import { PageHeader } from '../components/PageHeader';
import { loadCatalog } from '../lib/catalog';
import { plural } from '../lib/format';
import { MEDIA, MEDIA_ORDER } from '../lib/meta';
import type { CatalogItem, Item, MediaType } from '../types';

type TypeTab = 'all' | MediaType;
const PAGE_SIZE = 12;

interface DiscoverViewProps {
  items: Item[];
  onAdd: () => void;
  onAddFromCatalog: (item: CatalogItem) => void;
}

export function DiscoverView({ items, onAdd, onAddFromCatalog }: DiscoverViewProps) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [typeFilter, setTypeFilter] = useState<TypeTab>('all');
  const [query, setQuery] = useState('');
  const [onlyUnfamiliar, setOnlyUnfamiliar] = useState(false);
  const [musicFilter, setMusicFilter] = useState<'album' | 'track'>('album');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    loadCatalog(controller.signal)
      .then((loaded) => {
        setCatalog(loaded);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (loadError instanceof DOMException && loadError.name === 'AbortError') return;
        setError('Не получилось загрузить библиотеку. Проверь интернет и попробуй ещё раз.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [retryKey]);

  const counts = useMemo(() => {
    const result: Record<TypeTab, number> = {
      all: catalog?.length ?? 0,
      movie: 0,
      game: 0,
      music: 0,
    };
    for (const item of catalog ?? []) result[item.type] += 1;
    return result;
  }, [catalog]);

  const shelfIds = useMemo(
    () => new Set(items.map((item) => item.catalogId).filter((id): id is string => Boolean(id))),
    [items],
  );

  const filtered = useMemo(() => {
    if (!catalog) return [];
    const needle = deferredQuery.trim().toLocaleLowerCase('ru');
    return catalog.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (typeFilter === 'music') {
        const isTrack = item.musicKind === 'track';
        if (musicFilter === 'track' ? !isTrack : isTrack) return false;
      }
      if (onlyUnfamiliar && shelfIds.has(item.id)) return false;
      if (!needle) return true;
      return [item.title, item.creator, item.genre, item.description, String(item.year ?? '')]
        .join(' ')
        .toLocaleLowerCase('ru')
        .includes(needle);
    });
  }, [catalog, typeFilter, deferredQuery, onlyUnfamiliar, shelfIds, musicFilter]);

  const tabs: { id: TypeTab; label: string; icon: typeof Compass }[] = [
    { id: 'all', label: 'Всё', icon: Compass },
    ...MEDIA_ORDER.map((type) => ({
      id: type as TypeTab,
      label: MEDIA[type].label,
      icon: MEDIA[type].icon,
    })),
  ];

  const shown = filtered.slice(0, visibleCount);
  const hasMore = shown.length < filtered.length;
  const hasFilters = typeFilter !== 'all' || query.trim() !== '' || onlyUnfamiliar;

  function resetFilters() {
    setTypeFilter('all');
    setQuery('');
    setOnlyUnfamiliar(false);
    setMusicFilter('album');
    setVisibleCount(PAGE_SIZE);
  }

  return (
    <>
      <PageHeader
        title="Открытия"
        subtitle="Большая библиотека идей для вечера: фильмы, игры и музыка с постерами и описаниями. Приглянулось — добавь на свою полку."
        onAdd={onAdd}
      />

      {loading && catalog === null ? (
        <div className="catalog-state">
          <span className="spinner spinner--accent" />
          <h2>Открываем библиотеку…</h2>
          <p>Загружаем постеры и описания. Обычно это занимает меньше секунды.</p>
        </div>
      ) : error && catalog === null ? (
        <div className="catalog-state catalog-state--error">
          <span className="catalog-state__icon">
            <TriangleAlert size={26} strokeWidth={1.6} />
          </span>
          <h2>Библиотека пока не открылась</h2>
          <p>{error}</p>
          <button type="button" className="btn btn--primary" onClick={() => setRetryKey((key) => key + 1)}>
            Попробовать ещё раз
          </button>
        </div>
      ) : catalog ? (
        <>
          <div className="library-toolbar">
            <div className="lib-tabs" role="tablist" aria-label="Раздел библиотеки">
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
                    onClick={() => {
                      setTypeFilter(tab.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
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
                onChange={(event) => {
                  setQuery(event.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Найти в библиотеке"
                aria-label="Поиск по библиотеке открытий"
              />
              {query && (
                <button
                  type="button"
                  className="search__clear"
                  onClick={() => {
                    setQuery('');
                    setVisibleCount(PAGE_SIZE);
                  }}
                  aria-label="Очистить поиск"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          <div className="library-sub">
            <div className="catalog-sub__left">
              {typeFilter === 'music' && (
                <div className="music-kind-switch" role="group" aria-label="Формат музыки">
                  <button
                    type="button"
                    className={`music-kind-btn ${musicFilter === 'album' ? 'is-active' : ''}`}
                    aria-pressed={musicFilter === 'album'}
                    onClick={() => {
                      setMusicFilter('album');
                      setVisibleCount(PAGE_SIZE);
                    }}
                  >
                    Альбомы
                  </button>
                  <button
                    type="button"
                    className={`music-kind-btn ${musicFilter === 'track' ? 'is-active' : ''}`}
                    aria-pressed={musicFilter === 'track'}
                    onClick={() => {
                      setMusicFilter('track');
                      setVisibleCount(PAGE_SIZE);
                    }}
                  >
                    Треки
                  </button>
                </div>
              )}
              <button
                type="button"
                className={`unfamiliar-toggle ${onlyUnfamiliar ? 'is-active' : ''}`}
                aria-pressed={onlyUnfamiliar}
                onClick={() => {
                  setOnlyUnfamiliar((value) => !value);
                  setVisibleCount(PAGE_SIZE);
                }}
                title="Показать всё из каталога, чего ещё нет на твоей полке"
              >
                <Sparkles size={14} strokeWidth={1.9} />
                Незнакомое
              </button>
              <span className="catalog-count">
                <LibraryBig size={14} />
                {catalog.length} {plural(catalog.length, ['идея', 'идеи', 'идей'])} для вечера
              </span>
            </div>
            <span className="library-found">
              {hasFilters
                ? `Найдено: ${filtered.length} ${plural(filtered.length, ['позиция', 'позиции', 'позиций'])}`
                : `Показано ${shown.length} из ${filtered.length}`}
            </span>
          </div>

          {loading && (
            <div className="catalog-refreshing" role="status">
              <span className="spinner spinner--sm" /> Обновляем библиотеку…
            </div>
          )}

          {filtered.length === 0 ? (
            <section className="empty-state empty-state--filtered">
              <span className="empty-state__icon">
                <Search size={30} strokeWidth={1.5} />
              </span>
              <h2>{onlyUnfamiliar ? 'Незнакомого под такие фильтры не нашлось' : 'В библиотеке такого пока нет'}</h2>
              <p>
                {onlyUnfamiliar
                  ? 'Возможно, всё подходящее уже на твоей полке — или стоит смягчить фильтры.'
                  : 'Попробуй другой запрос, выбери другой раздел или сбрось фильтры.'}
              </p>
              <button type="button" className="btn btn--ghost btn--lg" onClick={resetFilters}>
                Показать всё
              </button>
            </section>
          ) : (
            <div className="catalog-grid">
              {shown.map((item) => (
                <CatalogCard
                  key={item.id}
                  item={item}
                  onShelf={shelfIds.has(item.id)}
                  onAdd={onAddFromCatalog}
                />
              ))}
            </div>
          )}

          {hasMore && (
            <div className="catalog-more">
              <button
                type="button"
                className="btn btn--ghost btn--lg"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                Показать ещё
              </button>
              <span>
                Осталось {filtered.length - shown.length}{' '}
                {plural(filtered.length - shown.length, ['позиция', 'позиции', 'позиций'])}
              </span>
            </div>
          )}

          <p className="catalog-sources">
            Каталог собран из открытых источников: Cinemeta (данные IMDb/TMDB), Steam и Apple
            Music. Описания кино переведены на русский; данные могут меняться.
          </p>
        </>
      ) : null}
    </>
  );
}
