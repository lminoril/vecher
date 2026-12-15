import { Check, Clock3, Plus } from 'lucide-react';
import { formatDuration } from '../lib/format';
import { MEDIA, MOOD_MAP } from '../lib/meta';
import type { CatalogItem } from '../types';
import { CoverArt } from './CoverArt';

interface CatalogCardProps {
  item: CatalogItem;
  onShelf: boolean;
  onAdd: (item: CatalogItem) => void;
}

export function CatalogCard({ item, onShelf, onAdd }: CatalogCardProps) {
  const meta = MEDIA[item.type];
  const Icon = meta.icon;
  const typeLabel =
    item.type === 'music' ? (item.musicKind === 'track' ? 'Трек' : 'Альбом') : meta.typeLabel;

  return (
    <article className="catalog-card" data-type={item.type}>
      <div className="catalog-card__cover">
        <CoverArt item={item} size="card" />
      </div>
      <div className="catalog-card__body">
        <div className="catalog-card__top">
          <span className="catalog-card__type">
            <Icon size={12} strokeWidth={2} />
            {typeLabel}
            {item.year ? ` · ${item.year}` : ''}
          </span>
          <span className="catalog-card__duration">
            <Clock3 size={12} />
            {formatDuration(item.durationMin)}
          </span>
        </div>
        <h3 className="catalog-card__title">{item.title}</h3>
        {(item.creator || item.genre) && (
          <p className="catalog-card__creator">
            {[item.creator, item.genre].filter(Boolean).join(' · ')}
          </p>
        )}
        <p className="catalog-card__desc">{item.description}</p>
        <div className="catalog-card__foot">
          <div className="catalog-card__tags">
            {item.moods.slice(0, 2).map((moodId) => {
              const mood = MOOD_MAP[moodId];
              const MoodIcon = mood.icon;
              return (
                <span className="catalog-card__mood" key={moodId}>
                  <MoodIcon size={11} strokeWidth={1.9} />
                  {mood.label}
                </span>
              );
            })}
          </div>
          <button
            type="button"
            className={`btn btn--sm catalog-card__add ${onShelf ? 'is-added' : 'btn--primary'}`}
            onClick={() => onAdd(item)}
            disabled={onShelf}
          >
            {onShelf ? (
              <>
                <Check size={15} /> На полке
              </>
            ) : (
              <>
                <Plus size={15} /> На полку
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
