import { useEffect, useState } from 'react';
import { useLang } from './i18n';

/**
 * Własne okno potwierdzenia zamiast window.confirm(): natywne okna blokują stronę
 * (a w przeglądarce sterowanej przez Playwright są niewidoczne — strona „zamarza").
 */
interface Request {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

let show: ((r: Request) => void) | null = null;

export function confirmDialog(opts: { title: string; body: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) return resolve(false); // bez hosta nie otwieramy natywnego okna
    show({ confirmLabel: 'OK', ...opts, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState<Request | null>(null);
  const { t } = useLang();

  useEffect(() => {
    show = (r) => setReq(r);
    return () => {
      show = null;
    };
  }, []);

  const close = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };

  // gdy okno jest otwarte, klawisze nie trafiają do feedu (Enter/strzałki nie zaliczają rolek)
  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Escape') (e.preventDefault(), close(false));
      else if (e.key === 'Enter') (e.preventDefault(), close(true));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!req) return null;
  return (
    <div className="modal-backdrop" onClick={() => close(false)}>
      <div className={`modal ${req.danger ? 'danger' : ''}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>{req.title}</h3>
        <p>{req.body}</p>
        <div className="modal-actions">
          <button onClick={() => close(false)}>{t.cancel}</button>
          <button className={req.danger ? 'bad danger' : 'primary'} onClick={() => close(true)} autoFocus>
            {req.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
