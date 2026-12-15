import { MoonStar } from 'lucide-react';

export function LaunchSplash({ leaving }: { leaving: boolean }) {
  return (
    <div className={`launch-splash ${leaving ? 'is-leaving' : ''}`} aria-hidden="true">
      <div className="launch-splash__glow" />
      <div className="launch-splash__mark">
        <MoonStar size={40} strokeWidth={1.6} />
        <span className="launch-spark launch-spark--a" />
        <span className="launch-spark launch-spark--b" />
        <span className="launch-spark launch-spark--c" />
      </div>
      <div className="launch-splash__word">
        вечер<span>.</span>
      </div>
      <div className="launch-splash__tag">твой свободный вечер</div>
      <div className="launch-splash__bar">
        <span />
      </div>
    </div>
  );
}
