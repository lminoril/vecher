// Сборка стартового каталога «Открытий» из публичных источников:
//   кино    — Cinemeta (метаданные IMDb/TMDB), старые русские описания сохраняются;
//   игры    — Steam Store (старые 127) + SteamSpy (остальные) и обложки Steam CDN;
//   музыка  — Apple Music/iTunes (альбомы) + Deezer (альбомы и треки).
//
// Запуск: node scripts/build-catalog.mjs [--refresh]
// Результат: public/catalog.json. Сырые ответы кэшируются в scripts/.catalog-cache.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, 'scripts', '.catalog-cache');
await mkdir(cacheDir, { recursive: true });

const REFRESH = process.argv.includes('--refresh');
const USER_AGENT = 'VecherCatalogBuilder/1.0 (personal non-commercial PWA)';
const TARGET = { movie: 3200, game: 560, album: 130, track: 3000 };
// Личные предпочтения владельца: эти игры не показываем в «Открытиях».
const EXCLUDED_GAME_RE = /\b(dota|fortnite|counter[- ]?strike|cs:?go|cs2)\b/i;
// Русская музыка исключена по личной просьбе владельца: кириллица, русские жанры
// и исполнители, которые в каталогах пишутся латиницей.
const RUSSIAN_MUSIC_ARTIST_RE =
  /^(miyagi|yasmi|icegergert|scirena|newlightchild|macan|madk1d|friendly thug|kai angel|playingtheangel|kino|zivert|basta|guf|dolphin|husky|noggano|villain|mayot|navai|terelya|anna asti|artik|zemfira|mikhail krug|gone\.fludd|scally milano|bushido|oxxxymiron)\b/i;
function isRussianMusic(item) {
  return (
    /[А-Яа-яЁё]/.test(item.title + item.creator) ||
    /русск|russian|на русском|шансон/i.test(item.genre ?? '') ||
    RUSSIAN_MUSIC_ARTIST_RE.test(item.creator ?? '')
  );
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Старые русские описания из прошлой версии каталога сохраняем: переводчик может быть
// недоступен (429), а новые описания при необходимости переведём отдельным проходом.
let previousDescriptionById = new Map();
let previousCatalogItems = [];
try {
  let oldCatalog;
  try {
    oldCatalog = JSON.parse(await readFile(path.join(root, 'scripts', '.catalog-before-expand.json'), 'utf8'));
  } catch {
    oldCatalog = JSON.parse(await readFile(path.join(root, 'public', 'catalog.json'), 'utf8'));
  }
  previousCatalogItems = Array.isArray(oldCatalog.items) ? oldCatalog.items : [];
  previousDescriptionById = new Map(
    (oldCatalog.items ?? [])
      .filter((item) => item.type === 'movie' && item.description && /[А-Яа-яЁё]/.test(item.description))
      .map((item) => [item.id, item.description]),
  );
} catch {
  // предыдущего каталога нет — используем описания из источника
}

const TONES = {
  movie: ['amber', 'coral', 'rose', 'ocean', 'plum', 'night', 'violet', 'mint'],
  game: ['violet', 'ocean', 'coral', 'night', 'plum', 'mint', 'amber'],
  music: ['mint', 'lime', 'amber', 'plum', 'rose', 'ocean', 'violet'],
};

function cachePath(url, ext = 'txt') {
  return path.join(cacheDir, `${createHash('sha1').update(url).digest('hex')}.${ext}`);
}

async function fetchText(url, { headers = {}, timeoutMs = 30000, attempts = 5 } = {}) {
  const file = cachePath(url);
  if (!REFRESH) {
    try {
      return await readFile(file, 'utf8');
    } catch {
      // кэша ещё нет
    }
  }

  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      await writeFile(file, text);
      return text;
    } catch (error) {
      lastError = error;
      await sleep(700 * (attempt + 1));
    }
  }
  throw new Error(`Не удалось загрузить ${url}: ${lastError?.message}`);
}

async function fetchJson(url, options) {
  return JSON.parse(await fetchText(url, options));
}

async function urlWorks(url) {
  const file = cachePath(url, 'head');
  if (!REFRESH) {
    try {
      return (await readFile(file, 'utf8')) === '200';
    } catch {
      // проверяем
    }
  }
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(15000),
    });
    await writeFile(file, String(response.status));
    return response.status === 200;
  } catch {
    await writeFile(file, '0');
    return false;
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function run() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function stripHtml(value = '') {
  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function clampText(text, max = 430) {
  const clean = stripHtml(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sentenceEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentenceEnd > max * 0.55) return cut.slice(0, sentenceEnd + 1);
  return `${cut.replace(/\s+\S*$/, '')}…`;
}

function yearFrom(value) {
  const matches = String(value ?? '').match(/(?:19|20)\d{2}/g);
  return matches ? Number(matches[matches.length - 1]) : null;
}

function uniqueMoods(...groups) {
  const result = [];
  for (const group of groups) {
    for (const mood of group) {
      if (!result.includes(mood)) result.push(mood);
    }
  }
  if (result.length === 0) result.push('deep');
  return result.slice(0, 3);
}

function toneFor(type, index) {
  const list = TONES[type];
  return list[index % list.length];
}

function plural(number, forms) {
  const n = Math.abs(number) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (n1 > 1 && n1 < 5) return forms[1];
  if (n1 === 1) return forms[0];
  return forms[2];
}

// ---------------------------------------------------------------------------
// Кино
// ---------------------------------------------------------------------------

const MOVIE_GENRE_RU = {
  action: 'Боевик',
  adventure: 'Приключения',
  animation: 'Анимация',
  biography: 'Биография',
  comedy: 'Комедия',
  crime: 'Криминал',
  documentary: 'Документальный',
  drama: 'Драма',
  family: 'Семейный',
  fantasy: 'Фэнтези',
  history: 'История',
  horror: 'Ужасы',
  music: 'Музыка',
  musical: 'Мюзикл',
  mystery: 'Детектив',
  romance: 'Романтика',
  'sci-fi': 'Фантастика',
  'film-noir': 'Нуар',
  sport: 'Спорт',
  thriller: 'Триллер',
  war: 'Военный',
  western: 'Вестерн',
  short: 'Короткометражка',
  'talk-show': 'Ток-шоу',
  'game-show': 'Игровое шоу',
  'reality-tv': 'Реалити-шоу',
  news: 'Новости',
};

function movieMoods(genres) {
  const map = {
    action: ['drive'],
    adventure: ['drive', 'deep'],
    animation: ['light', 'cozy'],
    biography: ['deep'],
    comedy: ['laugh', 'light'],
    crime: ['deep', 'drive'],
    documentary: ['deep'],
    drama: ['deep'],
    family: ['cozy', 'light'],
    fantasy: ['deep', 'cozy'],
    history: ['deep'],
    horror: ['drive', 'deep'],
    mystery: ['deep'],
    romance: ['cozy'],
    'sci-fi': ['deep'],
    sport: ['drive'],
    thriller: ['deep', 'drive'],
    war: ['deep'],
    western: ['drive'],
    music: ['light'],
    musical: ['cozy', 'light'],
  };
  return uniqueMoods(
    ...genres.map((genre) => map[String(genre).toLowerCase()] ?? []),
  );
}

async function translateBatch(lines) {
  const clean = lines.map((line) => line.replace(/\s+/g, ' ').trim());
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=' +
    encodeURIComponent(clean.join('\n'));
  try {
    const data = await fetchJson(url, { timeoutMs: 45000, attempts: 3 });
    const joined = (data[0] ?? []).map((part) => part[0]).join('');
    const translated = joined.split('\n').map((line) => line.trim());
    if (translated.length === clean.length) return translated;
  } catch {
    // ниже — по одному
  }
  const result = [];
  for (const line of clean) {
    try {
      const singleUrl =
        'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=' +
        encodeURIComponent(line);
      const data = await fetchJson(singleUrl, { timeoutMs: 30000, attempts: 3 });
      result.push((data[0] ?? []).map((part) => part[0]).join('').trim());
    } catch {
      result.push(line);
    }
    await sleep(60);
  }
  return result;
}

async function translateAll(texts) {
  const result = [];
  const batchSize = 12;
  for (let start = 0; start < texts.length; start += batchSize) {
    const batch = texts.slice(start, start + batchSize);
    const translated = await translateBatch(batch);
    result.push(...translated);
    console.log(`  перевод описаний: ${Math.min(start + batchSize, texts.length)}/${texts.length}`);
    await sleep(120);
  }
  return result;
}

function movieCreator(meta) {
  for (const field of [meta.director, meta.writer]) {
    if (Array.isArray(field)) {
      const value = field.find((entry) => typeof entry === 'string' && entry.trim());
      if (value) return String(value).trim();
    } else if (typeof field === 'string' && field.trim()) {
      return field.split(',')[0].trim();
    }
  }
  return '';
}

async function buildMovies() {
  const paths = [];
  for (let skip = 0; skip <= 2000; skip += 50) {
    paths.push(`catalog/movie/top${skip === 0 ? '' : `/skip=${skip}`}.json`);
    paths.push(`catalog/movie/imdbRating${skip === 0 ? '' : `/skip=${skip}`}.json`);
  }
  for (let year = 2026; year >= 1940; year -= 1) {
    paths.push(`catalog/movie/year/genre=${year}.json`);
  }

  const pool = new Map();
  for (const pathName of paths) {
    try {
      const data = await fetchJson(`https://v3-cinemeta.strem.io/${pathName}`, { timeoutMs: 30000 });
      for (const meta of data.metas ?? []) {
        if (!pool.has(meta.id)) pool.set(meta.id, meta);
      }
    } catch (error) {
      console.log(`  пропущен список ${pathName}: ${error.message}`);
    }
  }
  console.log(`кино: в пуле ${pool.size}`);

  const candidates = [];
  for (const meta of pool.values()) {
    if (!String(meta.id ?? '').startsWith('tt')) continue;
    if (!meta.poster || !meta.name || !meta.description) continue;
    const genres = (Array.isArray(meta.genres) ? meta.genres : []).map(String);
    if (genres.length === 0) continue;
    const rating = Number(meta.imdbRating) || 0;
    const year = yearFrom(meta.releaseInfo ?? meta.year);
    const runtimeMatch = String(meta.runtime ?? '').match(/\d+/);
    const runtimeMin = runtimeMatch ? Number(runtimeMatch[0]) : 0;
    if (year === null || year < 1970 || year > 2026) continue;
    if (runtimeMin < 55 || runtimeMin > 300) continue;
    if (rating < 6.2) continue;
    if (String(meta.description).trim().length < 50) continue;
    candidates.push({
      meta,
      rating,
      year,
      runtimeMin,
      genres,
      popularity: Number(meta.popularity) || 0,
    });
  }
  console.log(`кино: прошли фильтр ${candidates.length}`);

  // Сначала берём популярные из top-списков, затем добираем по рейтингу.
  const chosen = [];
  const chosenIds = new Set();
  const take = (list) => {
    for (const item of list) {
      if (chosen.length >= TARGET.movie) return;
      if (chosenIds.has(item.meta.id)) continue;
      chosenIds.add(item.meta.id);
      chosen.push(item);
    }
  };
  const topOrder = [...pool.keys()];
  take(
    topOrder
      .map((id) => candidates.find((item) => item.meta.id === id))
      .filter(Boolean),
  );
  take([...candidates].sort((a, b) => b.rating - a.rating || b.year - a.year));
  console.log(`кино: выбрано ${chosen.length} (средний рейтинг ${(chosen.reduce((sum, item) => sum + item.rating, 0) / Math.max(1, chosen.length)).toFixed(1)})`);

  return chosen.map((item, index) => {
    const { meta } = item;
    const ruGenres = [...new Set(item.genres.map((genre) => MOVIE_GENRE_RU[genre.toLowerCase()] ?? genre))];
    const durationMin = Math.round(item.runtimeMin);
    const description = clampText(
      previousDescriptionById.get(`cine-${meta.id}`) || stripHtml(meta.description),
      430,
    );
    return {
      id: `cine-${meta.id}`,
      title: meta.name.trim(),
      creator: movieCreator(meta),
      type: 'movie',
      genre: ruGenres.slice(0, 2).join(', '),
      year: item.year,
      durationMin,
      moods: movieMoods(item.genres),
      description,
      coverUrl: meta.poster.replace('/poster/small/', '/poster/medium/'),
      tone: toneFor('movie', index),
      symbol: '🎬',
      source: 'cinemeta',
    };
  });
}

// ---------------------------------------------------------------------------
// Игры
// ---------------------------------------------------------------------------

function gameMoods(genreNames) {
  const moods = [];
  for (const raw of genreNames) {
    const genre = raw.toLowerCase();
    const matched = [];
    if (/экшен|action|шут|shoot/.test(genre)) matched.push('drive');
    if (/приключ|adventure/.test(genre)) matched.push('deep');
    if (/ролев|rpg/.test(genre)) matched.push('deep');
    if (/стратег|strategy/.test(genre)) matched.push('deep');
    if (/симулятор|simulation/.test(genre)) matched.push('cozy');
    if (/казуальн|casual|инди|indie/.test(genre)) matched.push('light');
    if (/головолом|puzzle/.test(genre)) matched.push('cozy', 'light');
    if (/ужас|horror/.test(genre)) matched.push('deep', 'drive');
    if (/гонк|racing|спорт|sport|многопольз|multiplayer/.test(genre)) matched.push('drive');
    moods.push(...matched);
  }
  return uniqueMoods(moods, ['light']);
}

function gameDuration(genreNames) {
  const text = genreNames.join(' ').toLowerCase();
  if (/ролев|rpg|многопольз|multiplayer/.test(text)) return 120;
  if (/стратег|strategy/.test(text)) return 100;
  if (/симулятор|simulation/.test(text)) return 90;
  if (/казуальн|casual|головолом|puzzle/.test(text)) return 45;
  if (/гонк|racing|спорт|sport/.test(text)) return 60;
  return 90;
}

async function buildGamesOld() {
  const ids = [];
  for (const start of [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]) {
    try {
      const raw = await fetchText(
        `https://store.steampowered.com/search/results/?filter=topsellers&cc=ru&l=russian&start=${start}&count=100&infinite=1`,
        { timeoutMs: 30000 },
      );
      const data = JSON.parse(raw);
      const found = [...String(data.results_html ?? '').matchAll(/data-ds-appid="(\d+)"/g)].map(
        (match) => match[1],
      );
      for (const id of found) if (!ids.includes(id)) ids.push(id);
    } catch (error) {
      console.log(`  Steam топ не загружен (start=${start}): ${error.message}`);
    }
  }
  console.log(`игры: id из топа ${ids.length}`);

  const candidates = [];
  const details = await mapLimit(ids, 5, async (id) => {
    await sleep(80);
    try {
      const data = await fetchJson(
        `https://store.steampowered.com/api/appdetails?appids=${id}&cc=ru&l=russian`,
        { timeoutMs: 30000, attempts: 4 },
      );
      const entry = data?.[id];
      if (!entry?.success) return null;
      const game = entry.data;
      if (!game || game.type !== 'game' || !game.name || !game.short_description) return null;
      if (game.release_date?.coming_soon) return null;
      const year = yearFrom(game.release_date?.date);
      if (!year || year > 2026) return null;
      const genres = (game.genres ?? []).map((genre) => String(genre.description)).filter(Boolean);
      if (genres.length === 0) return null;
      const description = stripHtml(game.short_description);
      if (description.length < 25) return null;
      const creator = (game.developers ?? [])[0] ?? (game.publishers ?? [])[0] ?? '';
      const coverUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/library_600x900.jpg`;
      return {
        id: `steam-${id}`,
        title: game.name.trim(),
        creator: String(creator).trim(),
        type: 'game',
        genre: [...new Set(genres)].slice(0, 2).join(', '),
        year,
        durationMin: gameDuration(genres),
        moods: gameMoods(genres),
        description: clampText(description, 430),
        coverUrl,
        symbol: '🎮',
        source: 'steam',
      };
    } catch {
      return null;
    }
  });
  for (const item of details) if (item) candidates.push(item);
  console.log(`игры: с подробностями ${candidates.length}`);

  const withCovers = await mapLimit(candidates, 6, async (item) => ({
    item,
    ok: await urlWorks(item.coverUrl),
  }));
  const chosen = withCovers.filter((entry) => entry.ok).map((entry) => entry.item).slice(0, TARGET.game);
  console.log(`игры: с портретной обложкой ${withCovers.filter((entry) => entry.ok).length}, выбрано ${chosen.length}`);
  return chosen
    .filter((item) => !EXCLUDED_GAME_RE.test(item.title))
    .map((item, index) => ({ ...item, tone: toneFor('game', index) }));
}

const GAME_TAG_RU = {
  action: 'Экшен',
  adventure: 'Приключения',
  rpg: 'Ролевая',
  strategy: 'Стратегия',
  simulation: 'Симулятор',
  indie: 'Инди',
  casual: 'Казуальная',
  puzzle: 'Головоломка',
  horror: 'Хоррор',
  multiplayer: 'Мультиплеер',
  'co-op': 'Кооператив',
  shooter: 'Шутер',
  fps: 'Шутер',
  racing: 'Гонки',
  sports: 'Спорт',
  sport: 'Спорт',
  platformer: 'Платформер',
  'open world': 'Открытый мир',
  'story rich': 'Сюжетная',
  atmospheric: 'Атмосферная',
  'sci-fi': 'Фантастика',
  fantasy: 'Фэнтези',
  comedy: 'Комедия',
  funny: 'Юмор',
  'dark humor': 'Чёрный юмор',
  roguelike: 'Рогалик',
  roguelite: 'Рогалик',
  'visual novel': 'Визуальная новелла',
  mmo: 'MMO',
  'first-person': 'От первого лица',
  'third person': 'От третьего лица',
  singleplayer: 'Одиночная',
};

async function buildGames() {
  // Старые игры уже с русскими описаниями и проверенными портретными обложками.
  const kept = previousCatalogItems
    .filter((item) => item.type === 'game' && !EXCLUDED_GAME_RE.test(item.title))
    .map((item) => ({ ...item }));
  const existingIds = new Set(kept.map((item) => item.id));

  let summaries = [];
  try {
    const raw = await fetchJson('https://steamspy.com/api.php?request=all&page=0', {
      timeoutMs: 30000,
      attempts: 3,
    });
    summaries = Object.values(raw ?? {})
      .filter(
        (entry) =>
          entry &&
          entry.appid &&
          entry.name &&
          !EXCLUDED_GAME_RE.test(entry.name) &&
          Number(entry.positive) >= 200 &&
          Number(entry.positive) / (Number(entry.positive) + Number(entry.negative) + 1) >= 0.72 &&
          !existingIds.has(`steam-${entry.appid}`),
      )
      .sort((a, b) => Number(b.positive) - Number(a.positive))
      .slice(0, 950);
  } catch (error) {
    console.log(`игры: SteamSpy недоступен: ${error.message}`);
  }
  console.log(`игры: SteamSpy кандидатов ${summaries.length}, старых ${kept.length}`);

  const fresh = await mapLimit(summaries, 6, async (summary) => {
    await sleep(70);
    try {
      const data = await fetchJson(
        `https://steamspy.com/api.php?request=appdetails&appid=${summary.appid}`,
        { timeoutMs: 20000, attempts: 2 },
      );
      if (!data?.name || EXCLUDED_GAME_RE.test(data.name)) return null;
      const tagNames = Object.entries(data.tags ?? {})
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .map(([tag]) => tag);
      const genreNames = tagNames.slice(0, 14);
      const ruGenres = [
        ...new Set(
          tagNames
            .map((tag) => GAME_TAG_RU[tag.toLowerCase()])
            .filter((genre) => typeof genre === 'string' && genre.length > 0),
        ),
      ];
      const genre = ruGenres.slice(0, 2).join(', ') || 'Игра';
      const creator = String(data.developer ?? data.publisher ?? summary.developer ?? '').trim();
      const description = `Игра «${data.name}»${creator ? ` от ${creator}` : ''}. Жанры: ${ruGenres.slice(0, 3).join(', ') || 'разные'}. ${Number(data.positive) || Number(summary.positive) || 0} положительных отзывов в Steam.`;
      return {
        id: `steam-${summary.appid}`,
        title: String(data.name).trim(),
        creator,
        type: 'game',
        genre,
        year: null,
        durationMin: gameDuration(genreNames),
        moods: gameMoods(genreNames),
        description: clampText(description, 430),
        coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${summary.appid}/library_600x900.jpg`,
        tone: 'violet',
        symbol: '🎮',
        source: 'steam',
      };
    } catch {
      return null;
    }
  });
  const newCandidates = fresh.filter(Boolean);
  const checked = await mapLimit(newCandidates, 10, async (item) => ({
    item,
    ok: await urlWorks(item.coverUrl),
  }));
  const freshGames = checked.filter((entry) => entry.ok).map((entry) => entry.item);
  console.log(`игры: SteamSpy подробностей ${newCandidates.length}, с обложкой ${freshGames.length}`);

  const chosen = [...kept, ...freshGames].slice(0, TARGET.game);
  console.log(`игры: выбрано ${chosen.length}`);
  return chosen.map((item, index) => ({ ...item, tone: toneFor('game', index) }));
}

// ---------------------------------------------------------------------------
// Музыка
// ---------------------------------------------------------------------------

const MUSIC_GENRE_RU = {
  pop: 'Поп',
  rock: 'Рок',
  'hip-hop/rap': 'Хип-хоп',
  'hip-hop': 'Хип-хоп',
  'r&b/soul': 'R&B/Соул',
  'r&b': 'R&B',
  'alternative': 'Альтернатива',
  'electronic': 'Электроника',
  'dance': 'Танцевальная',
  'latin': 'Латиноамериканская',
  'country': 'Кантри',
  'jazz': 'Джаз',
  'classical': 'Классика',
  'singer/songwriter': 'Авторская песня',
  'soundtrack': 'Саундтрек',
  'metal': 'Метал',
  'indie pop': 'Инди-поп',
  'indie rock': 'Инди-рок',
  'pop in russian': 'Русский поп',
  'hip-hop in russian': 'Русский хип-хоп',
  'alternative in russian': 'Русская альтернатива',
  'rock in russian': 'Русский рок',
  'holiday': 'Праздничная',
  'children’s music': 'Детская музыка',
  "children's music": 'Детская музыка',
  'new age': 'Нью-эйдж',
  'worldwide': 'Мировая музыка',
  'christmas': 'Рождественская',
  'christmas: classic': 'Рождественская классика',
  'christmas: pop': 'Рождественский поп',
  'christian': 'Христианская музыка',
  'meditation': 'Медитация',
  'k-pop': 'K-Pop',
  'hard rock': 'Хард-рок',
  'prog-rock/art-rock': 'Прог-рок / арт-рок',
  'turkish hip-hop/rap': 'Турецкий хип-хоп',
  'russian chanson': 'Русский шансон',
  'anime': 'Аниме',
};

function musicGenreRu(genre) {
  if (!genre) return 'Музыка';
  const trimmed = String(genre).trim();
  if (/[А-Яа-яЁё]/.test(trimmed)) return trimmed;
  return MUSIC_GENRE_RU[trimmed.toLowerCase()] ?? trimmed;
}

function musicMoods(genre) {
  const g = String(genre).toLowerCase();
  const moods = [];
  if (/хип-хоп|hip-hop|рэп|rap|рок|rock|метал|metal|панк|punk|электрон|electronic|танц|dance|хаус|house|техно|techno|драм|drum|бейс|bass/.test(g)) {
    moods.push('drive');
  }
  if (/джаз|jazz|классик|classical|фолк|folk|акустик|acoustic|соул|soul|r&b|блюз|blues|регги|reggae|кантри|country|эмбиент|ambient/.test(g)) {
    moods.push('cozy', 'deep');
  }
  if (/поп|pop|альтернатив|alternative|инди|indie|диско|disco|фанк|funk|саундтрек|soundtrack|авторск|singer|songwriter|латин|latin/.test(g)) {
    moods.push('light');
  }
  return uniqueMoods(moods, ['light']);
}

function albumDescription(artist, year, genre, trackCount) {
  const parts = [`Альбом ${artist}`];
  if (year) parts.push(`вышедший в ${year} году`);
  let text = parts.join(', ') + '.';
  text += ` Жанр: ${genre.toLowerCase()}.`;
  if (trackCount) {
    text += ` ${trackCount} ${plural(trackCount, ['трек', 'трека', 'треков'])}.`;
  }
  return text;
}

async function buildMusicAlbums() {
  const markets = ['us', 'gb', 'de', 'fr'];
  const charts = {};
  for (const market of markets) {
    try {
      const data = await fetchJson(
        `https://rss.applemarketingtools.com/api/v2/${market}/music/most-played/100/albums.json`,
        { timeoutMs: 30000 },
      );
      charts[market] = data.feed?.results ?? [];
    } catch (error) {
      charts[market] = [];
      console.log(`  Apple Music ${market}: ${error.message}`);
    }
  }

  const picked = [];
  const seen = new Set();
  for (let rank = 0; rank < 100 && picked.length < TARGET.album; rank += 1) {
    for (const market of markets) {
      const entry = charts[market]?.[rank];
      if (!entry || seen.has(String(entry.id))) continue;
      if (/ - Single$/i.test(entry.name ?? '') || / - EP$/i.test(entry.name ?? '')) continue;
      seen.add(String(entry.id));
      picked.push(entry);
      if (picked.length >= TARGET.album) break;
    }
  }
  console.log(`музыка: выбрано из чартов ${picked.length}`);

  const lookup = new Map();
  for (let start = 0; start < picked.length; start += 50) {
    const ids = picked.slice(start, start + 50).map((entry) => entry.id).join(',');
    try {
      const data = await fetchJson(
        `https://itunes.apple.com/lookup?id=${ids}&entity=album&limit=200&country=us`,
        { timeoutMs: 30000 },
      );
      for (const result of data.results ?? []) {
        if (result.wrapperType === 'collection') lookup.set(String(result.collectionId), result);
      }
      console.log(`  iTunes lookup: ${lookup.size}`);
    } catch (error) {
      console.log(`  iTunes lookup ошибка: ${error.message}`);
    }
    await sleep(500);
  }

  return picked.map((entry, index) => {
    const detail = lookup.get(String(entry.id));
    const artist = String(detail?.artistName ?? entry.artistName ?? '').trim() || 'Неизвестный исполнитель';
    const title = String(detail?.collectionName ?? entry.name ?? '').trim();
    const chartGenre = (entry.genres ?? [])
      .map((genre) => typeof genre === 'string' ? genre : genre?.name)
      .filter((genre) => genre && !/^(music|музыка)$/i.test(genre));
    const rawGenre = chartGenre[0] ?? detail?.primaryGenreName ?? 'Музыка';
    const genre = musicGenreRu(rawGenre);
    const releaseDate = entry.releaseDate ?? detail?.releaseDate;
    const year = yearFrom(releaseDate);
    const trackCount = Number(detail?.trackCount) || 0;
    const durationMin = Math.min(140, Math.max(20, Math.round((trackCount || 12) * 3.45)));
    const artwork = String(entry.artworkUrl100 ?? detail?.artworkUrl100 ?? '');
    return {
      id: `music-${entry.id}`,
      title,
      creator: artist,
      type: 'music',
      genre,
      year,
      durationMin,
      moods: musicMoods(genre),
      description: clampText(albumDescription(artist, year, genre, trackCount), 430),
      coverUrl: artwork.replace(/100x100bb\.jpg$/, '600x600bb.jpg'),
      tone: toneFor('music', index),
      symbol: '💿',
      source: 'itunes',
    };
  }).filter((item) => !isRussianMusic(item));
}

// ---------------------------------------------------------------------------
// Музыкальные треки (Deezer)
// ---------------------------------------------------------------------------

const DEEZER_GENRES = [
  { id: 132, name: 'Поп' },
  { id: 116, name: 'Хип-хоп' },
  { id: 152, name: 'Рок' },
  { id: 113, name: 'Танцевальная' },
  { id: 165, name: 'R&B/Соул' },
  { id: 85, name: 'Альтернатива' },
  { id: 106, name: 'Электроника' },
  { id: 129, name: 'Джаз' },
  { id: 84, name: 'Кантри' },
  { id: 464, name: 'Метал' },
  { id: 169, name: 'Соул и фанк' },
  { id: 98, name: 'Классика' },
  { id: 466, name: 'Фолк' },
  { id: 153, name: 'Блюз' },
  { id: 144, name: 'Регги' },
  { id: 197, name: 'Латиноамериканская' },
  { id: 122, name: 'Реггетон' },
  { id: 186, name: 'Христианская музыка' },
  { id: 95, name: 'Детская музыка' },
  { id: 173, name: 'Саундтрек' },
  { id: 67, name: 'Сальса' },
  { id: 65, name: 'Традиционная мексиканская' },
  { id: 2, name: 'Африканская' },
  { id: 16, name: 'Азиатская' },
  { id: 75, name: 'Бразильская' },
  { id: 81, name: 'Индийская' },
  { id: 71, name: 'Кумбия' },
];

function trackText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('ru')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

async function buildMusicTracks() {
  const tracks = [];
  const seen = new Set();
  const addTrack = (track, genreName) => {
    if (!track?.id || !track.title || !track.artist?.name || !track.album?.title) return;
    const coverUrl = String(track.album.cover_xl ?? track.album.cover_big ?? '').trim();
    if (!coverUrl) return;
    const creator = String(track.artist.name).trim();
    const title = String(track.title).trim();
    const key = `${trackText(creator)}|${trackText(title)}`;
    if (seen.has(key)) return;
    const durationSec = Number(track.duration) || 0;
    const durationMin = Math.max(1, Math.round((durationSec || 180) / 60));
    const candidate = {
      id: `track-deezer-${track.id}`,
      title,
      creator,
      type: 'music',
      musicKind: 'track',
      genre: genreName,
      year: null,
      durationMin,
      moods: musicMoods(genreName),
      description: clampText(`Трек «${title}» — ${creator}. Альбом «${track.album.title}».`, 430),
      coverUrl,
      tone: toneFor('music', tracks.length),
      symbol: '🎵',
      source: 'deezer',
    };
    if (isRussianMusic(candidate)) return;
    seen.add(key);
    tracks.push(candidate);
  };

  for (const genre of DEEZER_GENRES) {
    if (tracks.length >= TARGET.track) break;
    try {
      const chart = await fetchJson(
        `https://api.deezer.com/chart/${genre.id}/tracks?limit=100`,
        { timeoutMs: 30000, attempts: 3 },
      );
      for (const track of chart?.data ?? []) addTrack(track, genre.name);
    } catch (error) {
      console.log(`  Deezer-чарт ${genre.name}: ${error.message}`);
    }
    if (tracks.length >= TARGET.track) break;

    let artists = [];
    try {
      const data = await fetchJson(
        `https://api.deezer.com/genre/${genre.id}/artists?limit=50`,
        { timeoutMs: 30000, attempts: 3 },
      );
      artists = (data?.data ?? []).slice(0, 50);
    } catch (error) {
      console.log(`  Deezer-артисты ${genre.name}: ${error.message}`);
    }
    const topLists = await mapLimit(artists, 4, async (artist) => {
      await sleep(120);
      try {
        const data = await fetchJson(
          `https://api.deezer.com/artist/${artist.id}/top?limit=20`,
          { timeoutMs: 30000, attempts: 2 },
        );
        return data?.data ?? [];
      } catch {
        return [];
      }
    });
    for (const list of topLists) {
      for (const track of list) addTrack(track, genre.name);
      if (tracks.length >= TARGET.track) break;
    }
    console.log(`музыка: треков ${tracks.length}/${TARGET.track} (${genre.name})`);
  }
  return tracks.slice(0, TARGET.track);
}

async function buildMusic() {
  console.log('музыка: альбомы…');
  const savedAlbums = previousCatalogItems
    .filter((item) => item.type === 'music' && item.musicKind !== 'track' && !isRussianMusic(item))
    .slice(0, TARGET.album);
  const albums = savedAlbums.length > 0 ? savedAlbums : await buildMusicAlbums();
  console.log(`музыка: альбомов без русской музыки ${albums.length}`);
  console.log('музыка: треки…');
  const tracks = await buildMusicTracks();
  console.log(`музыка: треков ${tracks.length}`);
  return [...albums, ...tracks];
}

// ---------------------------------------------------------------------------
// Сборка
// ---------------------------------------------------------------------------

console.log('Собираем «Вечер»: кино…');
const movies = await buildMovies();
console.log('Собираем «Вечер»: игры…');
const games = await buildGames();
console.log('Собираем «Вечер»: музыка…');
const music = await buildMusic();

const interleaved = [];
const maxLength = Math.max(movies.length, games.length, music.length);
for (let index = 0; index < maxLength; index += 1) {
  for (const list of [movies, games, music]) {
    if (list[index]) interleaved.push(list[index]);
  }
}

const catalog = {
  version: 1,
  generatedAt: new Date().toISOString(),
  sources: ['Cinemeta (IMDb/TMDB), Steam Store, Apple Music Charts / iTunes Search, Deezer'],
  items: interleaved,
};

const outputPath = path.join(root, 'public', 'catalog.json');
await writeFile(outputPath, JSON.stringify(catalog));
const sizeKb = Math.round(Buffer.byteLength(JSON.stringify(catalog)) / 1024);
console.log(`\nГотово: ${interleaved.length} позиций (${movies.length} кино, ${games.length} игр, ${music.length} музыки), ~${sizeKb} КБ → public/catalog.json`);
console.log('Примеры:');
for (const type of ['movie', 'game', 'music']) {
  const samples = interleaved.filter((item) => item.type === type).slice(0, 3);
  console.log(`  ${type}: ${samples.map((item) => `${item.title} — ${item.creator} (${item.year})`).join(' | ')}`);
}
