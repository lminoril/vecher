import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Check, Download, MoonStar, X } from 'lucide-react';
import { InstallGuide } from './components/InstallGuide';
import { ItemModal } from './components/ItemModal';
import { LaunchSplash } from './components/LaunchSplash';
import { NamePrompt } from './components/NamePrompt';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { createSeedHistory, createSeedItems } from './data/seed';
import { mergeHistory, mergeItems } from './lib/backup';
import type { BackupFile, ImportMode } from './lib/backup';
import { catalogItemToItem } from './lib/catalog';
import { loadRemoteState, saveRemoteState } from './lib/cloud';
import { findArtwork, needsEnrichment } from './lib/enrichment';
import { nameInitial } from './lib/format';
import { publishImportedItems } from './lib/sharing';
import { makeId, useStoredState } from './lib/storage';
import { supabase } from './lib/supabase';
import { useInstallPrompt } from './lib/useInstallPrompt';
import { VIEWS } from './types';
import type { CatalogItem, HistoryEntry, Item, ItemDraft, MediaType, View } from './types';
import { DiscoverView } from './views/DiscoverView';
import { EveningView } from './views/EveningView';
import { LibraryView } from './views/LibraryView';
import { SettingsView } from './views/SettingsView';
import { StatsView } from './views/StatsView';

type ModalState =
  | { mode: 'add'; initialType: MediaType }
  | { mode: 'edit'; itemId: string }
  | null;

interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

type IntroPhase = 'show' | 'leaving' | 'done';

interface EnrichProgress {
  done: number;
  total: number;
  found: number;
}

type SyncState = 'local' | 'syncing' | 'synced' | 'error';

interface AuthActionResult {
  error?: string;
  message?: string;
}

function initialIntroPhase(): IntroPhase {
  if (typeof window === 'undefined') return 'done';
  // Пропускаем только автоматические браузерные тесты. На телефоне с включённым
  // энергосбережением/уменьшением анимаций наша заставка всё равно должна запускаться.
  if (navigator.webdriver) return 'done';
  return 'show';
}

function viewFromHash(): View {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return (VIEWS as readonly string[]).includes(hash) ? (hash as View) : 'evening';
}

export default function App() {
  const [items, setItems] = useStoredState<Item[]>(
    'vecher.items.v1',
    () => createSeedItems(),
    Array.isArray,
  );
  const [history, setHistory] = useStoredState<HistoryEntry[]>(
    'vecher.history.v1',
    () => createSeedHistory(),
    Array.isArray,
  );
  const [profileName, setProfileName] = useStoredState<string>(
    'vecher.profileName.v1',
    () => '',
    (value): value is string => typeof value === 'string',
  );
  const [view, setView] = useState<View>(viewFromHash);
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>(initialIntroPhase);
  const [enrichProgress, setEnrichProgress] = useState<EnrichProgress | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('local');
  const [sharing, setSharing] = useState(false);
  const toastCounter = useRef(0);
  const enrichQueueRef = useRef<Item[]>([]);
  const enrichRunningRef = useRef(false);
  const syncReadyRef = useRef(false);
  const { installed, canPrompt, device, promptInstall } = useInstallPrompt();

  useEffect(() => {
    function handleHashChange() {
      setView(viewFromHash());
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 4400);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (introPhase !== 'show') return;
    const timer = window.setTimeout(() => setIntroPhase('leaving'), 1150);
    return () => window.clearTimeout(timer);
  }, [introPhase]);

  useEffect(() => {
    if (introPhase !== 'leaving') return;
    const timer = window.setTimeout(() => setIntroPhase('done'), 650);
    return () => window.clearTimeout(timer);
  }, [introPhase]);

  const navigate = useCallback((next: View) => {
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `#/${next}`;
    } else {
      setView(next);
    }
  }, []);

  const showToast = useCallback(
    (message: string, options?: { actionLabel?: string; onAction?: () => void }) => {
      toastCounter.current += 1;
      setToast({ id: toastCounter.current, message, ...options });
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const accountId = session?.user.id ?? null;
  const metadataName =
    typeof session?.user.user_metadata?.display_name === 'string'
      ? session.user.user_metadata.display_name.trim()
      : '';
  const fallbackAccountName = metadataName || session?.user.email?.split('@')[0] || '';
  const displayName = profileName.trim() || fallbackAccountName;
  const showNamePrompt =
    authReady &&
    typeof navigator !== 'undefined' &&
    !navigator.webdriver &&
    !profileName.trim() &&
    !session;

  useEffect(() => {
    if (authReady && !profileName.trim() && fallbackAccountName) {
      setProfileName(fallbackAccountName.slice(0, 40));
    }
  }, [authReady, profileName, fallbackAccountName, setProfileName]);

  useEffect(() => {
    if (!accountId) {
      syncReadyRef.current = false;
      setSyncState('local');
      return;
    }
    let cancelled = false;
    syncReadyRef.current = false;
    setSyncState('syncing');
    void (async () => {
      try {
        const remote = await loadRemoteState(accountId);
        if (cancelled) return;
        let nextItems = items;
        let nextHistory = history;
        if (remote && (remote.items.length > 0 || remote.history.length > 0)) {
          nextItems = mergeItems(items, remote.items);
          nextHistory = mergeHistory(history, remote.history);
          setItems(nextItems);
          setHistory(nextHistory);
        }
        await saveRemoteState(accountId, nextItems, nextHistory);
        if (cancelled) return;
        syncReadyRef.current = true;
        setSyncState('synced');
      } catch {
        if (cancelled) return;
        syncReadyRef.current = false;
        setSyncState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
    // Синхронизация запускается только при смене аккаунта; локальные items берём на момент входа.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  useEffect(() => {
    if (!accountId || !syncReadyRef.current) return;
    setSyncState('syncing');
    const timer = window.setTimeout(() => {
      void saveRemoteState(accountId, items, history)
        .then(() => setSyncState('synced'))
        .catch(() => setSyncState('error'));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [items, history, accountId]);

  const handleSignIn = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { error: error.message } : {};
  }, []);

  const handleSignUp = useCallback(
    async (email: string, password: string, displayName: string): Promise<AuthActionResult> => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName.trim() || email.split('@')[0] } },
      });
      if (error) return { error: error.message };
      if (displayName.trim()) setProfileName(displayName.trim().slice(0, 40));
      if (!data.session) {
        return { message: `Аккаунт создан. Подтверди почту ${email} по ссылке из письма — потом войди здесь.` };
      }
      return {};
    },
    [setProfileName],
  );

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    syncReadyRef.current = false;
    setSession(null);
    showToast('Вы вышли из аккаунта — полка осталась на этом устройстве');
  }, [showToast]);

  const handleShareImported = useCallback(async () => {
    if (!session) {
      showToast('Сначала войди в аккаунт');
      return;
    }
    setSharing(true);
    try {
      const result = await publishImportedItems(items);
      if (result.added > 0) {
        showToast(`В «Открытия» для всех добавлено: ${result.added}`);
      } else if (result.alreadyKnown > 0) {
        showToast('Всё новое уже есть в «Открытиях» — дубликаты не нужны');
      } else {
        showToast('Пока нечего поделиться: у новых импортированных вещей ещё нет обложек');
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не получилось поделиться');
    } finally {
      setSharing(false);
    }
  }, [items, session, showToast]);

  const enrichItems = useCallback(
    async (targets: Item[]) => {
      const fresh = targets.filter(
        (item) =>
          needsEnrichment(item) &&
          !enrichQueueRef.current.some((queued) => queued.id === item.id),
      );
      if (fresh.length === 0) return;
      enrichQueueRef.current.push(...fresh);
      if (enrichRunningRef.current) return;
      enrichRunningRef.current = true;
      let done = 0;
      let found = 0;
      try {
        while (enrichQueueRef.current.length > 0) {
          setEnrichProgress({ done, total: done + enrichQueueRef.current.length, found });
          const batch = enrichQueueRef.current.splice(0, 18);
          await Promise.all(
            Array.from({ length: Math.min(3, batch.length) }, async () => {
              while (batch.length > 0) {
                const item = batch.shift();
                if (!item) return;
                try {
                  const patch = await findArtwork(item);
                  if (patch && Object.keys(patch).length > 0) {
                    found += 1;
                    setItems((prev) =>
                      prev.map((existing) =>
                        existing.id === item.id && needsEnrichment(existing)
                          ? {
                              ...existing,
                              ...patch,
                              coverUrl: patch.coverUrl ?? existing.coverUrl,
                              updatedAt: Date.now(),
                            }
                          : existing,
                      ),
                    );
                  }
                } catch {
                  // не нашли или сеть недоступна — останется сгенерированная обложка
                }
                done += 1;
                setEnrichProgress({
                  done,
                  total: done + enrichQueueRef.current.length + batch.length,
                  found,
                });
              }
            }),
          );
        }
      } finally {
        enrichRunningRef.current = false;
        setEnrichProgress(null);
      }
      showToast(
        found > 0
          ? `Данные импорта дополнены: ${found} из ${done}`
          : `Не удалось дополнить ${done} позиций — можно попробовать позже`,
      );
    },
    [setItems, showToast],
  );

  useEffect(() => {
    // После обновления версии дозаполняем жанры/настроения/обложки у старых импортов.
    void enrichItems(items);
    // Только при запуске: дальше новые импорты запускают обогащение сами.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAdd = useCallback(() => setModal({ mode: 'add', initialType: 'movie' }), []);
  const openEdit = useCallback((itemId: string) => setModal({ mode: 'edit', itemId }), []);
  const closeModal = useCallback(() => setModal(null), []);

  const handleInstall = useCallback(async () => {
    if (installed) return;
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        showToast('«Вечер» устанавливается — скоро появится на устройстве');
      } else if (outcome === 'unavailable') {
        setInstallOpen(true);
      }
      return;
    }
    setInstallOpen(true);
  }, [installed, canPrompt, promptInstall, showToast]);

  const editingItem =
    modal?.mode === 'edit' ? (items.find((item) => item.id === modal.itemId) ?? null) : null;

  function handleSave(draft: ItemDraft) {
    if (modal?.mode === 'edit') {
      const editingId = modal.itemId;
      const now = Date.now();
      setItems((prev) =>
        prev.map((item) =>
          item.id === editingId ? { ...item, ...draft, updatedAt: now } : item,
        ),
      );
      setModal(null);
      showToast('Карточка обновлена');
      return;
    }

    const now = Date.now();
    const newItem: Item = { ...draft, id: makeId(), createdAt: now, updatedAt: now };
    setItems((prev) => [newItem, ...prev]);
    setModal(null);
    showToast('Добавлено на полку');
  }

  function handleDelete(target: Item) {
    setModal(null);
    setItems((prev) => prev.filter((item) => item.id !== target.id));
    showToast(`Убрано с полки: ${target.title}`, {
      actionLabel: 'Вернуть',
      onAction: () => {
        setItems((prev) => (prev.some((item) => item.id === target.id) ? prev : [target, ...prev]));
        showToast('Карточка возвращена на полку');
      },
    });
  }

  const toggleFavorite = useCallback(
    (id: string) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, favorite: !item.favorite, updatedAt: Date.now() }
            : item,
        ),
      );
    },
    [setItems],
  );

  const acceptEvening = useCallback(
    (item: Item) => {
      const isNewCatalogRecommendation =
        Boolean(item.catalogId) &&
        !items.some((existing) => existing.catalogId === item.catalogId);
      if (isNewCatalogRecommendation) {
        const now = Date.now();
        setItems((prev) =>
          prev.some((existing) => existing.catalogId === item.catalogId)
            ? prev
            : [{ ...item, createdAt: now, updatedAt: now }, ...prev],
        );
      }
      const entry: HistoryEntry = {
        id: makeId(),
        itemId: item.id,
        title: item.title,
        type: item.type,
        tone: item.tone,
        symbol: item.symbol,
        coverUrl: item.coverUrl,
        at: Date.now(),
      };
      setHistory((prev) => [entry, ...prev]);
      showToast(
        isNewCatalogRecommendation
          ? `${item.title} — на полке и в истории вечеров`
          : `${item.title} — в истории вечеров`,
      );
    },
    [items, setItems, setHistory, showToast],
  );

  const removeHistory = useCallback(
    (entryId: string) => {
      const index = history.findIndex((entry) => entry.id === entryId);
      const entry = history[index];
      if (!entry) return;
      setHistory((prev) => prev.filter((item) => item.id !== entryId));
      showToast('Запись убрана из истории', {
        actionLabel: 'Вернуть',
        onAction: () => {
          setHistory((prev) => {
            if (prev.some((item) => item.id === entry.id)) return prev;
            const next = [...prev];
            next.splice(Math.min(index, next.length), 0, entry);
            return next;
          });
          showToast('Запись возвращена в историю');
        },
      });
    },
    [history, setHistory, showToast],
  );

  const resetAll = useCallback(() => {
    setItems([]);
    setHistory([]);
    showToast('Полка и история очищены — можно собирать своё');
  }, [setItems, setHistory, showToast]);

  function addFromCatalog(entry: CatalogItem) {
    if (items.some((item) => item.catalogId === entry.id)) {
      showToast('Эта вещь уже есть на твоей полке');
      return;
    }
    const item = catalogItemToItem(entry, makeId(), Date.now());
    setItems((prev) =>
      prev.some((existing) => existing.catalogId === entry.id) ? prev : [item, ...prev],
    );
    showToast(`${entry.title} — теперь на полке`);
  }

  function importBackup(backup: BackupFile, mode: ImportMode) {
    if (mode === 'replace') {
      setItems(backup.items);
      setHistory(backup.history);
      showToast('Полка и история восстановлены из выгрузки');
      return;
    }
    setItems((prev) => mergeItems(prev, backup.items));
    setHistory((prev) => mergeHistory(prev, backup.history));
    showToast('Данные из выгрузки объединены с текущими');
  }

  function importLibraryItems(incoming: Item[]) {
    if (incoming.length === 0) return;
    setItems((prev) => {
      const byId = new Map(prev.map((item) => [item.id, item]));
      for (const item of incoming) {
        const existing = byId.get(item.id);
        if (!existing) {
          byId.set(item.id, item);
          continue;
        }
        if (!item.id.startsWith('letterboxd-')) continue;
        byId.set(item.id, {
          ...existing,
          status: item.status,
          rating: item.rating > 0 ? item.rating : existing.rating,
          creator: existing.creator || item.creator,
          genre: existing.genre || item.genre,
          year: existing.year ?? item.year,
          note: existing.note || item.note,
          moods: existing.moods.length > 0 ? existing.moods : item.moods,
          tone: existing.tone ?? item.tone,
          coverUrl: existing.coverUrl ?? item.coverUrl,
          catalogId: existing.catalogId ?? item.catalogId,
          durationMin: existing.coverUrl ? existing.durationMin : item.durationMin,
          updatedAt: Date.now(),
        });
      }
      return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
    });
    showToast('Импорт завершён — полка обновлена');
    void enrichItems(incoming);
  }

  return (
    <div className="app">
      <Sidebar
        view={view}
        onNavigate={navigate}
        onInstall={handleInstall}
        installed={installed}
        accountEmail={session?.user.email ?? null}
        profileName={displayName || 'Гость'}
      />

      <main className="main">
        <div className="mobile-top">
          <button
            type="button"
            className="brand brand--mobile"
            onClick={() => navigate('evening')}
            aria-label="Вечер — на главную"
          >
            <span className="brand__mark">
              <MoonStar size={18} strokeWidth={1.9} />
            </span>
            <span className="brand__name">
              вечер<span className="brand__dot">.</span>
            </span>
          </button>
          <div className="mobile-top__actions">
            {!installed && (
              <button
                type="button"
                className="mobile-install-btn"
                onClick={handleInstall}
                aria-label="Установить приложение"
                title="Установить приложение"
              >
                <Download size={17} strokeWidth={1.9} />
              </button>
            )}
            <span className="profile__avatar profile__avatar--sm" aria-hidden="true">
              {nameInitial(displayName)}
            </span>
          </div>
        </div>

        <div className="content">
          <div className="view" key={view}>
            {view === 'evening' && (
              <EveningView
                items={items}
                history={history}
                onAccept={acceptEvening}
                onOpenAdd={openAdd}
                onOpenEdit={openEdit}
                onNavigate={navigate}
                userName={displayName}
              />
            )}
            {view === 'discover' && (
              <DiscoverView
                items={items}
                onAdd={openAdd}
                onAddFromCatalog={addFromCatalog}
              />
            )}
            {view === 'library' && (
              <LibraryView
                items={items}
                onAdd={openAdd}
                onEdit={openEdit}
                onToggleFavorite={toggleFavorite}
              />
            )}
            {view === 'stats' && (
              <StatsView
                items={items}
                history={history}
                onAdd={openAdd}
                onNavigate={navigate}
                onRemoveHistory={removeHistory}
              />
            )}
            {view === 'settings' && (
              <SettingsView
                items={items}
                history={history}
                onImport={importBackup}
                onImportLibrary={importLibraryItems}
                missingCovers={items.filter(needsEnrichment).length}
                enrichProgress={enrichProgress}
                onEnrichCovers={() => {
                  void enrichItems(items);
                }}
                authReady={authReady}
                accountEmail={session?.user.email ?? null}
                syncState={syncState}
                onSignIn={handleSignIn}
                onSignUp={handleSignUp}
                onSignOut={handleSignOut}
                sharing={sharing}
                onShareImported={handleShareImported}
                suggestedName={profileName}
                onResetAll={resetAll}
                onNotify={showToast}
              />
            )}
          </div>
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Разделы">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav__item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(item.id)}
            >
              <Icon size={20} strokeWidth={1.9} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {modal?.mode === 'add' && (
        <ItemModal
          item={null}
          initialType={modal.initialType}
          onSave={handleSave}
          onClose={closeModal}
        />
      )}
      {modal?.mode === 'edit' && editingItem && (
        <ItemModal
          key={editingItem.id}
          item={editingItem}
          onSave={handleSave}
          onClose={closeModal}
          onDelete={handleDelete}
        />
      )}

      {installOpen && (
        <InstallGuide device={device} onClose={() => setInstallOpen(false)} />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast__icon">
            <Check size={15} strokeWidth={2.4} />
          </span>
          <span className="toast__text">{toast.message}</span>
          {toast.actionLabel && (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                const action = toast.onAction;
                setToast(null);
                action?.();
              }}
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            className="toast__close"
            onClick={() => setToast(null)}
            aria-label="Закрыть уведомление"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {introPhase !== 'done' && <LaunchSplash leaving={introPhase === 'leaving'} />}

      {showNamePrompt && (
        <NamePrompt
          onSave={(name) => {
            setProfileName(name);
            showToast(`Приятно познакомиться, ${name}`);
          }}
        />
      )}
    </div>
  );
}
