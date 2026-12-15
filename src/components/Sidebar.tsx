import {
  ChartNoAxesColumn,
  Compass,
  Download,
  LibraryBig,
  MoonStar,
  Settings2,
  Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { View } from '../types';
import { nameInitial } from '../lib/format';

interface NavItem {
  id: View;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'evening', label: 'Вечер', icon: Sparkles },
  { id: 'discover', label: 'Открытия', icon: Compass },
  { id: 'library', label: 'Полка', icon: LibraryBig },
  { id: 'stats', label: 'Итоги', icon: ChartNoAxesColumn },
  { id: 'settings', label: 'Настройки', icon: Settings2 },
];

interface SidebarProps {
  view: View;
  onNavigate: (view: View) => void;
  onInstall: () => void;
  installed: boolean;
  accountEmail?: string | null;
  profileName?: string;
}

export function Sidebar({ view, onNavigate, onInstall, installed, accountEmail, profileName }: SidebarProps) {
  const shownName = profileName?.trim() || 'Гость';
  return (
    <aside className="sidebar">
      <button
        type="button"
        className="brand"
        onClick={() => onNavigate('evening')}
        aria-label="Вечер — на главную"
      >
        <span className="brand__mark">
          <MoonStar size={22} strokeWidth={1.8} />
        </span>
        <span className="brand__text">
          <span className="brand__name">
            вечер<span className="brand__dot">.</span>
          </span>
          <span className="brand__tag">твой свободный вечер</span>
        </span>
      </button>

      <nav className="side-nav" aria-label="Разделы">
        <span className="side-nav__label">Навигация</span>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`side-nav__item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar__spacer" />

      {!installed && (
        <button type="button" className="install-cta" onClick={onInstall}>
          <span className="install-cta__icon">
            <Download size={17} strokeWidth={1.9} />
          </span>
          <span className="install-cta__text">
            <strong>Установить «Вечер»</strong>
            <small>На телефон или компьютер</small>
          </span>
        </button>
      )}

      <div className="sidebar__tip">
        <span className="sidebar__tip-icon">
          <Sparkles size={15} />
        </span>
        <p>Хороший вечер начинается с хорошего выбора.</p>
      </div>

      <div className="profile">
        <span className="profile__avatar">{nameInitial(shownName)}</span>
        <span className="profile__text">
          <span className="profile__name">{shownName}</span>
          <span className="profile__role">{accountEmail ? accountEmail : 'ценитель хороших вечеров'}</span>
        </span>
      </div>
      <p className="sidebar__note">
        <span className="live-dot" />{' '}
        {accountEmail ? 'Аккаунт подключён · синхронизация' : 'Всё хранится в этом браузере'}
      </p>
    </aside>
  );
}
