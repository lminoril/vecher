import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parseLetterboxdExport, parseSpotifyExport } from './importers';

describe('импорт Letterboxd', () => {
  it('читает watched, watchlist и ratings из ZIP, учитывает кавычки и оценки', () => {
    const zip = zipSync({
      'letterboxd/watched.csv': strToU8(
        'Date,Name,Year,Letterboxd URI\n2024-03-01,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/\n2023-01-02,"Hello, World",2020,https://letterboxd.com/film/hello-world/\n',
      ),
      'letterboxd/watchlist.csv': strToU8(
        'Date,Name,Year,Letterboxd URI\n2025-01-01,Arrival,2016,https://letterboxd.com/film/arrival/\n2024-01-01,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/\n',
      ),
      'letterboxd/ratings.csv': strToU8(
        'Date,Name,Year,Letterboxd URI,Rating\n2024-03-02,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/,4.5\n',
      ),
    });
    const result = parseLetterboxdExport('letterboxd-export.zip', zip, { now: 1000 });
    expect(result.items).toHaveLength(3);
    expect(result.watched).toBe(2);
    expect(result.watchlist).toBe(1);
    expect(result.rated).toBe(1);
    const dune = result.items.find((item) => item.id === 'letterboxd-dune-part-two');
    expect(dune?.status).toBe('done');
    expect(dune?.rating).toBe(4.5);
    expect(dune?.type).toBe('movie');
    expect(dune?.durationMin).toBe(120);
    expect(result.items.find((item) => item.id === 'letterboxd-hello-world')?.title).toBe('Hello, World');
    expect(result.items.find((item) => item.id === 'letterboxd-arrival')?.status).toBe('want');
  });

  it('обогащает карточку постером из каталога при совпадении названия и года', () => {
    const zip = zipSync({
      'watched.csv': strToU8(
        'Date,Name,Year,Letterboxd URI\n2024-03-01,Dune: Part Two,2024,https://letterboxd.com/film/dune-part-two/\n',
      ),
    });
    const result = parseLetterboxdExport('watched.csv', zip, {
      catalog: [{
        id: 'cine-tt15239678',
        title: 'Dune: Part Two',
        creator: 'Дени Вильнёв',
        type: 'movie',
        genre: 'Фантастика',
        year: 2024,
        durationMin: 166,
        moods: ['deep'],
        description: 'Описание',
        coverUrl: 'https://images.metahub.space/poster/medium/tt15239678/img',
        tone: 'amber',
        symbol: '🎬',
        source: 'cinemeta',
      }],
    });
    expect(result.items[0].coverUrl).toContain('tt15239678');
    expect(result.items[0].genre).toBe('Фантастика');
    expect(result.items[0].catalogId).toBe('cine-tt15239678');
  });

  it('отклоняет пустой файл и объясняет понятной ошибкой', () => {
    expect(() => parseLetterboxdExport('random.zip', zipSync({ 'readme.txt': strToU8('нет данных') }))).toThrow(/watched\.csv/);
    expect(() => parseLetterboxdExport('empty.csv', strToU8('Date,Name,Year,Letterboxd URI\n'))).toThrow(/не нашлось фильмов/);
  });
});

describe('импорт Spotify', () => {
  it('группирует сохранённые треки по альбомам и объединяет их с сохранёнными альбомами', () => {
    const library = {
      tracks: [
        { artist: 'Radiohead', album: 'In Rainbows', track: '15 Step', uri: 'spotify:track:1' },
        { artist: 'Radiohead', album: 'In Rainbows', track: 'Nude', uri: 'spotify:track:2' },
        { artist: 'Daft Punk', album: 'Discovery', track: 'One More Time', uri: 'spotify:track:3' },
        { artist: 'Bad row' },
      ],
      albums: [
        { artist: 'Daft Punk', album: 'Discovery', uri: 'spotify:album:1' },
        { artist: 'Miyagi', album: 'SUSPENSE', uri: 'spotify:album:2' },
      ],
      artists: [{ name: 'Not an album' }],
    };
    const zip = zipSync({ 'Spotify Account Data/YourLibrary.json': strToU8(JSON.stringify(library)) });
    const result = parseSpotifyExport('spotify-data.zip', zip, { now: 5000 });
    expect(result.items).toHaveLength(3);
    expect(result.tracks).toBe(3);
    expect(result.albums).toBe(2);
    expect(result.skipped).toBe(1);
    expect(result.items.filter((item) => item.type === 'music')).toHaveLength(3);
    const radiohead = result.items.find((item) => item.title === 'In Rainbows');
    expect(radiohead?.creator).toBe('Radiohead');
    expect(radiohead?.status).toBe('want');
    // повторный импорт даёт те же id — дубликаты на полке не появятся
    const again = parseSpotifyExport('YourLibrary.json', strToU8(JSON.stringify(library)));
    expect(again.items.map((item) => item.id).sort()).toEqual(result.items.map((item) => item.id).sort());
  });

  it('выдаёт понятную ошибку для чужого JSON', () => {
    expect(() => parseSpotifyExport('other.json', strToU8('{"foo":[]}'))).toThrow(/YourLibrary\.json/);
    expect(() => parseSpotifyExport('broken.json', strToU8('{oops'))).toThrow(/JSON/);
  });
});
