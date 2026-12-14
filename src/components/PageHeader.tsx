import { CalendarDays, Plus } from 'lucide-react';
import { formatToday } from '../lib/format';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  onAdd?: () => void;
}

export function PageHeader({ title, subtitle, onAdd }: PageHeaderProps) {
  return (
    <header className="page-head">
      <div className="page-head__copy">
        <p className="page-head__date">
          <CalendarDays size={14} />
          {formatToday()}
        </p>
        <h1>{title}</h1>
        <p className="page-head__sub">{subtitle}</p>
      </div>
      {onAdd && (
        <button type="button" className="btn btn--primary page-head__add" onClick={onAdd}>
          <Plus size={18} strokeWidth={2.2} />
          <span>Добавить на полку</span>
        </button>
      )}
    </header>
  );
}
