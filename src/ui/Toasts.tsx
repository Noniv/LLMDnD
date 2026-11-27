import { useClient } from '../app/store';
import { Seal } from './kit';

export function Toasts() {
  const toasts = useClient((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          <Seal tone={t.tone === 'warn' || t.tone === 'error' ? 'ember' : t.tone === 'good' ? 'verdigris' : 'arcane'} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
