import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { cx } from './ui';

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'error' | 'info';
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  ok: (text: string, action?: Toast['action'], ms?: number) => void;
  error: (text: string) => void;
  info: (text: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ToastProvider manquant');
  return c;
}

const ICONS = { ok: CircleCheck, error: CircleAlert, info: Info };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(0);
  const push = useCallback((t: Omit<Toast, 'id'>, ms = 3500) => {
    const id = ++idRef.current;
    setToasts((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), ms);
  }, []);
  const api = useMemo<ToastApi>(
    () => ({
      ok: (text, action, ms) => push({ text, tone: 'ok', action }, ms ?? (action ? 5000 : 3000)),
      error: (text) => push({ text, tone: 'error' }, 5000),
      info: (text) => push({ text, tone: 'info' }),
    }),
    [push],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <div
              key={t.id}
              className={cx(
                'animate-rise pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border bg-card/95 px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur-xl',
                t.tone === 'ok' && 'border-accent/40',
                t.tone === 'error' && 'border-danger/50 text-danger',
                t.tone === 'info' && 'border-line',
              )}
            >
              <Icon size={20} className={cx('shrink-0', t.tone === 'ok' && 'text-accent-ink', t.tone === 'info' && 'text-info')} />
              <span className="flex-1 whitespace-pre-line">{t.text}</span>
              {t.action && (
                <button
                  className="min-h-9 shrink-0 rounded-xl bg-accent px-3 text-[13px] font-bold text-accent-fg"
                  onClick={() => {
                    t.action!.onClick();
                    setToasts((l) => l.filter((x) => x.id !== t.id));
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
