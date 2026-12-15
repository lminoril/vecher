import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  ArrowRight,
  Check,
  Clock3,
  Info,
  LibraryBig,
  MoonStar,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { formatDuration, greetingForHour, plural } from '../lib/format';
import { getCandidates, pickEvening } from '../lib/evening';
import { catalogItemToItem, loadCatalog } from '../lib/catalog';
import { MEDIA, MEDIA_ORDER, MOODS, MOOD_MAP, TIME_OPTIONS } from '../lib/meta';
import type { CatalogItem, EveningFilters, HistoryEntry, Item, MediaType, MoodId, View } from '../types';
import { CoverArt } from '../components/CoverArt';
import { PageHeader } from '../components/PageHeader';

interface EveningViewProps {
  items: Item[];
  history: HistoryEntry[];
  onAccept: (item: Item) => void;
  onOpenAdd: () => void;
  onOpenEdit: (id: string) => void;
  onNavigate: (view: View) => void;
  userName: string;
}

type Phase = 'idle' | 'spinning' | 'revealed';

const CONFETTI_COLORS = ['#ffcf8a', '#ff9b7b', '#ff8fb1', '#b79cff', '#7fe3c8', '#9dbbff'];

function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function Confetti({ seed }: { seed: string }) {
  const pieces = useMemo(() => {
    const random = seededRandom(hashString(seed));
    return Array.from({ length: 28 }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const distance = 90 + random() * 190;
      return {
        dx: Math.cos(angle) * distance * 1.15,
        dy: Math.sin(angle) * distance * 0.8 - 30,
        rot: `${Math.round((random() - 0.5) * 720)}deg`,
        delay: `${(random() * 0.14).toFixed(2)}s`,
        color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        round: index % 3 === 0,
        width: 5 + Math.round(random() * 5),
        height: 8 + Math.round(random() * 8),
      };
    });
  }, [seed]);

  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((piece, index) => (
        <span
          key={index}
          className={`confetti__piece ${piece.round ? 'is-round' : ''}`}
          style={
            {
              '--dx': `${piece.dx}px`,
              '--dy': `${piece.dy}px`,
              '--rot': piece.rot,
              '--delay': piece.delay,
              '--c': piece.color,
              width: piece.width,
              height: piece.height,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function pickFanItems(candidates: Item[]): Item[] {
  const picks: Item[] = [];
  for (const type of MEDIA_ORDER) {
    const match = candidates.find((item) => item.type === type);
    if (match) picks.push(match);
  }
  for (const item of candidates) {
    if (picks.length >= 3) break;
    if (!picks.includes(item)) picks.push(item);
  }
  return picks.slice(0, 3);
}

function resultReason(item: Item, filters: EveningFilters): string {
  const note = item.note.trim();
  if (note) return note;
  const mood = filters.mood ? MOOD_MAP[filters.mood] : null;
  if (mood && item.moods.includes(mood.id)) {
    return `Настроение «${mood.label.toLowerCase()}» — как раз про это.`;
  }
  if (item.favorite) return 'Лежит в избранном и давно ждёт своего часа.';
  if (filters.time <= 60) return 'Укладывается в час — успеешь и отдохнуть.';
  return 'Хороший вариант, чтобы провести вечер приятно.';
}

interface EveningResultProps {
  result: Item;
  filters: EveningFilters;
  accepted: boolean;
  onAccept: () => void;
  onRespin: () => void;
}

function EveningResult({ result, filters, accepted, onAccept, onRespin }: EveningResultProps) {
  const meta = MEDIA[result.type];
  const Icon = meta.icon;

  return (
    <div className="stage__result">
      <div className="result">
        <div className="result__top">
          <div className="result__cover">
            <CoverArt item={result} size="result" />
          </div>
          <div className="result__info">
            <span className="type-tag" data-type={result.type}>
              <Icon size={13} strokeWidth={2} />
              {meta.typeLabel}
              {result.catalogId ? ' · из «Открытий»' : ''}
            </span>
            <h2 className="result__title">{result.title}</h2>
            {(result.creator || result.year) && (
              <p className="result__creator">
                {result.creator}
                {result.creator && result.year ? ' · ' : ''}
                {result.year ?? ''}
              </p>
            )}
            <div className="result__facts">
              <span className="fact">
                <Clock3 size={14} />
                {formatDuration(result.durationMin)}
              </span>
              {result.genre && <span className="fact">{result.genre}</span>}
            </div>
          </div>
        </div>

        <p className="result__why">{resultReason(result, filters)}</p>

        <div className="result__actions">
          <button
            type="button"
            className={`btn btn--primary btn--lg result__accept ${accepted ? 'is-accepted' : ''}`}
            onClick={onAccept}
            disabled={accepted}
          >
            <Check size={18} />
            {accepted ? 'Записано в историю' : 'То, что нужно'}
          </button>
          <button type="button" className="btn btn--ghost btn--lg" onClick={onRespin}>
            <RefreshCw size={17} />
            Ещё раз
          </button>
        </div>
      </div>
      <Confetti seed={result.id} />
    </div>
  );
}

export function EveningView({
  items,
  history,
  onAccept,
  onOpenAdd,
  onOpenEdit,
  onNavigate,
  userName,
}: EveningViewProps) {
  const [time, setTime] = useState(120);
  const [mood, setMood] = useState<MoodId | null>(null);
  const [type, setType] = useState<MediaType | 'any'>('any');
  const [phase, setPhase] = useState<Phase>('idle');
  const [resultId, setResultId] = useState<string | null>(null);
  const [cycleId, setCycleId] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [sourceMode, setSourceMode] = useState<'auto' | 'shelf' | 'unfamiliar'>('auto');
  const timers = useRef<{ interval?: number; timeout?: number }>({});

  const filters: EveningFilters = { time, mood, type };
  const shelfCandidates = useMemo(
    () => getCandidates(items, { time, mood, type }),
    [items, time, mood, type],
  );
  const catalogPool = useMemo(
    () => (catalog ?? []).map((entry) => catalogItemToItem(entry, `catalog-${entry.id}`, 0)),
    [catalog],
  );
  const catalogCandidates = useMemo(() => {
    const shelfCatalogIds = new Set(
      items.map((item) => item.catalogId).filter((id): id is string => Boolean(id)),
    );
    return getCandidates(
      catalogPool.filter((item) => !item.catalogId || !shelfCatalogIds.has(item.catalogId)),
      { time, mood, type },
    );
  }, [catalogPool, items, time, mood, type]);
  const usingCatalog =
    sourceMode === 'unfamiliar' ||
    (sourceMode === 'auto' && shelfCandidates.length === 0 && catalogCandidates.length > 0);
  const candidates = usingCatalog ? catalogCandidates : shelfCandidates;
  const catalogLoading = catalog === null && !catalogError;
  const lookupPool = useMemo(() => [...items, ...catalogPool], [items, catalogPool]);
  const result = resultId ? (lookupPool.find((item) => item.id === resultId) ?? null) : null;
  const cycleItem = cycleId ? (lookupPool.find((item) => item.id === cycleId) ?? null) : null;
  const fanBase = useMemo(() => pickFanItems(candidates), [candidates]);
  const fanDisplay = phase === 'spinning' ? (cycleItem ? [cycleItem] : []) : fanBase;

  const clearTimers = useCallback(() => {
    if (timers.current.interval !== undefined) {
      window.clearInterval(timers.current.interval);
    }
    if (timers.current.timeout !== undefined) {
      window.clearTimeout(timers.current.timeout);
    }
    timers.current = {};
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    loadCatalog(controller.signal)
      .then((loaded) => {
        if (!active) return;
        setCatalog(loaded);
        setCatalogError(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setCatalogError(true);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [catalogAttempt]);

  useEffect(() => {
    if (phase === 'revealed' && resultId && !result) {
      setPhase('idle');
      setResultId(null);
      setAccepted(false);
    }
  }, [phase, resultId, result]);

  const spinning = phase === 'spinning';
  const greeting = `${greetingForHour(new Date().getHours())}${
    userName.trim() ? `, ${userName.trim()}` : ''
  }`;

  function resetResult() {
    if (spinning) return;
    setPhase('idle');
    setResultId(null);
    setCycleId(null);
    setAccepted(false);
  }

  function changeTime(value: number) {
    setTime(value);
    resetResult();
  }

  function changeMood(value: MoodId | null) {
    setMood(value);
    resetResult();
  }

  function changeType(value: MediaType | 'any') {
    setType(value);
    resetResult();
  }

  function changeSource(next: 'shelf' | 'unfamiliar') {
    setSourceMode(next);
    resetResult();
  }

  function resetFilters() {
    setTime(120);
    setMood(null);
    setType('any');
    resetResult();
  }

  function spin() {
    if (spinning || candidates.length === 0) return;
    clearTimers();
    if (sourceMode === 'auto' && usingCatalog) setSourceMode('unfamiliar');

    const finalItem = pickEvening(candidates, history);
    if (!finalItem) return;

    setAccepted(false);
    setResultId(null);
    setPhase('spinning');

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setCycleId(finalItem.id);
      timers.current.timeout = window.setTimeout(() => {
        timers.current = {};
        setCycleId(null);
        setResultId(finalItem.id);
        setPhase('revealed');
      }, 350);
      return;
    }

    let lastIndex = -1;
    const tick = () => {
      let index = Math.floor(Math.random() * candidates.length);
      if (candidates.length > 1 && index === lastIndex) {
        index = (index + 1) % candidates.length;
      }
      lastIndex = index;
      setCycleId(candidates[index].id);
    };

    tick();
    timers.current.interval = window.setInterval(tick, 95);
    timers.current.timeout = window.setTimeout(() => {
      if (timers.current.interval !== undefined) {
        window.clearInterval(timers.current.interval);
      }
      timers.current = {};
      setCycleId(null);
      setResultId(finalItem.id);
      setPhase('revealed');
    }, 1900);
  }

  function acceptResult() {
    if (!result || accepted) return;
    onAccept(result);
    setAccepted(true);
  }

  const waiting = useMemo(
    () =>
      items
        .filter((item) => item.status === 'want')
        .sort(
          (a, b) =>
            Number(b.favorite) - Number(a.favorite) || b.createdAt - a.createdAt,
        )
        .slice(0, 4),
    [items],
  );

  return (
    <>
      <PageHeader
        title={greeting}
        subtitle="Свободный вечер — это хорошо. Давай выберем, чем его наполнить."
        onAdd={onOpenAdd}
      />

      <section className="picker-card" aria-label="Подбор на вечер">
        <div className="picker-controls">
          <div className="picker-heading">
            <span className="eyebrow">
              <span className="eyebrow__dot" />
              Подбор на вечер
            </span>
            <h2>Чем займёмся сегодня?</h2>
            <p>
              Отметь, сколько есть времени и какое настроение, — «Вечер» перемешает полку и
              выберет одно за тебя.
            </p>
          </div>

          <div className="picker-field">
            <div className="picker-field__head">
              <span className="picker-field__label">
                <Clock3 size={15} />
                Сколько есть времени?
              </span>
            </div>
            <div className="segmented" role="group" aria-label="Сколько есть времени">
              {TIME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`seg-btn ${time === option.value ? 'is-active' : ''}`}
                  aria-pressed={time === option.value}
                  onClick={() => changeTime(option.value)}
                  disabled={spinning}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="picker-field">
            <div className="picker-field__head">
              <span className="picker-field__label">
                <MoonStar size={15} />
                Какое настроение?
              </span>
              {mood && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => changeMood(null)}
                  disabled={spinning}
                >
                  Сбросить
                </button>
              )}
            </div>
            <div className="mood-grid" role="group" aria-label="Настроение">
              {MOODS.map((entry) => {
                const Icon = entry.icon;
                const active = mood === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={`mood-chip ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => changeMood(active ? null : entry.id)}
                    disabled={spinning}
                  >
                    <Icon size={16} strokeWidth={1.9} />
                    {entry.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="picker-field">
            <div className="picker-field__head">
              <span className="picker-field__label">
                <SlidersHorizontal size={15} />
                Что хочется?
              </span>
            </div>
            <div className="type-filter" role="group" aria-label="Формат">
              <button
                type="button"
                className={`type-chip ${type === 'any' ? 'is-active' : ''}`}
                aria-pressed={type === 'any'}
                onClick={() => changeType('any')}
                disabled={spinning}
              >
                <Sparkles size={15} />
                Всё равно
              </button>
              {MEDIA_ORDER.map((entry) => {
                const meta = MEDIA[entry];
                const Icon = meta.icon;
                return (
                  <button
                    key={entry}
                    type="button"
                    className={`type-chip ${type === entry ? 'is-active' : ''}`}
                    data-type={entry}
                    aria-pressed={type === entry}
                    onClick={() => changeType(entry)}
                    disabled={spinning}
                  >
                    <Icon size={15} strokeWidth={1.9} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="picker-field">
            <div className="picker-field__head">
              <span className="picker-field__label">
                <LibraryBig size={15} />
                Откуда крутить?
              </span>
            </div>
            <div className="source-switch" role="group" aria-label="Откуда выбирать варианты">
              <button
                type="button"
                className={`source-btn ${usingCatalog ? '' : 'is-active'}`}
                aria-pressed={!usingCatalog}
                disabled={spinning}
                onClick={() => changeSource('shelf')}
              >
                <LibraryBig size={15} strokeWidth={1.9} />
                Моя полка
              </button>
              <button
                type="button"
                className={`source-btn ${usingCatalog ? 'is-active' : ''}`}
                aria-pressed={usingCatalog}
                disabled={spinning}
                onClick={() => changeSource('unfamiliar')}
              >
                <Sparkles size={15} strokeWidth={1.9} />
                Незнакомое
              </button>
            </div>
          </div>

          <div className="picker-cta">
            <button
              type="button"
              className="btn btn--primary btn--spin"
              onClick={spin}
              disabled={spinning || candidates.length === 0}
            >
              {spinning ? (
                <>
                  <span className="spinner" />
                  Подбираем…
                </>
              ) : (
                <>
                  <Shuffle size={20} />
                  {phase === 'revealed' ? 'Крутить ещё раз' : 'Крутить вечер'}
                </>
              )}
            </button>
            <p className="picker-cta__hint">
              {usingCatalog && candidates.length > 0 ? (
                <>
                  В «Открытиях» подходит <strong>{candidates.length}</strong>{' '}
                  {plural(candidates.length, ['вариант', 'варианта', 'вариантов'])}
                </>
              ) : candidates.length > 0 ? (
                <>
                  Подходит <strong>{candidates.length}</strong>{' '}
                  {plural(candidates.length, ['вариант', 'варианта', 'вариантов'])}
                </>
              ) : usingCatalog ? (
                'В «Открытиях» под такие условия пока ничего нет'
              ) : catalogLoading && sourceMode !== 'shelf' ? (
                'Заглядываем в «Открытия»…'
              ) : (
                'Под такие условия пока ничего нет'
              )}
            </p>
          </div>

          {candidates.length === 0 && !spinning && !catalogLoading && (
            <div className="picker-empty" role="status">
              <Info size={17} />
              <div>
                <p>
                  {usingCatalog
                    ? catalogError
                      ? 'Не удалось загрузить «Открытия». Проверь интернет или попробуй ещё раз.'
                      : 'В «Открытиях» под такие условия ничего не нашлось. Попробуй другое время или настроение.'
                    : items.length === 0
                      ? 'На полке пока пусто. Добавь желание вручную или переключись на «Незнакомое».'
                      : `На полке под такие условия ничего не нашлось. Попробуй смягчить фильтры${
                          catalogCandidates.length > 0 ? ' или переключиться на «Незнакомое»' : ''
                        }.`}
                </p>
                <div className="picker-empty__actions">
                  {(items.length > 0 || catalog) && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={resetFilters}
                      disabled={spinning}
                    >
                      Сбросить настройки
                    </button>
                  )}
                  {!usingCatalog && catalogCandidates.length > 0 && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => changeSource('unfamiliar')}
                      disabled={spinning}
                    >
                      Попробовать «Незнакомое»
                    </button>
                  )}
                  {catalogError && (usingCatalog || items.length === 0) && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        setCatalogError(false);
                        setCatalogAttempt((attempt) => attempt + 1);
                      }}
                    >
                      Повторить загрузку «Открытий»
                    </button>
                  )}
                  <button type="button" className="link-btn" onClick={onOpenAdd}>
                    Добавить на полку
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className={`stage ${phase === 'revealed' && result ? 'stage--result' : ''}`}>
          {phase === 'revealed' && result ? (
            <EveningResult
              result={result}
              filters={filters}
              accepted={accepted}
              onAccept={acceptResult}
              onRespin={spin}
            />
          ) : (
            <div className={`stage__idle ${spinning ? 'is-spinning' : ''}`}>
              {fanDisplay.length > 0 ? (
                <div
                  className={`fan fan--count-${fanDisplay.length} ${
                    spinning ? 'fan--spinning' : ''
                  }`}
                >
                  {fanDisplay.map((item) => (
                    <div
                      className="fan__card"
                      key={spinning ? 'spinning' : item.id}
                    >
                      <CoverArt item={item} size="stage" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="fan-empty">
                  <span className="fan-empty__icon">
                    <MoonStar size={30} strokeWidth={1.6} />
                  </span>
                  <p>Здесь появятся варианты для твоего вечера</p>
                </div>
              )}

              <div className="stage__caption">
                {spinning ? (
                  <>
                    <span className="spinner spinner--sm" />
                    Перемешиваем варианты…
                  </>
                ) : candidates.length > 0 ? (
                  <>
                    <Sparkles size={14} />
                    {usingCatalog ? 'В «Открытиях» ' : ''}
                    {candidates.length}{' '}
                    {plural(candidates.length, ['вариант', 'варианта', 'вариантов'])}{' '}
                    {plural(candidates.length, ['ждёт', 'ждут', 'ждут'])} своего часа
                  </>
                ) : catalogLoading && items.length === 0 ? (
                  'Заглядываем в «Открытия»…'
                ) : (
                  'Смягчи фильтры — и здесь появятся варианты'
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="shelf-preview" aria-label="Ждёт своего часа">
        <div className="section-head">
          <div>
            <h2>Ждёт своего часа</h2>
            <p>Несколько желаний с твоей полки</p>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => onNavigate('library')}
          >
            Вся полка <ArrowRight size={16} />
          </button>
        </div>

        {waiting.length > 0 ? (
          <div className="mini-list">
            {waiting.map((item) => (
              <button
                key={item.id}
                type="button"
                className="mini-item"
                data-type={item.type}
                onClick={() => onOpenEdit(item.id)}
                aria-label={`Открыть карточку: ${item.title}`}
              >
                <CoverArt item={item} size="mini" />
                <span className="mini-item__body">
                  <span className="mini-item__type">
                    {MEDIA[item.type].typeLabel}
                    {item.year ? ` · ${item.year}` : ''}
                  </span>
                  <span className="mini-item__title">{item.title}</span>
                  <span className="mini-item__meta">
                    {formatDuration(item.durationMin)}
                    {item.genre ? ` · ${item.genre}` : ''}
                  </span>
                </span>
                <ArrowRight size={16} className="mini-item__arrow" />
              </button>
            ))}
          </div>
        ) : (
          <div className="mini-empty">
            <span>На полке нет того, что ещё ждёт своего часа.</span>
            <button type="button" className="link-btn" onClick={onOpenAdd}>
              Добавить желание
            </button>
          </div>
        )}
      </section>
    </>
  );
}
