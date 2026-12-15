import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  ClipboardCheck,
  Copy,
  FileDown,
  FileJson,
  Film,
  History,
  Images,
  LibraryBig,
  Music2,
  RefreshCw,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import {
  parseBackup,
  serializeBackup,
} from '../lib/backup';
import type { BackupFile, ImportMode } from '../lib/backup';
import { loadCatalog } from '../lib/catalog';
import { plural } from '../lib/format';
import { parseLetterboxdExport, parseSpotifyExport } from '../lib/importers';
import type { LetterboxdImportResult, SpotifyImportResult } from '../lib/importers';
import type { HistoryEntry, Item } from '../types';
import { AccountPanel } from '../components/AccountPanel';
import type { AuthActionResult, SyncState } from '../components/AccountPanel';
import { PageHeader } from '../components/PageHeader';

interface SettingsViewProps {
  items: Item[];
  history: HistoryEntry[];
  onImport: (backup: BackupFile, mode: ImportMode) => void;
  onImportLibrary: (items: Item[]) => void;
  missingCovers: number;
  enrichProgress: { done: number; total: number; found: number } | null;
  onEnrichCovers: () => void;
  authReady: boolean;
  accountEmail: string | null;
  syncState: SyncState;
  onSignIn: (email: string, password: string) => Promise<AuthActionResult>;
  onSignUp: (email: string, password: string, displayName: string) => Promise<AuthActionResult>;
  onSignOut: () => Promise<void>;
  sharing: boolean;
  onShareImported: () => Promise<void>;
  suggestedName: string;
  onResetAll: () => void;
  onNotify: (message: string) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // попробуем запасной способ ниже
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function SettingsView({
  items,
  history,
  onImport,
  onImportLibrary,
  missingCovers,
  enrichProgress,
  onEnrichCovers,
  authReady,
  accountEmail,
  syncState,
  onSignIn,
  onSignUp,
  onSignOut,
  sharing,
  onShareImported,
  suggestedName,
  onResetAll,
  onNotify,
}: SettingsViewProps) {
  const [importText, setImportText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [busyAction, setBusyAction] = useState<'check' | 'reset' | null>(null);
  const [letterboxdPreview, setLetterboxdPreview] = useState<LetterboxdImportResult | null>(null);
  const [letterboxdError, setLetterboxdError] = useState<string | null>(null);
  const [spotifyPreview, setSpotifyPreview] = useState<SpotifyImportResult | null>(null);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const letterboxdInputRef = useRef<HTMLInputElement>(null);
  const spotifyInputRef = useRef<HTMLInputElement>(null);

  const sizeKb = useMemo(
    () => Math.max(1, Math.ceil(new TextEncoder().encode(serializeBackup(items, history)).length / 1024)),
    [items, history],
  );

  function handleDownload() {
    const raw = serializeBackup(items, history);
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vecher-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    onNotify('Файл выгрузки сохранён в «Загрузки»');
  }

  async function handleCopy() {
    setError(null);
    const ok = await copyText(serializeBackup(items, history));
    if (ok) {
      onNotify('Выгрузка скопирована в буфер обмена');
    } else {
      setError('Не удалось скопировать автоматически. Нажми «Скачать файл» — так сработает.');
    }
  }

  function prepareImport(rawText: string = importText) {
    setError(null);
    try {
      setPending(parseBackup(rawText));
    } catch (parseError) {
      setPending(null);
      setError(parseError instanceof Error ? parseError.message : 'Не удалось прочитать выгрузку.');
    }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('Файл слишком большой для выгрузки «Вечера». Проверь, что выбрал нужный файл.');
      return;
    }
    try {
      const text = await file.text();
      setImportText(text);
      prepareImport(text);
    } catch {
      setError('Не получилось прочитать файл. Попробуй выбрать его ещё раз.');
    }
  }

  function applyImport(mode: ImportMode) {
    if (!pending) return;
    onImport(pending, mode);
    setPending(null);
    setImportText('');
    setError(null);
  }

  function clearAll() {
    onResetAll();
    setResetConfirm(false);
    setPending(null);
    setImportText('');
    setError(null);
  }

  async function checkForUpdates() {
    if (!('serviceWorker' in navigator)) {
      onNotify('Этот браузер не поддерживает автообновление приложения');
      return;
    }
    setBusyAction('check');
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (registrations.length === 0) {
        setBusyAction(null);
        onNotify('Сервис обновления ещё не запущен — перезагрузи страницу');
        return;
      }
      await Promise.all(registrations.map((registration) => registration.update()));
      window.setTimeout(() => {
        setBusyAction(null);
        onNotify('Проверка завершена. Если есть новая версия, приложение перезагрузится само');
      }, 1400);
    } catch {
      setBusyAction(null);
      onNotify('Не удалось проверить обновления. Проверь соединение с интернетом');
    }
  }

  async function clearCacheAndReload() {
    setBusyAction('reset');
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // даже если что-то не удалилось, перезагрузка всё равно попробует обновиться
    }
    window.location.reload();
  }

  async function handleLetterboxdFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setLetterboxdError(null);
    setLetterboxdPreview(null);
    if (file.size > 50 * 1024 * 1024) {
      setLetterboxdError('Файл слишком большой. Нужен экспорт Letterboxd или CSV-файл.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let catalog;
      try {
        catalog = await loadCatalog();
      } catch {
        catalog = undefined;
      }
      setLetterboxdPreview(parseLetterboxdExport(file.name, bytes, { catalog }));
    } catch (importError) {
      setLetterboxdError(
        importError instanceof Error ? importError.message : 'Не удалось прочитать экспорт Letterboxd.',
      );
    }
  }

  function applyLetterboxdImport() {
    if (!letterboxdPreview) return;
    onImportLibrary(letterboxdPreview.items);
    setLetterboxdPreview(null);
  }

  async function handleSpotifyFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setSpotifyError(null);
    setSpotifyPreview(null);
    if (file.size > 100 * 1024 * 1024) {
      setSpotifyError('Файл слишком большой. Нужен ZIP из Spotify или YourLibrary.json.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setSpotifyPreview(parseSpotifyExport(file.name, bytes));
    } catch (importError) {
      setSpotifyError(
        importError instanceof Error ? importError.message : 'Не удалось прочитать экспорт Spotify.',
      );
    }
  }

  function applySpotifyImport() {
    if (!spotifyPreview) return;
    onImportLibrary(spotifyPreview.items);
    setSpotifyPreview(null);
  }

  const itemWord = plural(items.length, ['карточка', 'карточки', 'карточек']);
  const historyWord = plural(history.length, ['вечер', 'вечера', 'вечеров']);
  const buildLabel = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(__BUILD_TIME__));

  return (
    <>
      <PageHeader
        title="Настройки"
        subtitle="Резервная копия, перенос полки между браузерами и устройствами — без облака и аккаунтов."
      />

        <div className="settings-grid">
          <AccountPanel
            authReady={authReady}
            accountEmail={accountEmail}
            syncState={syncState}
            onSignIn={onSignIn}
            onSignUp={onSignUp}
            onSignOut={onSignOut}
            sharing={sharing}
            onShareImported={onShareImported}
            initialName={suggestedName}
          />
        <section className="panel settings-panel">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Резервная копия</span>
              <h2>Выгрузить данные</h2>
            </div>
            <span className="panel__badge">JSON</span>
          </header>
          <p className="settings-lead">
            Один файл со всей полкой и историей вечеров: названия, статусы, оценки, заметки,
            избранное и обложки из каталога. Его можно перенести в другой браузер или на другое
            устройство.
          </p>
          <div className="settings-summary">
            <div className="settings-summary__item">
              <LibraryBig size={18} strokeWidth={1.8} />
              <div>
                <strong>
                  {items.length} {itemWord}
                </strong>
                <span>на полке</span>
              </div>
            </div>
            <div className="settings-summary__item">
              <History size={18} strokeWidth={1.8} />
              <div>
                <strong>
                  {history.length} {historyWord}
                </strong>
                <span>в истории</span>
              </div>
            </div>
            <div className="settings-summary__item">
              <FileJson size={18} strokeWidth={1.8} />
              <div>
                <strong>~{sizeKb} КБ</strong>
                <span>размер выгрузки</span>
              </div>
            </div>
          </div>
          <div className="settings-actions">
            <button type="button" className="btn btn--primary" onClick={handleDownload}>
              <FileDown size={17} />
              Скачать файл
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleCopy}>
              <Copy size={16} />
              Скопировать JSON
            </button>
          </div>
          <p className="settings-note">
            Внутри только твои карточки и история. Никакие данные не отправляются в интернет —
            перенос происходит через файл или буфер обмена.
          </p>
        </section>

        <section className="panel settings-panel">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Перенос</span>
              <h2>Загрузить данные</h2>
            </div>
            <span className="panel__badge">Из файла или буфера</span>
          </header>
          <p className="settings-lead">
            На новом устройстве открой «Вечер», зайди в настройки и выбери файл выгрузки — или
            вставь текст, который скопировал на старом устройстве.
          </p>

          <div className="settings-actions settings-actions--tight">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={17} />
              Выбрать файл .json
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="visually-hidden"
              onChange={handleFile}
              tabIndex={-1}
            />
          </div>

          <label className="form-label settings-textarea-label" htmlFor="import-text">
            Или вставь текст выгрузки
          </label>
          <textarea
            id="import-text"
            className="input settings-textarea"
            rows={4}
            value={importText}
            onChange={(event) => {
              setImportText(event.target.value);
              setPending(null);
              setError(null);
            }}
            placeholder="Вставь сюда JSON, скопированный на другом устройстве…"
            spellCheck={false}
          />

          {error && (
            <p className="form-error settings-error" role="alert">
              <TriangleAlert size={14} />
              {error}
            </p>
          )}

          {pending ? (
            <div className="import-confirm">
              <p>
                <strong>Выгрузка прочитана.</strong> Внутри {pending.items.length}{' '}
                {plural(pending.items.length, ['карточка', 'карточки', 'карточек'])} и{' '}
                {pending.history.length}{' '}
                {plural(pending.history.length, ['вечер', 'вечера', 'вечеров'])}.
              </p>
              <p>
                Сейчас на этом устройстве: {items.length} {itemWord} и {history.length}{' '}
                {historyWord}. Выбери, что сделать.
              </p>
              <div className="import-confirm__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => applyImport('replace')}
                >
                  <RotateCcw size={15} />
                  Заменить текущие
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => applyImport('merge')}
                >
                  <LibraryBig size={15} />
                  Объединить
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setPending(null)}
                >
                  Отмена
                </button>
              </div>
              <p className="settings-note">
                «Заменить» полностью восстановит выгрузку. «Объединить» добавит новые карточки и
                обновит совпадающие по id.
              </p>
            </div>
          ) : (
            <div className="settings-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => prepareImport()}
                disabled={!importText.trim()}
              >
                <ClipboardCheck size={17} />
                Проверить выгрузку
              </button>
            </div>
          )}
        </section>

        <section className="panel settings-panel">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Letterboxd</span>
              <h2>Импорт фильмов</h2>
            </div>
            <span className="panel__badge">ZIP или CSV</span>
          </header>
          <p className="settings-lead">
            В Letterboxd открой Settings → Import &amp; Export → Export Your Data и загрузи
            полученный ZIP. Импортируем просмотренные фильмы, список «Посмотреть» и оценки.
            Совпадения с нашим каталогом сразу получат постер и описание.
          </p>
          <div className="settings-actions settings-actions--tight">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => letterboxdInputRef.current?.click()}
            >
              <Film size={16} />
              Загрузить экспорт Letterboxd
            </button>
            <input
              ref={letterboxdInputRef}
              type="file"
              accept=".zip,.csv,application/zip,text/csv"
              className="visually-hidden"
              onChange={handleLetterboxdFile}
              tabIndex={-1}
            />
          </div>
          {letterboxdError && (
            <p className="form-error settings-error" role="alert">
              <TriangleAlert size={14} />
              {letterboxdError}
            </p>
          )}
          {letterboxdPreview && (
            <div className="import-confirm">
              <p>
                <strong>Найдено фильмов: {letterboxdPreview.items.length}.</strong> Просмотрено —{' '}
                {letterboxdPreview.watched}, в планах — {letterboxdPreview.watchlist}, с оценками —{' '}
                {letterboxdPreview.rated}.
                {letterboxdPreview.skipped > 0 ? ` Пропущено строк: ${letterboxdPreview.skipped}.` : ''}
              </p>
              <div className="import-confirm__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={applyLetterboxdImport}
                >
                  <LibraryBig size={15} />
                  Добавить в полку
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setLetterboxdPreview(null)}
                >
                  Отмена
                </button>
              </div>
              <p className="settings-note">
                Повторный импорт обновит статусы и оценки уже импортированных фильмов. Без
                совпадения в каталоге обложка будет сгенерирована.
              </p>
            </div>
          )}
        </section>

        <section className="panel settings-panel">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Spotify</span>
              <h2>Импорт музыки</h2>
            </div>
            <span className="panel__badge">ZIP или JSON</span>
          </header>
          <p className="settings-lead">
            Запроси выгрузку данных в настройках аккаунта Spotify (Download your data — нужна
            именно account data, а не расширенная история прослушиваний). Загрузи ZIP или
            лежащий внутри <code>YourLibrary.json</code>. Сохранённые треки сгруппируются по
            альбомам и добавятся в музыкальный раздел полки.
          </p>
          <div className="settings-actions settings-actions--tight">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => spotifyInputRef.current?.click()}
            >
              <Music2 size={16} />
              Загрузить экспорт Spotify
            </button>
            <input
              ref={spotifyInputRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              className="visually-hidden"
              onChange={handleSpotifyFile}
              tabIndex={-1}
            />
          </div>
          {spotifyError && (
            <p className="form-error settings-error" role="alert">
              <TriangleAlert size={14} />
              {spotifyError}
            </p>
          )}
          {spotifyPreview && (
            <div className="import-confirm">
              <p>
                <strong>Получится {spotifyPreview.items.length} карточек.</strong> Найдено
                сохранённых треков: {spotifyPreview.tracks}, альбомов: {spotifyPreview.albums}.
              </p>
              <div className="import-confirm__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={applySpotifyImport}
                >
                  <LibraryBig size={15} />
                  Добавить в полку
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setSpotifyPreview(null)}
                >
                  Отмена
                </button>
              </div>
              <p className="settings-note">
                Импортируются сохранённые треки и альбомы из встроенной библиотеки Spotify.
                Обложки подтянутся автоматически из iTunes, если альбом найдётся.
              </p>
            </div>
          )}
        </section>

        <section className="panel settings-panel settings-panel--wide settings-covers">
          <div className="settings-covers__copy">
            <span className="data-panel__icon">
              <Images size={18} strokeWidth={1.8} />
            </span>
            <div>
              <h3>Обложки и данные импортированных</h3>
              <p>
                {enrichProgress
                  ? `Подбираем обложки и жанры: ${enrichProgress.done} из ${enrichProgress.total} · найдено ${enrichProgress.found}`
                  : missingCovers > 0
                    ? `Не хватает обложки или данных: ${missingCovers}. Можно запустить поиск ещё раз — например, если пропал интернет.`
                    : 'У всех импортированных карточек уже есть обложки, жанры и настроения.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onEnrichCovers}
            disabled={missingCovers === 0 || enrichProgress !== null}
          >
            <Images size={15} />
            {enrichProgress ? 'Подбираем…' : 'Дополнить карточки'}
          </button>
        </section>

        <section className="panel settings-panel settings-panel--wide">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Приложение</span>
              <h2>Обновления и кэш</h2>
            </div>
            <span className="panel__badge">Сборка {buildLabel}</span>
          </header>
          <p className="settings-lead settings-lead--last">
            Если после выхода новой версии интерфейс остался прежним — проверь обновление. А если
            что-то застряло, сбрось кэш приложения: полка и история при этом сохранятся.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={checkForUpdates}
              disabled={busyAction !== null}
            >
              <RefreshCw size={16} className={busyAction === 'check' ? 'is-spinning' : undefined} />
              {busyAction === 'check' ? 'Проверяем…' : 'Проверить обновления'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={clearCacheAndReload}
              disabled={busyAction !== null}
            >
              <RotateCcw size={16} />
              Сбросить кэш и перезагрузить
            </button>
          </div>
          <p className="settings-note">
            Сброс кэша удаляет только временные файлы приложения и переподключает service worker.
            Карточки, история и настройки в localStorage остаются на месте. Обновления также
            проверяются автоматически при возвращении на вкладку.
          </p>
        </section>

        <section className="panel settings-panel settings-panel--wide">
          <header className="panel__head">
            <div>
              <span className="eyebrow">Осторожно</span>
              <h2>Начать с чистого листа</h2>
            </div>
            <span className="panel__badge panel__badge--icon">
              <Trash2 size={14} />
              Только этот браузер
            </span>
          </header>
          <p className="settings-lead settings-lead--last">
            Удалит все карточки и историю на этом устройстве. Если хочешь сохранить полку —
            сначала скачай выгрузку. Другие браузеры и устройства это не затронет.
          </p>
          {resetConfirm ? (
            <div className="settings-reset-confirm" role="group" aria-label="Подтверждение очистки">
              <span>Точно удалить всю полку и историю?</span>
              <button type="button" className="btn btn--danger btn--sm" onClick={clearAll}>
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
          ) : (
            <div className="settings-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setResetConfirm(true)}
              >
                <Trash2 size={16} />
                Очистить полку и историю
              </button>
            </div>
          )}
        </section>
      </div>

      <p className="settings-foot">
        <TriangleAlert size={14} />
        Полка и история хранятся в localStorage этого браузера. Автоматической синхронизации
        нет — для переноса используй выгрузку.
      </p>
    </>
  );
}
