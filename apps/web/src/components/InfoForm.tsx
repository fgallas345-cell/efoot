import { useState } from 'react';
import { FORMATS, FORMAT_LABELS, type Format, type Visibility } from '@efoot/engine';
import { Camera, Globe, GitFork, Layers, ListOrdered, Lock, Network, type LucideIcon } from 'lucide-react';
import { Api } from '../lib/api';
import { imageToDataUrl } from '../lib/image';
import { useAuth } from '../lib/auth';
import { Button, Field, Input, cx } from './ui';

export interface InfoValues {
  name: string;
  season: string;
  visibility: Visibility;
  format: Format;
  logoUrl: string | null;
}

const FORMAT_HELP: Record<Format, string> = {
  league: 'Tous contre tous, aller simple ou aller-retour, classement à points.',
  knockout: 'Tableau à élimination de 4 à 64 joueurs, exempts automatiques, petite finale en option.',
  groups_knockout: 'Groupes, puis les meilleurs de chaque groupe jouent un tableau final.',
  league_playoff: 'Championnat, puis les premiers jouent des play-offs.',
};

const FORMAT_ICONS: Record<Format, LucideIcon> = { league: ListOrdered, knockout: Network, groups_knockout: Layers, league_playoff: GitFork };

export function InfoForm({
  initial,
  submitLabel,
  onSubmit,
  formatLocked,
}: {
  initial: InfoValues;
  submitLabel: string;
  onSubmit: (v: InfoValues) => Promise<void>;
  formatLocked?: boolean;
}) {
  const { run } = useAuth();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    setUploading(true);
    const dataUrl = await imageToDataUrl(file, 256).catch(() => null);
    if (dataUrl) {
      const r = await run(() => Api.upload(dataUrl));
      if (r) setV((x) => ({ ...x, logoUrl: r.url }));
    }
    setUploading(false);
  };

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit(v);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Nom de la compétition" htmlFor="name">
        <Input id="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={60} required placeholder="Ex. Ligue du quartier" />
      </Field>
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <Field label="Saison (facultatif)" htmlFor="season">
          <Input id="season" value={v.season} onChange={(e) => setV({ ...v, season: e.target.value })} maxLength={30} placeholder="2026-2027" />
        </Field>
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          {v.logoUrl ? <img src={v.logoUrl} alt="Logo" className="h-12 w-12 rounded-2xl object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-dashed border-line text-muted">{uploading ? '…' : <Camera size={20} />}</span>}
          <span className="text-sm font-semibold">Logo</span>
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Visibilité</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['private', 'public'] as const).map((vis) => (
            <button
              type="button"
              key={vis}
              onClick={() => setV({ ...v, visibility: vis })}
              aria-pressed={v.visibility === vis}
              className={cx('rounded-2xl border-2 p-3.5 text-left text-sm transition', v.visibility === vis ? 'border-accent bg-accent-soft' : 'border-line bg-card-2')}
            >
              <span className="mb-1 flex items-center gap-2 font-bold">
                {vis === 'private' ? <Lock size={16} /> : <Globe size={16} />}
                {vis === 'private' ? 'Privée' : 'Publique par lien'}
              </span>
              <span className="text-xs text-muted">{vis === 'private' ? 'Seuls les participants la voient.' : 'Toute personne avec le lien peut consulter.'}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={formatLocked}>
        <legend className="mb-1.5 text-sm font-semibold">Format</legend>
        <div className="grid gap-2">
          {FORMATS.map((f) => {
            const Icon = FORMAT_ICONS[f];
            const on = v.format === f;
            return (
            <button
              type="button"
              key={f}
              onClick={() => setV({ ...v, format: f })}
              aria-pressed={on}
              className={cx('flex items-center gap-3.5 rounded-2xl border-2 p-3.5 text-left transition disabled:opacity-60', on ? 'border-accent bg-accent-soft' : 'border-line bg-card-2 hover:border-accent/40')}
            >
              <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl', on ? 'bg-accent text-accent-fg' : 'bg-card-3 text-muted')}>
                <Icon size={24} />
              </span>
              <span>
                <span className="font-display block text-lg leading-tight font-bold uppercase">{FORMAT_LABELS[f]}</span>
                <span className="text-xs text-muted">{FORMAT_HELP[f]}</span>
              </span>
            </button>
            );
          })}
        </div>
      </fieldset>

      <Button type="submit" size="lg" className="w-full" loading={busy} disabled={v.name.trim().length < 2}>
        {submitLabel}
      </Button>
    </form>
  );
}
