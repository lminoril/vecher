import { Clock3, Heart } from 'lucide-react';
import { formatDuration } from '../lib/format';
import { MEDIA, STATUS_META } from '../lib/meta';
import type { Item } from '../types';
import { CoverArt } from './CoverArt';
import { StarRating } from './Stars';

interface ItemCardProps {
  item: Item;
  onEdit: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

export function ItemCard({ item, onEdit, onToggleFavorite }: ItemCardProps) {
  const media = MEDIA[item.type];
  const status = STATUS_META[item.status];
  const Icon = media.icon;
  const typeLabel =
    item.type === 'music' ? (item.musicKind === 'track' ? 'Трек' : 'Альбом') : media.typeLabel;

  return (
    <article className="item-card" data-type={item.type}>
      <button
        type="button"
        className="item-card__main"
        onClick={() => onEdit(item.id)}
        aria-label={`Открыть карточку: ${item.title}`}
      >
        <span className="item-card__visual">
          <CoverArt item={item} size="card" />
          <span className="status-pill" data-status={item.status}>
            <span className="status-dot" />
            {status.short}
          </span>
        </span>
        <span className="item-card__info">
          <span className="item-card__eyebrow">
            <span className="item-card__type">
              <Icon size={12} strokeWidth={2} />
              {typeLabel}
              {item.year ? ` · ${item.year}` : ''}
            </span>
            {item.rating > 0 && (
              <span className="item-card__rating">
                <StarRating value={item.rating} size={13} />
              </span>
            )}
          </span>
          <span className="item-card__title">{item.title}</span>
          {item.creator && <span className="item-card__creator">{item.creator}</span>}
          <span className="item-card__foot">
            <span className="item-card__duration">
              <Clock3 size={13} />
              {formatDuration(item.durationMin)}
            </span>
            {item.genre && (
              <>
                <span className="sep">·</span>
                <span className="item-card__genre">{item.genre}</span>
              </>
            )}
          </span>
        </span>
      </button>

      <button
        type="button"
        className={`fav-btn ${item.favorite ? 'is-active' : ''}`}
        onClick={() => onToggleFavorite(item.id)}
        aria-pressed={item.favorite}
        aria-label={
          item.favorite
            ? `Убрать из избранного: ${item.title}`
            : `Добавить в избранное: ${item.title}`
        }
        title={item.favorite ? 'Убрать из избранного' : 'В избранное'}
      >
        <Heart size={17} fill={item.favorite ? 'currentColor' : 'none'} strokeWidth={1.9} />
      </button>
    </article>
  );
}
