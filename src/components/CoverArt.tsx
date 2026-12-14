import { useEffect, useState } from 'react';
import { MEDIA } from '../lib/meta';
import type { MediaType, ToneId } from '../types';

export interface CoverSubject {
  title: string;
  creator: string;
  type: MediaType;
  tone: ToneId;
  symbol: string;
  coverUrl?: string;
}

export type CoverSize = 'card' | 'result' | 'stage' | 'mini' | 'tiny';

/**
 * Обложка генерируется из цвета, символа и названия — никаких внешних картинок,
 * поэтому полка выглядит цельно и работает офлайн.
 */
export function CoverArt({ item, size = 'card' }: { item: CoverSubject; size?: CoverSize }) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [item.coverUrl]);

  const hasPhoto = Boolean(item.coverUrl) && !imageFailed;

  return (
    <span
      className={`cover cover--${size} ${hasPhoto ? 'cover--photo' : ''}`}
      data-tone={item.tone}
      data-type={item.type}
      aria-hidden="true"
    >
      {hasPhoto ? (
        <img
          className="cover__image"
          src={item.coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <>
          <span className="cover__orb cover__orb--a" />
          <span className="cover__orb cover__orb--b" />
          <span className="cover__ring cover__ring--a" />
          <span className="cover__ring cover__ring--b" />
          <span className="cover__grain" />
          <span className="cover__symbol">{item.symbol || MEDIA[item.type].defaultSymbol}</span>
          <span className="cover__shade" />
          <span className="cover__caption">
            {item.creator.trim() && <span className="cover__creator">{item.creator}</span>}
            <span className="cover__title">{item.title.trim() || 'Без названия'}</span>
          </span>
        </>
      )}
    </span>
  );
}
