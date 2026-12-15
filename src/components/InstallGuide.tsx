import { Laptop, Smartphone, WifiOff, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { DeviceKind } from '../lib/useInstallPrompt';
import { Modal } from './Modal';

interface InstallPlatform {
  id: DeviceKind;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  steps: string[];
  note?: string;
}

const PLATFORMS: InstallPlatform[] = [
  {
    id: 'ios',
    title: 'iPhone и iPad',
    subtitle: 'Safari',
    icon: Smartphone,
    steps: [
      'Открой «Вечер» в Safari.',
      'Нажми «Поделиться» — квадрат со стрелкой вверх.',
      'Выбери «На экран „Домой“» и нажми «Добавить».',
    ],
    note: 'Если открыто в другом браузере, сначала скопируй ссылку в Safari.',
  },
  {
    id: 'android',
    title: 'Android',
    subtitle: 'Chrome или Яндекс Браузер',
    icon: Smartphone,
    steps: [
      'Открой меню ⋮ в правом верхнем углу.',
      'Выбери «Добавить на главный экран» (или «Установить приложение», если пункт есть).',
      'Подтверди — ярлык откроет «Вечер» сразу с нашей анимации.',
    ],
    note: 'Ярлык открывается во вкладке браузера — так Android не показывает системную заставку.',
  },
  {
    id: 'windows',
    title: 'Windows',
    subtitle: 'Chrome или Edge',
    icon: Laptop,
    steps: [
      'Нажми значок установки в адресной строке справа.',
      'Выбери «Установить».',
      '«Вечер» появится в «Пуск» и на панели задач.',
    ],
  },
  {
    id: 'mac',
    title: 'macOS',
    subtitle: 'Chrome, Edge или Safari 17+',
    icon: Laptop,
    steps: [
      'Chrome или Edge: значок установки в адресной строке → «Установить».',
      'Safari 17+: «Файл» → «Добавить в Dock».',
      'Приложение появится в Launchpad или Dock.',
    ],
  },
];

interface InstallGuideProps {
  device: DeviceKind;
  onClose: () => void;
}

export function InstallGuide({ device, onClose }: InstallGuideProps) {
  const titleId = 'install-guide-title';
  const platforms = [...PLATFORMS].sort(
    (a, b) => Number(b.id === device) - Number(a.id === device),
  );

  return (
    <Modal labelledBy={titleId} onClose={onClose}>
      <div className="install-guide">
        <header className="install-guide__head">
          <div>
            <span className="eyebrow">Установка</span>
            <h2 id={titleId}>«Вечер» рядом — как приложение</h2>
            <p>
              Устанавливается прямо из браузера, без магазинов приложений. Выбери свою
              платформу.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={19} />
          </button>
        </header>

        <div className="install-guide__scroll">
          <div className="install-grid">
            {platforms.map((platform) => {
              const Icon = platform.icon;
              const current = platform.id === device;
              return (
                <section
                  key={platform.id}
                  className={`install-card ${current ? 'is-current' : ''}`}
                >
                  <div className="install-card__head">
                    <span className="install-card__icon">
                      <Icon size={20} strokeWidth={1.8} />
                    </span>
                    <div>
                      <h3>{platform.title}</h3>
                      <p>{platform.subtitle}</p>
                    </div>
                    {current && <span className="install-card__badge">Это устройство</span>}
                  </div>
                  <ol className="install-steps">
                    {platform.steps.map((step, index) => (
                      <li key={step}>
                        <span className="install-steps__num">{index + 1}</span>
                        <p>{step}</p>
                      </li>
                    ))}
                  </ol>
                  {platform.note && <p className="install-card__note">{platform.note}</p>}
                </section>
              );
            })}
          </div>
        </div>

        <footer className="install-guide__foot">
          <p>
            <WifiOff size={15} />
            После первого открытия «Вечер» работает офлайн.
          </p>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Понятно
          </button>
        </footer>
      </div>
    </Modal>
  );
}
