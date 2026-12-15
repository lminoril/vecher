import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Cloud, LogIn, LogOut, Send, UserPlus, UserRound } from 'lucide-react';

export type SyncState = 'local' | 'syncing' | 'synced' | 'error';

export interface AuthActionResult {
  error?: string;
  message?: string;
}

interface AccountPanelProps {
  authReady: boolean;
  accountEmail: string | null;
  syncState: SyncState;
  onSignIn: (email: string, password: string) => Promise<AuthActionResult>;
  onSignUp: (email: string, password: string, displayName: string) => Promise<AuthActionResult>;
  onSignOut: () => Promise<void>;
  sharing: boolean;
  onShareImported: () => Promise<void>;
  initialName?: string;
}

export function AccountPanel({
  authReady,
  accountEmail,
  syncState,
  onSignIn,
  onSignUp,
  onSignOut,
  sharing,
  onShareImported,
  initialName = '',
}: AccountPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (!displayName.trim() && initialName.trim()) setDisplayName(initialName.trim());
  }, [initialName, displayName]);

  const syncLabel =
    syncState === 'synced'
      ? 'Синхронизировано'
      : syncState === 'syncing'
        ? 'Синхронизация…'
        : syncState === 'error'
          ? 'Синхронизация недоступна'
          : 'Локальный режим';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ kind: 'error', text: 'Введи корректный email.' });
      return;
    }
    if (password.length < 6) {
      setFeedback({ kind: 'error', text: 'Пароль должен быть не короче 6 символов.' });
      return;
    }
    setBusy(true);
    try {
      const result =
        mode === 'login'
          ? await onSignIn(cleanEmail, password)
          : await onSignUp(cleanEmail, password, displayName);
      if (result.error) setFeedback({ kind: 'error', text: result.error });
      else if (result.message) setFeedback({ kind: 'info', text: result.message });
      else if (mode === 'register') setFeedback({ kind: 'info', text: 'Аккаунт создан — данные синхронизируются.' });
    } catch {
      setFeedback({ kind: 'error', text: 'Не получилось связаться с сервером. Проверь интернет и попробуй ещё раз.' });
    } finally {
      setBusy(false);
    }
  }

  if (!authReady) {
    return (
      <section className="panel settings-panel settings-panel--wide account-panel">
        <header className="panel__head">
          <div>
            <span className="eyebrow">Аккаунт</span>
            <h2>Вход в «Вечер»</h2>
          </div>
        </header>
        <p className="settings-lead settings-lead--last">Проверяем сохранённую сессию…</p>
      </section>
    );
  }

  if (accountEmail) {
    return (
      <section className="panel settings-panel settings-panel--wide account-panel">
        <header className="panel__head">
          <div>
            <span className="eyebrow">Аккаунт</span>
            <h2>Твой «Вечер» синхронизируется</h2>
          </div>
          <span className={`panel__badge account-sync account-sync--${syncState}`}>
            <Cloud size={13} strokeWidth={1.9} />
            {syncLabel}
          </span>
        </header>
        <div className="account-signed">
          <span className="account-avatar">
            <UserRound size={19} strokeWidth={1.8} />
          </span>
          <div className="account-signed__text">
            <strong>{accountEmail}</strong>
            <span>
              {syncState === 'error'
                ? 'Не удалось связаться с сервером — полка сохранена на этом устройстве и отправится, когда сеть вернётся.'
                : 'Полка, оценки и история сохраняются в аккаунте и доступны на других устройствах.'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => void onSignOut()}
          >
            <LogOut size={15} />
            Выйти
          </button>
        </div>
        <div className="account-share">
          <div>
            <strong>Пополнить общие «Открытия»</strong>
            <p>
              Новые импортированные фильмы и музыка с обложками станут видны всем
              пользователям. Личные оценки, статусы и заметки не отправляются.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => void onShareImported()}
            disabled={sharing}
          >
            <Send size={15} />
            {sharing ? 'Отправляем…' : 'Поделиться новыми в «Открытия»'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="panel settings-panel settings-panel--wide account-panel">
      <header className="panel__head">
        <div>
          <span className="eyebrow">Аккаунт</span>
          <h2>Полка, которая ездит с тобой</h2>
        </div>
        <span className="panel__badge">
          <Cloud size={13} strokeWidth={1.9} />
          {syncLabel}
        </span>
      </header>
      <p className="settings-lead">
        Войди, чтобы синхронизировать полку и историю между устройствами и делиться новыми
        импортированными вещами в общих «Открытиях». Без входа всё по-прежнему хранится в
        этом браузере.
      </p>
      <div className="account-auth">
        <div className="account-tabs" role="tablist" aria-label="Вход или регистрация">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`account-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('login');
              setFeedback(null);
            }}
          >
            <LogIn size={14} /> Войти
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`account-tab ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('register');
              setFeedback(null);
            }}
          >
            <UserPlus size={14} /> Создать аккаунт
          </button>
        </div>
        <form className="account-form" onSubmit={submit}>
          {mode === 'register' && (
            <label className="account-field">
              <span>Как тебя зовут</span>
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Необязательно"
                autoComplete="nickname"
                maxLength={60}
              />
            </label>
          )}
          <label className="account-field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label className="account-field">
            <span>Пароль</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Минимум 6 символов"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={6}
              required
            />
          </label>
          <div className="account-form__actions">
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy}>
              {mode === 'login' ? <LogIn size={15} /> : <UserPlus size={15} />}
              {busy ? 'Секунду…' : mode === 'login' ? 'Войти' : 'Создать аккаунт'}
            </button>
            <span className="account-form__hint">
              {mode === 'register'
                ? 'После регистрации придёт письмо для подтверждения адреса.'
                : 'Твоя локальная полка объединится с облачной.'}
            </span>
          </div>
        </form>
        {feedback && (
          <p
            className={feedback.kind === 'error' ? 'form-error account-feedback' : 'account-feedback'}
            role="status"
          >
            {feedback.text}
          </p>
        )}
      </div>
    </section>
  );
}
