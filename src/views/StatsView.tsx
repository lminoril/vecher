import { useMemo, useState } from 'react';
import {
  CircleCheck,
  History,
  Info,
  LibraryBig,
  Shuffle,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatHistoryTime, plural } from '../lib/format';
import { MEDIA, MEDIA_ORDER, MOODS } from '../lib/meta';
import type { Item, HistoryEntry, View } from '../types';
import { PageHeader } from '../components/PageHeader';

interface StatsViewProps {
  items: Item[];
  history: HistoryEntry[];
  onAdd: () => void;
  onNavigate: (view: View) => void;
  onRemoveHistory: (entryId: string) => void;
  onResetAll: () => void;
}

export function StatsView({
  items,
  history,
  onAdd,
  onNavigate,
  onRemoveHistory,
  onResetAll,
}: StatsViewProps) {
  const [resetConfirm, setResetConfirm] = useState(false);

  const stats = useMemo(() => {
    const total = items.length;
    const done = items.filter((item) => item.status === 'done');
    const favorites = items.filter((item) => item.favorite);
    const rated = items.filter((item) => item.rating > 0);
    const average = rated.length
      ? (rated.reduce((sum, item) => sum + item.rating, 0) / rated.length).toFixed(1).replace('.', ',')
      : '—';

    const byType = MEDIA_ORDER.map((type) => {
      const all = items.filter((item) => item.type === type);
      return {
        type,
        meta: MEDIA[type],
        total: all.length,
        done: all.filter((item) => item.status === 'done').length,
      };
    });
    const maxType = Math.max(1, ...byType.map((entry) => entry.total));

    const genreMap = new Map<string, number>();
    for (const item of items) {
      const genre = item.genre.trim();
      if (genre) genreMap.set(genre, (genreMap.get(genre) ?? 0) + 1);
    }
    const genres = [...genreMap.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
      .slice(0, 8);
    const maxGenre = Math.max(1, ...genres.map(([, count]) => count));

    const moods = MOODS.map((mood) => ({
      ...mood,
      count: items.filter((item) => item.moods.includes(mood.id)).length,
    })).sort((a, b) => b.count - a.count);
    const maxMood = Math.max(1, ...moods.map((mood) => mood.count));

    return {
      total,
      done,
      favorites,
      rated,
      average,
      byType,
      maxType,
      genres,
      maxGenre,
      moods,
      maxMood,
      donePercent: total > 0 ? Math.round((done.length / total) * 100) : 0,
    };
  }, [items]);

  return (
    <>
      <PageHeader
        title="Твои вечера"
        subtitle="Немного цифр о том, как ты проводишь свободное время."
        onAdd={onAdd}
      />

      <div className="stat-grid">
        <article className="stat-card stat-card--amber">
          <span className="stat-card__icon">
            <LibraryBig size={19} strokeWidth={1.8} />
          </span>
          <span className="stat-card__label">На полке</span>
          <strong className="stat-card__value">{stats.total}</strong>
          <span className="stat-card__foot">
            {stats.favorites.length}{' '}
            {plural(stats.favorites.length, ['любимчик', 'любимчика', 'любимчиков'])}
          </span>
        </article>

        <article className="stat-card stat-card--mint">
          <span className="stat-card__icon">
            <CircleCheck size={19} strokeWidth={1.8} />
          </span>
          <span className="stat-card__label">Освоено</span>
          <strong className="stat-card__value">{stats.done.length}</strong>
          <span className="stat-card__foot">{stats.donePercent}% твоей полки</span>
        </article>

        <article className="stat-card stat-card--amber">
          <span className="stat-card__icon">
            <Star size={19} strokeWidth={1.8} />
          </span>
          <span className="stat-card__label">Средняя оценка</span>
          <strong className="stat-card__value">{stats.average}</strong>
          <span className="stat-card__foot">
            {stats.rated.length > 0
              ? `по ${stats.rated.length} ${plural(stats.rated.length, ['оценке', 'оценкам', 'оценкам'])}`
              : 'поставь первую оценку'}
          </span>
        </article>

        <article className="stat-card stat-card--violet">
          <span className="stat-card__icon">
            <History size={19} strokeWidth={1.8} />
          </span>
          <span className="stat-card__label">Вечеров записано</span>
          <strong className="stat-card__value">{history.length}</strong>
          <span className="stat-card__foot">
            {history.length > 0
              ? `последний — ${formatHistoryTime(history[0].at).toLowerCase()}`
              : 'самое время начать'}
          </span>
        </article>
      </div>

      <div className="stats-columns">
        <section className="panel">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Твоя коллекция</span>
              <h2>Полка в деталях</h2>
            </div>
            <span className="panel__badge">
              {stats.total} {plural(stats.total, ['желание', 'желания', 'желаний'])}
            </span>
          </header>

          <div className="format-list">
            {stats.byType.map(({ type, meta, total, done }) => {
              const Icon = meta.icon;
              return (
                <div className="format-row" key={type} data-type={type}>
                  <span className="format-row__icon">
                    <Icon size={19} strokeWidth={1.9} />
                  </span>
                  <div className="format-row__body">
                    <div className="format-row__top">
                      <span className="format-row__name">{meta.label}</span>
                      <span className="format-row__count">
                        {done} / {total}
                      </span>
                    </div>
                    <div className="format-row__track">
                      <span
                        className="format-row__fill"
                        style={{ width: `${(total / stats.maxType) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="panel__divider" />

          <div className="panel__subhead">
            <h3>Настроение полки</h3>
            <p>Что тебе чаще всего хочется</p>
          </div>
          {stats.total > 0 ? (
            <div className="mood-stats">
              {stats.moods.map((mood) => {
                const Icon = mood.icon;
                return (
                  <div className="mood-stat" key={mood.id}>
                    <span className="mood-stat__label">
                      <Icon size={15} strokeWidth={1.9} />
                      {mood.label}
                    </span>
                    <div className="mood-stat__track">
                      <span
                        className="mood-stat__fill"
                        style={{ width: `${(mood.count / stats.maxMood) * 100}%` }}
                      />
                    </div>
                    <span className="mood-stat__count">{mood.count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="panel__empty">Добавь что-нибудь на полку — и здесь появится статистика.</p>
          )}

          <div className="panel__divider" />

          <div className="panel__subhead">
            <h3>Жанры</h3>
            <p>Что занимает больше всего места</p>
          </div>
          {stats.genres.length > 0 ? (
            <div className="genre-cloud">
              {stats.genres.map(([genre, count], index) => (
                <span
                  className={`genre-chip ${index === 0 ? 'is-top' : ''}`}
                  key={genre}
                >
                  {genre}
                  <span className="genre-chip__count">{count}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="panel__empty">Укажи жанр в карточке — и он появится здесь.</p>
          )}
        </section>

        <section className="panel panel--history">
          <header className="panel__head">
            <div>
              <span className="eyebrow">История подборов</span>
              <h2>Последние вечера</h2>
            </div>
            <span className="panel__badge panel__badge--icon">
              <History size={15} />
              {history.length}
            </span>
          </header>

          {history.length > 0 ? (
            <>
              <ol className="history-list">
                {history.map((entry) => {
                  const meta = MEDIA[entry.type];
                  const Icon = meta.icon;
                  return (
                    <li className="history-item" key={entry.id} data-type={entry.type}>
                      <span className="history-item__thumb" data-tone={entry.tone}>
                        <span className="history-item__symbol">
                          {entry.symbol || meta.defaultSymbol}
                        </span>
                      </span>
                      <div className="history-item__body">
                        <span className="history-item__type">
                          <Icon size={12} strokeWidth={2} />
                          {meta.typeLabel}
                        </span>
                        <span className="history-item__title">{entry.title}</span>
                        <span className="history-item__time">{formatHistoryTime(entry.at)}</span>
                      </div>
                      <button
                        type="button"
                        className="history-item__remove"
                        onClick={() => onRemoveHistory(entry.id)}
                        aria-label={`Убрать из истории: ${entry.title}`}
                        title="Убрать из истории"
                      >
                        <X size={15} />
                      </button>
                    </li>
                  );
                })}
              </ol>
              <button
                type="button"
                className="btn btn--ghost history-cta"
                onClick={() => onNavigate('evening')}
              >
                <Shuffle size={16} />
                Подобрать ещё вечер
              </button>
            </>
          ) : (
            <div className="history-empty">
              <span className="history-empty__icon">
                <History size={26} strokeWidth={1.6} />
              </span>
              <h3>Пока ни одного записанного вечера</h3>
              <p>
                Запусти подбор, найди то, что нужно, и нажми «То, что нужно» — выбор появится
                здесь.
              </p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => onNavigate('evening')}
              >
                <Shuffle size={16} />
                Подобрать вечер
              </button>
            </div>
          )}
        </section>
      </div>

      <section className="data-panel">
        <div className="data-panel__copy">
          <span className="data-panel__icon">
            <Info size={18} strokeWidth={1.8} />
          </span>
          <div>
            <h3>Всё хранится у тебя</h3>
            <p>Полка и история — в памяти этого браузера. Сервер их не видит.</p>
          </div>
        </div>
        {resetConfirm ? (
          <div className="data-panel__confirm" role="group" aria-label="Подтверждение очистки">
            <span>Удалить все карточки и историю?</span>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => {
                onResetAll();
                setResetConfirm(false);
              }}
            >
              Да, очистить
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setResetConfirm(false)}
            >
              Оставить
            </button>
          </div>
        ) : items.length > 0 || history.length > 0 ? (
          <button
            type="button"
            className="btn btn--ghost btn--sm data-panel__reset"
            onClick={() => setResetConfirm(true)}
          >
            <Trash2 size={15} />
            Очистить всё
          </button>
        ) : null}
      </section>
    </>
  );
}
