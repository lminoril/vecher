import { useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Star, Trash2, X } from 'lucide-react';
import {
  MEDIA,
  MEDIA_ORDER,
  MOODS,
  TONE_LABELS,
} from '../lib/meta';
import { STATUSES, TONE_IDS } from '../types';
import type { Item, ItemDraft, MediaType, MoodId } from '../types';
import { CoverArt } from './CoverArt';
import { Modal } from './Modal';

interface FieldErrors {
  title?: string;
  durationMin?: string;
  year?: string;
  moods?: string;
}

interface ItemModalProps {
  item: Item | null;
  initialType?: MediaType;
  onSave: (draft: ItemDraft) => void;
  onClose: () => void;
  onDelete?: (item: Item) => void;
}

function emptyDraft(type: MediaType): ItemDraft {
  const media = MEDIA[type];
  return {
    title: '',
    creator: '',
    type,
    genre: '',
    year: null,
    durationMin: media.defaultDuration,
    moods: ['cozy'],
    status: 'want',
    rating: 0,
    note: '',
    favorite: false,
    tone: media.defaultTone,
    symbol: media.defaultSymbol,
  };
}

function draftFromItem(item: Item): ItemDraft {
  return {
    title: item.title,
    creator: item.creator,
    type: item.type,
    genre: item.genre,
    year: item.year,
    durationMin: item.durationMin,
    moods: [...item.moods],
    status: item.status,
    rating: item.rating,
    note: item.note,
    favorite: item.favorite,
    tone: item.tone,
    symbol: item.symbol,
    coverUrl: item.coverUrl,
    catalogId: item.catalogId,
  };
}

export function ItemModal({ item, initialType = 'movie', onSave, onClose, onDelete }: ItemModalProps) {
  const [draft, setDraft] = useState<ItemDraft>(() =>
    item ? draftFromItem(item) : emptyDraft(initialType),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const media = MEDIA[draft.type];
  const titleId = 'item-modal-title';

  function clearError(key: keyof FieldErrors) {
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function setField<K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (key === 'title' || key === 'durationMin' || key === 'year' || key === 'moods') {
      clearError(key);
    }
  }

  function changeType(nextType: MediaType) {
    if (nextType === draft.type) return;
    setDraft((prev) => {
      const from = MEDIA[prev.type];
      const to = MEDIA[nextType];
      return {
        ...prev,
        type: nextType,
        tone: prev.tone === from.defaultTone ? to.defaultTone : prev.tone,
        symbol: prev.symbol === from.defaultSymbol ? to.defaultSymbol : prev.symbol,
        durationMin:
          prev.durationMin === from.defaultDuration ? to.defaultDuration : prev.durationMin,
      };
    });
  }

  function toggleMood(mood: MoodId) {
    setDraft((prev) => ({
      ...prev,
      moods: prev.moods.includes(mood)
        ? prev.moods.filter((entry) => entry !== mood)
        : [...prev.moods, mood],
    }));
    clearError('moods');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FieldErrors = {};
    const title = draft.title.trim();
    const duration = Number(draft.durationMin);

    if (!title) nextErrors.title = 'Без названия не получится — придумай хотя бы короткое.';
    if (!Number.isFinite(duration) || duration <= 0 || duration > 1440) {
      nextErrors.durationMin = 'Укажи целое число минут: от 1 до 1440.';
    }
    if (
      draft.year !== null &&
      (!Number.isInteger(draft.year) ||
        draft.year < 1800 ||
        draft.year > new Date().getFullYear() + 1)
    ) {
      nextErrors.year = 'Проверь год.';
    }
    if (draft.moods.length === 0) nextErrors.moods = 'Выбери хотя бы одно настроение.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onSave({
      ...draft,
      title,
      creator: draft.creator.trim(),
      genre: draft.genre.trim(),
      year: draft.year,
      durationMin: Math.round(duration),
      rating: Math.min(5, Math.max(0, Math.round(draft.rating))),
      note: draft.note.trim(),
      symbol: draft.symbol.trim() || media.defaultSymbol,
    });
  }

  const preview = {
    title: draft.title.trim() || 'Твоя карточка',
    creator: draft.creator,
    type: draft.type,
    tone: draft.tone,
    symbol: draft.symbol,
    coverUrl: draft.coverUrl,
  };

  return (
    <Modal labelledBy={titleId} onClose={onClose}>
      <form className="item-form" onSubmit={handleSubmit} noValidate>
        <header className="item-form__head">
          <div>
            <span className="eyebrow">{item ? 'Редактирование' : 'Новая карточка'}</span>
            <h2 id={titleId}>{item ? 'Настроим карточку' : 'Что добавим на полку?'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={19} />
          </button>
        </header>

        <div className="item-form__body">
          <fieldset className="form-block">
            <legend className="form-label">Что это?</legend>
            <div className="type-picker">
              {MEDIA_ORDER.map((type) => {
                const meta = MEDIA[type];
                const Icon = meta.icon;
                return (
                  <button
                    key={type}
                    type="button"
                    className={`type-option ${draft.type === type ? 'is-active' : ''}`}
                    data-type={type}
                    aria-pressed={draft.type === type}
                    onClick={() => changeType(type)}
                  >
                    <span className="type-option__icon">
                      <Icon size={18} />
                    </span>
                    {meta.typeLabel}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="form-grid">
            <div className="form-field form-field--full">
              <label className="form-label" htmlFor="f-title">
                Название
              </label>
              <input
                id="f-title"
                className={`input ${errors.title ? 'has-error' : ''}`}
                value={draft.title}
                onChange={(event) => setField('title', event.target.value)}
                placeholder="Например, «Дюна: Часть вторая»"
                autoComplete="off"
                autoFocus
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'f-title-error' : undefined}
              />
              {errors.title && (
                <p className="form-error" id="f-title-error">
                  {errors.title}
                </p>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="f-creator">
                {media.creatorLabel} <span className="form-label__opt">необязательно</span>
              </label>
              <input
                id="f-creator"
                className="input"
                value={draft.creator}
                onChange={(event) => setField('creator', event.target.value)}
                placeholder={media.creatorPlaceholder}
                autoComplete="off"
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="f-genre">
                Жанр <span className="form-label__opt">необязательно</span>
              </label>
              <input
                id="f-genre"
                className="input"
                value={draft.genre}
                onChange={(event) => setField('genre', event.target.value)}
                placeholder={media.genrePlaceholder}
                autoComplete="off"
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="f-year">
                Год
              </label>
              <input
                id="f-year"
                className={`input ${errors.year ? 'has-error' : ''}`}
                type="number"
                inputMode="numeric"
                value={draft.year ?? ''}
                onChange={(event) =>
                  setField('year', event.target.value === '' ? null : Number(event.target.value))
                }
                placeholder="2024"
                aria-invalid={Boolean(errors.year)}
              />
              {errors.year && <p className="form-error">{errors.year}</p>}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="f-duration">
                Длительность, мин
              </label>
              <input
                id="f-duration"
                className={`input ${errors.durationMin ? 'has-error' : ''}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={1440}
                value={draft.durationMin || ''}
                onChange={(event) => setField('durationMin', Number(event.target.value))}
                placeholder="90"
                aria-invalid={Boolean(errors.durationMin)}
              />
              {errors.durationMin ? (
                <p className="form-error">{errors.durationMin}</p>
              ) : (
                <p className="form-hint">Сколько нужно на один заход</p>
              )}
            </div>
          </div>

          <fieldset className="form-block">
            <legend className="form-label">
              Настроение <span className="form-label__opt">можно несколько</span>
            </legend>
            <div className="mood-picker">
              {MOODS.map((mood) => {
                const Icon = mood.icon;
                const active = draft.moods.includes(mood.id);
                return (
                  <button
                    key={mood.id}
                    type="button"
                    className={`mood-option ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => toggleMood(mood.id)}
                  >
                    <Icon size={15} strokeWidth={1.9} />
                    {mood.label}
                  </button>
                );
              })}
            </div>
            {errors.moods && <p className="form-error">{errors.moods}</p>}
          </fieldset>

          <fieldset className="form-block">
            <legend className="form-label">Статус</legend>
            <div className="status-picker">
              {STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`status-option ${draft.status === status ? 'is-active' : ''}`}
                  data-status={status}
                  aria-pressed={draft.status === status}
                  onClick={() => setField('status', status)}
                >
                  <span className="status-dot" />
                  {media.statusLabels[status]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="form-field">
            <span className="form-label" id="rating-label">
              Оценка <span className="form-label__opt">необязательно</span>
            </span>
            <div className="rating-input" role="group" aria-labelledby="rating-label">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`rating-star ${draft.rating >= value ? 'is-on' : ''}`}
                  onClick={() => setField('rating', draft.rating === value ? 0 : value)}
                  aria-label={`${value} из 5`}
                  aria-pressed={draft.rating === value}
                >
                  <Star size={21} fill={draft.rating >= value ? 'currentColor' : 'none'} />
                </button>
              ))}
              <span className="rating-input__text">
                {draft.rating > 0 ? `${draft.rating} из 5` : 'Пока без оценки'}
              </span>
            </div>
          </div>

          <div className="cover-editor">
            <CoverArt item={preview} size="tiny" />
            <div className="cover-editor__controls">
              <span className="form-label">Обложка</span>
              <div className="tone-picker" role="group" aria-label="Цвет обложки">
                {TONE_IDS.map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    className={`tone-swatch ${draft.tone === tone ? 'is-active' : ''}`}
                    data-tone={tone}
                    onClick={() => setField('tone', tone)}
                    aria-label={TONE_LABELS[tone]}
                    aria-pressed={draft.tone === tone}
                    title={TONE_LABELS[tone]}
                  />
                ))}
              </div>
              <label className="symbol-field" htmlFor="f-symbol">
                <span>Символ</span>
                <input
                  id="f-symbol"
                  className="input input--symbol"
                  value={draft.symbol}
                  onChange={(event) => setField('symbol', event.target.value.slice(0, 8))}
                  placeholder={media.defaultSymbol}
                  maxLength={8}
                  autoComplete="off"
                />
              </label>
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="f-note">
              Заметка <span className="form-label__opt">необязательно</span>
            </label>
            <textarea
              id="f-note"
              className="input textarea"
              rows={2}
              value={draft.note}
              onChange={(event) => setField('note', event.target.value)}
              placeholder="Почему хочется это увидеть или что зацепило?"
            />
          </div>
        </div>

        <footer className="item-form__foot">
          {item && onDelete ? (
            confirmDelete ? (
              <div className="delete-confirm">
                <span>Удалить карточку?</span>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={() => onDelete(item)}
                >
                  Удалить
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Оставить
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--danger-ghost"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={16} /> Удалить
              </button>
            )
          ) : (
            <span />
          )}
          <div className="item-form__foot-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Отмена
            </button>
            <button type="submit" className="btn btn--primary">
              <Check size={17} />
              {item ? 'Сохранить' : 'На полку'}
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
