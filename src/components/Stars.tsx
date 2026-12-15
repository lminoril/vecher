import { Star } from 'lucide-react';
import type { CSSProperties } from 'react';

interface StarRatingProps {
  value: number;
  size?: number;
  className?: string;
}

/** Пятизвёздочная шкала с половинками: 4.5 заполняет четыре с половиной звезды. */
export function StarRating({ value, size = 13, className = '' }: StarRatingProps) {
  const safeValue = Math.min(5, Math.max(0, value));
  return (
    <span
      className={`stars-display ${className}`}
      role="img"
      aria-label={`Оценка ${safeValue.toFixed(1).replace('.', ',')} из 5`}
    >
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.min(1, Math.max(0, safeValue - index));
        return (
          <span
            key={index}
            className="star-slot"
            style={{ width: size, height: size, '--star-fill': `${fill * 100}%` } as CSSProperties}
          >
            <Star size={size} strokeWidth={1.7} aria-hidden="true" />
            <span className="star-slot__fill">
              <Star size={size} strokeWidth={1.7} fill="currentColor" aria-hidden="true" />
            </span>
          </span>
        );
      })}
    </span>
  );
}

interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  size?: number;
  labelledBy?: string;
}

/** Интерактивная оценка: 10 полузвёздных зон, повторный клик снимает оценку. */
export function StarRatingInput({ value, onChange, size = 22, labelledBy }: StarRatingInputProps) {
  return (
    <div className="rating-input" role="group" aria-labelledby={labelledBy}>
      <span className="rating-input__stars">
        <StarRating value={value} size={size} />
        <span className="rating-input__hitbox">
          {Array.from({ length: 10 }, (_, index) => {
            const rating = (index + 1) * 0.5;
            return (
              <button
                key={rating}
                type="button"
                className="rating-hit"
                onClick={() => onChange(value === rating ? 0 : rating)}
                aria-label={rating === 1 ? '1 звезда' : `${rating.toFixed(1).replace('.', ',')} из 5`}
                aria-pressed={value === rating}
              />
            );
          })}
        </span>
      </span>
      <span className="rating-input__text">
        {value > 0 ? `${value.toFixed(1).replace('.', ',')} из 5` : 'Пока без оценки'}
      </span>
    </div>
  );
}
