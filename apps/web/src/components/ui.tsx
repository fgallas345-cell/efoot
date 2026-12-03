import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronLeft, CircleAlert, Minus, Plus, X, type LucideIcon } from 'lucide-react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ------------------------------------------------------------------ Boutons

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'warn' | 'glass';
const variants: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-accent-strong to-accent text-accent-fg shadow-[0_8px_24px_-10px_rgba(163,230,53,0.7)] hover:brightness-105 active:scale-[0.98]',
  secondary: 'bg-card-2 text-fg border border-line hover:border-accent/60 hover:bg-card-3 active:scale-[0.98]',
  ghost: 'text-fg hover:bg-card-2',
  danger: 'bg-danger-soft text-danger border border-danger/30 hover:border-danger/70 active:scale-[0.98]',
  warn: 'bg-warn-soft text-warn border border-warn/30 hover:border-warn/70 active:scale-[0.98]',
  glass: 'bg-white/10 text-white border border-white/15 backdrop-blur hover:bg-white/15 active:scale-[0.98]',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'md' | 'sm' | 'lg'; icon?: LucideIcon; iconRight?: LucideIcon }
>(function Button({ variant = 'primary', loading, size = 'md', className, children, disabled, icon: Icon, iconRight: IconRight, ...rest }, ref) {
  const iconSize = size === 'lg' ? 20 : size === 'sm' ? 15 : 17;
  return (
    <button
      ref={ref}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl font-semibold whitespace-nowrap transition duration-150 disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' && 'min-h-9 rounded-xl px-3 text-[13px]',
        size === 'md' && 'px-4 text-sm',
        size === 'lg' && 'min-h-13 px-6 text-base',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner small /> : Icon && <Icon size={iconSize} strokeWidth={2.2} aria-hidden />}
      {children}
      {IconRight && <IconRight size={iconSize} strokeWidth={2.2} aria-hidden />}
    </button>
  );
});

export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button aria-label={label} title={label} className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-muted transition hover:bg-card-2 hover:text-fg', className)} {...rest}>
      <Icon size={20} strokeWidth={2} />
    </button>
  );
}

// ------------------------------------------------------------------ Cartes et titres

export function Card({ children, className, interactive, ...rest }: { children: ReactNode; className?: string; interactive?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        'rounded-3xl border border-line bg-card p-4 shadow-card',
        interactive && 'transition duration-150 hover:-translate-y-0.5 hover:border-accent/50',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mt-7 mb-3 flex items-center justify-between gap-2">
      <h2 className="section-bar font-display flex items-center text-xl font-bold tracking-wide">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, action, back }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="mb-5 animate-rise">
      {back && (
        <Link to={back.to} className="-ml-1 mb-1 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-muted hover:text-fg">
          <ChevronLeft size={18} /> {back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[2rem] leading-none font-extrabold tracking-tight uppercase">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
    </header>
  );
}

type Tone = 'neutral' | 'accent' | 'warn' | 'danger' | 'info' | 'gold' | 'cyan';
const tones: Record<Tone, string> = {
  neutral: 'bg-card-2 text-muted border-line',
  accent: 'bg-accent-soft text-accent-ink border-accent/30',
  warn: 'bg-warn-soft text-warn border-warn/30',
  danger: 'bg-danger-soft text-danger border-danger/30',
  info: 'bg-info-soft text-info border-info/30',
  gold: 'bg-gold-soft text-gold border-gold/30',
  cyan: 'bg-cyan-soft text-cyan border-cyan/30',
};

export function Badge({ children, tone = 'neutral', className, icon: Icon, dot }: { children: ReactNode; tone?: Tone; className?: string; icon?: LucideIcon; dot?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide whitespace-nowrap uppercase', tones[tone], className)}>
      {dot && <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {Icon && <Icon size={12} strokeWidth={2.6} aria-hidden />}
      {children}
    </span>
  );
}

export function IconBox({ icon: Icon, tone = 'accent', size = 40 }: { icon: LucideIcon; tone?: Tone; size?: number }) {
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-2xl border', tones[tone])} style={{ width: size, height: size }}>
      <Icon size={size * 0.5} strokeWidth={2.2} aria-hidden />
    </span>
  );
}

export function StatTile({ icon, label, value, tone = 'accent', sub }: { icon: LucideIcon; label: string; value: ReactNode; tone?: Tone; sub?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-2 p-3.5">
      <IconBox icon={icon} tone={tone} size={32} />
      <div>
        <p className="font-display tabular text-[1.75rem] leading-none font-extrabold">{value}</p>
        <p className="mt-1 text-xs font-medium text-muted">{label}</p>
        {sub && <p className="mt-0.5 text-[11px] text-muted">{sub}</p>}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ États

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      role="status"
      aria-label="Chargement"
      className={cx('inline-block animate-spin rounded-full border-2 border-current border-t-transparent', small ? 'h-4 w-4' : 'h-6 w-6')}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-40" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
  );
}

export function Empty({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="animate-rise flex flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-card/50 px-6 py-12 text-center">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink shadow-[0_0_0_1px_rgba(142,229,63,0.3)] animate-pulse-slow">
        <Icon size={30} strokeWidth={2} aria-hidden />
      </div>
      <p className="font-display text-xl font-bold uppercase">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-sm text-sm text-muted leading-relaxed">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex gap-3 rounded-3xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger">
      <CircleAlert size={20} className="shrink-0" />
      <div>
        <p className="whitespace-pre-line">{(error as Error)?.message ?? 'Une erreur est survenue.'}</p>
        {onRetry && (
          <button className="mt-2 font-semibold underline" onClick={onRetry}>
            Réessayer
          </button>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Formulaires

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[13px] font-semibold text-fg/90">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p className="text-xs font-medium whitespace-pre-line text-danger">{error}</p>}
    </div>
  );
}

const fieldCls =
  'min-h-12 w-full min-w-0 rounded-2xl border border-line bg-card-2 px-3.5 text-base text-fg placeholder:text-muted/70 transition focus:border-accent focus:bg-card focus:ring-4 focus:ring-accent/15 focus:outline-none';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(fieldCls, className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(fieldCls, 'appearance-none bg-[length:16px] bg-[right_0.9rem_center] bg-no-repeat pr-9', className)} style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a96b0' stroke-width='2.5'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")` }} {...rest}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, description, icon: Icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; icon?: LucideIcon }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span className="flex items-center gap-3">
        {Icon && <IconBox icon={Icon} tone="neutral" size={36} />}
        <span>
          <span className="block text-sm font-semibold">{label}</span>
          {description && <span className="block text-xs text-muted">{description}</span>}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-accent' : 'bg-card-3')}
      >
        <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
      </button>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: LucideIcon }[] }) {
  return (
    <div className="flex gap-1 rounded-2xl border border-line bg-card-2 p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition',
            value === o.value ? 'bg-card text-fg shadow-card' : 'text-muted hover:text-fg',
          )}
        >
          {o.icon && <o.icon size={15} aria-hidden />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; icon?: LucideIcon }[] }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist">
      {tabs.map((t) => {
        const active = value === t.value;
        return (
          <button
            key={t.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cx(
              'flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition',
              active ? 'border-transparent bg-fg text-bg' : 'border-line bg-card text-muted hover:text-fg',
            )}
          >
            {t.icon && <t.icon size={15} strokeWidth={2.3} aria-hidden />}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function Modal({ open, onClose, title, children, icon: Icon }: { open: boolean; onClose: () => void; title: string; children: ReactNode; icon?: LucideIcon }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  // Rendue dans <body> : au-dessus de la barre de navigation, quel que soit le conteneur (animé ou non)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="safe-bottom animate-rise max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-line bg-card p-5 shadow-2xl sm:rounded-[2rem]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto -mt-2 mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" aria-hidden />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display flex items-center gap-2 text-xl font-bold uppercase">
            {Icon && <IconBox icon={Icon} size={34} />}
            {title}
          </h2>
          <IconButton icon={X} label="Fermer" onClick={onClose} />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Stepper({ value, onChange, label, min = 0, max = 99, size = 'md' }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number; size?: 'md' | 'sm' }) {
  const btn = size === 'sm' ? 'h-10 w-10 rounded-xl' : 'h-12 w-12 rounded-2xl';
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <button
        type="button"
        aria-label={`${label} moins un`}
        className={cx(btn, 'flex items-center justify-center border border-line bg-card-2 text-fg transition active:scale-95 disabled:opacity-35')}
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
      >
        <Minus size={20} strokeWidth={2.6} />
      </button>
      <span className={cx('font-display tabular text-center font-extrabold', size === 'sm' ? 'w-8 text-3xl' : 'w-12 text-5xl')} aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={`${label} plus un`}
        className={cx(btn, 'flex items-center justify-center bg-accent text-accent-fg shadow-[0_6px_18px_-8px_rgba(163,230,53,0.8)] transition active:scale-95 disabled:opacity-35')}
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
      >
        <Plus size={20} strokeWidth={2.6} />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ Écusson de joueur

function hashHue(name: string) {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 3600;
  return h / 10;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

/** Écusson généré à partir du nom : forme de blason, deux couleurs, initiales. */
export function Crest({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const h = hashHue(name || '?');
  const id = `cg${Math.round(h * 10)}`;
  const stripe = Math.round(h) % 3;
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 40 45" className={cx('shrink-0 drop-shadow-sm', className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${h} 70% 52%)`} />
          <stop offset="1" stopColor={`hsl(${(h + 40) % 360} 65% 30%)`} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d="M20 1.5 37.5 7v14.5C37.5 33 30 40 20 43.5 10 40 2.5 33 2.5 21.5V7z" />
        </clipPath>
      </defs>
      <path d="M20 1.5 37.5 7v14.5C37.5 33 30 40 20 43.5 10 40 2.5 33 2.5 21.5V7z" fill={`url(#${id})`} />
      <g clipPath={`url(#${id}c)`} opacity=".18" fill="#fff">
        {stripe === 0 && <rect x="15" y="0" width="10" height="45" />}
        {stripe === 1 && <path d="M0 30 40 10v8L0 38z" />}
        {stripe === 2 && <rect x="0" y="0" width="40" height="13" />}
      </g>
      <path d="M20 1.5 37.5 7v14.5C37.5 33 30 40 20 43.5 10 40 2.5 33 2.5 21.5V7z" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.2" />
      <text x="20" y="27.5" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="15" fill="#fff" letterSpacing=".5">
        {initials(name || '?')}
      </text>
    </svg>
  );
}

/** Compatibilité */
export const Avatar = Crest;

export function TrophyCup({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id="tg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset=".55" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M14 6h20v8c0 7-4.5 12-10 12S14 21 14 14z" fill="url(#tg)" />
      <path d="M14 9H8v3c0 4 3 7 7 7M34 9h6v3c0 4-3 7-7 7" fill="none" stroke="url(#tg)" strokeWidth="3" />
      <rect x="21" y="26" width="6" height="7" fill="url(#tg)" />
      <path d="M15 40c0-4 4-7 9-7s9 3 9 7z" fill="url(#tg)" />
      <rect x="13" y="40" width="22" height="4" rx="1" fill="#92400e" />
      <path d="M19 9c0 5 1.5 9 4 11" stroke="#fff" strokeOpacity=".5" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

// ------------------------------------------------------------------ Illustrations « stade »

/** Ballon illustré avec traînée néon (accueil). */
export function SoccerBall({ size = 150, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-hidden>
      <defs>
        <radialGradient id="sb-fill" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".6" stopColor="#dfe6f2" />
          <stop offset="1" stopColor="#8a97b3" />
        </radialGradient>
        <linearGradient id="sb-swoosh" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#8ee53f" stopOpacity="0" />
          <stop offset=".5" stopColor="#8ee53f" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
        <filter id="sb-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="sb-clip">
          <circle cx="104" cy="92" r="66" />
        </clipPath>
      </defs>
      <path d="M8 170 C 60 190, 160 160, 190 70" fill="none" stroke="url(#sb-swoosh)" strokeWidth="5" strokeLinecap="round" filter="url(#sb-glow)" />
      <path d="M22 182 C 80 196, 170 150, 196 96" fill="none" stroke="#38bdf8" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
      <circle cx="104" cy="92" r="66" fill="url(#sb-fill)" />
      <g clipPath="url(#sb-clip)" fill="#111a2e" stroke="#111a2e" strokeWidth="3" strokeLinejoin="round">
        <polygon points="104,70 125,85 117,110 91,110 83,85" />
        <line x1="104" y1="70" x2="104" y2="45" />
        <line x1="125" y1="85" x2="149" y2="77" />
        <line x1="117" y1="110" x2="132" y2="130" />
        <line x1="91" y1="110" x2="76" y2="130" />
        <line x1="83" y1="85" x2="59" y2="77" />
        <polygon points="104,48 85,34 92,12 116,12 123,34" />
        <polygon points="146,79 153,57 177,57 184,79 165,93" />
        <polygon points="130,127 154,127 161,150 142,164 123,150" />
        <polygon points="78,127 85,150 66,164 47,150 54,127" />
        <polygon points="62,79 43,93 24,79 31,57 55,57" />
      </g>
      <circle cx="104" cy="92" r="66" fill="none" stroke="#0b1430" strokeOpacity=".35" strokeWidth="2" />
      <ellipse cx="82" cy="62" rx="20" ry="10" transform="rotate(-35 82 62)" fill="#fff" opacity=".55" />
      <path d="M150 40 C 175 60, 182 100, 166 130" fill="none" stroke="#8ee53f" strokeWidth="4" strokeLinecap="round" filter="url(#sb-glow)" />
    </svg>
  );
}

const MEDAL: Record<1 | 2 | 3, { a: string; b: string; c: string; ring: string }> = {
  1: { a: '#fde68a', b: '#f59e0b', c: '#92400e', ring: '#fbbf24' },
  2: { a: '#f1f5f9', b: '#94a3b8', c: '#334155', ring: '#cbd5e1' },
  3: { a: '#fdba74', b: '#c2410c', c: '#7c2d12', ring: '#fb923c' },
};

/** Rang entouré de lauriers (carte « Mes classements »). */
export function LaurelRank({ rank, size = 56 }: { rank: number; size?: number }) {
  const m = rank >= 1 && rank <= 3 ? MEDAL[rank as 1 | 2 | 3] : null;
  const col = m ? m.ring : '#8ee53f';
  const leaves = [0, 1, 2, 3, 4, 5];
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 60 60" className="absolute inset-0" aria-hidden>
        {[0, 1].map((side) => (
          <g key={side} transform={side === 1 ? 'translate(60 0) scale(-1 1)' : undefined} fill={col}>
            {leaves.map((i) => {
              // feuilles le long de l'arc gauche, du haut (130°) vers le bas (255°)
              const deg = 130 + i * 25;
              const a = (deg * Math.PI) / 180;
              const x = 30 + Math.cos(a) * 22;
              const y = 30 - Math.sin(a) * 22;
              return <ellipse key={i} cx={x} cy={y} rx="2.4" ry="5.4" transform={`rotate(${-deg + 25} ${x} ${y})`} opacity={0.65 + i * 0.06} />;
            })}
          </g>
        ))}
      </svg>
      <span
        className="font-display relative flex items-center justify-center rounded-full font-extrabold leading-none"
        style={{
          width: size * 0.58,
          height: size * 0.58,
          fontSize: size * 0.44,
          color: m ? m.ring : 'var(--accent-ink)',
          background: 'radial-gradient(circle at 35% 30%, rgba(255,255,255,.14), rgba(0,0,0,.28))',
          textShadow: m ? `0 0 12px ${m.b}` : '0 0 12px rgba(142,229,63,.6)',
        }}
      >
        {rank}
      </span>
    </span>
  );
}

/** Blason couronné avec le rang (podium). */
export function ShieldRank({ rank, size = 64 }: { rank: 1 | 2 | 3; size?: number }) {
  const m = MEDAL[rank];
  const id = `sr${rank}`;
  return (
    <svg width={size} height={size * 1.25} viewBox="0 0 64 80" aria-hidden className="drop-shadow-[0_8px_18px_rgba(0,0,0,0.5)]">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.a} />
          <stop offset=".55" stopColor={m.b} />
          <stop offset="1" stopColor={m.c} />
        </linearGradient>
        <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={rank === 2 ? '#3b4a6b' : m.b} />
          <stop offset="1" stopColor={rank === 2 ? '#1a2442' : m.c} />
        </linearGradient>
      </defs>
      <path d="M18 18 22 6l6 8 4-11 4 11 6-8 4 12z" fill={`url(#${id})`} stroke={m.c} strokeWidth=".8" />
      <circle cx="22" cy="6" r="2" fill={m.a} />
      <circle cx="32" cy="3" r="2" fill={m.a} />
      <circle cx="42" cy="6" r="2" fill={m.a} />
      <path d="M32 18 56 25v19c0 15-10 25-24 31C18 69 8 59 8 44V25z" fill={`url(#${id})`} />
      <path d="M32 23 51 29v15c0 12-8 20-19 25-11-5-19-13-19-25V29z" fill={`url(#${id}i)`} />
      <path d="M32 18 56 25v19c0 15-10 25-24 31C18 69 8 59 8 44V25z" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" />
      <text x="32" y="56" textAnchor="middle" fontFamily="Barlow Condensed, sans-serif" fontWeight="800" fontSize="26" fill="#fff" stroke={m.c} strokeWidth=".6">
        {rank}
      </text>
    </svg>
  );
}

/** Silhouette d'avatar dans un cercle. */
export function PersonAvatar({ size = 40 }: { size?: number }) {
  return (
    <span className="flex shrink-0 items-end justify-center overflow-hidden rounded-full border border-line bg-gradient-to-b from-card-3 to-card-2" style={{ width: size, height: size }}>
      <svg width={size * 0.78} height={size * 0.78} viewBox="0 0 24 24" fill="currentColor" className="text-muted/80" aria-hidden>
        <circle cx="12" cy="8.5" r="4.4" />
        <path d="M3 24c0-5.2 4-8.6 9-8.6s9 3.4 9 8.6z" />
      </svg>
    </span>
  );
}

export type PodiumEntry = { name: string; points: number; rank: 1 | 2 | 3 };

/** Podium des trois premiers. */
export function Podium({ entries }: { entries: PodiumEntry[] }) {
  const order: (1 | 2 | 3)[] = [2, 1, 3];
  const ptsColor = { 1: 'text-gold', 2: 'text-info', 3: 'text-warn' } as const;
  return (
    <div className="relative mx-auto grid max-w-md grid-cols-[1fr_1.25fr_1fr] items-end gap-2 px-2 pb-5">
      <span className="podium-ring" aria-hidden />
      {order.map((r) => {
        const e = entries.find((x) => x.rank === r);
        if (!e) return <div key={r} />;
        const first = r === 1;
        return (
          <div key={r} className="relative flex min-w-0 flex-col items-center animate-rise" style={{ animationDelay: `${r * 90}ms` }}>
            <ShieldRank rank={r} size={first ? 78 : 58} />
            <div className={cx('podium-step mt-2 flex w-full flex-col items-center rounded-t-2xl px-1 text-center text-white', first ? 'pt-3 pb-8' : 'pt-2 pb-4')}>
              <span className={cx('font-display w-full truncate font-bold', first ? 'text-xl' : 'text-lg')}>{e.name}</span>
              <span className="text-sm">
                <b className={cx('font-display tabular text-lg', ptsColor[r])}>{e.points}</b> <span className="text-white/60">pts</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
