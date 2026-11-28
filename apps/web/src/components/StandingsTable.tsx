import type { FormLetter, StandingsTableDTO } from '@efoot/engine';
import { Crest, cx } from './ui';

const formStyle: Record<FormLetter, string> = {
  W: 'bg-accent text-accent-fg',
  D: 'bg-card-3 text-muted',
  L: 'bg-danger text-white',
};
const formLabel: Record<FormLetter, string> = { W: 'V', D: 'N', L: 'D' };

export function FormDots({ form, size = 'sm' }: { form: FormLetter[]; size?: 'sm' | 'md' }) {
  return (
    <span className="inline-flex gap-1" aria-label={`Forme : ${form.map((f) => formLabel[f]).join(' ')}`}>
      {form.map((f, i) => (
        <span key={i} className={cx('inline-flex items-center justify-center rounded-md font-extrabold', size === 'sm' ? 'h-[18px] w-[18px] text-[10px]' : 'h-6 w-6 text-xs', formStyle[f])}>
          {formLabel[f]}
        </span>
      ))}
    </span>
  );
}

export function StandingsTable({
  table,
  names,
  me,
  withdrawn,
  zoneLabel,
  eliminatedLabel,
}: {
  table: StandingsTableDTO;
  names: Record<string, string>;
  me?: string | null;
  withdrawn?: Set<string>;
  zoneLabel: string;
  /** Légende de la zone sous les qualifiés (groupes, play-offs) ; absente en championnat simple. */
  eliminatedLabel?: string;
}) {
  const showOut = !!eliminatedLabel && table.qualifiers > 0 && table.rows.length > table.qualifiers;
  const num = 'px-1 text-center sm:px-1.5';
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-card">
      {table.groupLabel && (
        <div className="flex items-center gap-2 border-b border-line bg-card-2/60 px-4 py-2.5">
          <span className="font-display flex h-7 w-7 items-center justify-center rounded-lg bg-fg text-base font-extrabold text-bg">{table.groupLabel}</span>
          <span className="font-display text-lg font-bold uppercase">Groupe {table.groupLabel}</span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="text-[11px] font-bold tracking-wider text-muted uppercase">
              <th className="sticky left-0 z-10 bg-card py-2.5 pl-4 text-left" colSpan={2}>
                <span className="inline-block w-9">#</span>Joueur
              </th>
              <th className={num}><abbr title="Matchs joués" className="no-underline">J</abbr></th>
              <th className={num}><abbr title="Gagnés" className="no-underline">G</abbr></th>
              <th className={num}><abbr title="Nuls" className="no-underline">N</abbr></th>
              <th className={num}><abbr title="Perdus" className="no-underline">P</abbr></th>
              <th className={num}><abbr title="Buts pour" className="no-underline">BP</abbr></th>
              <th className={num}><abbr title="Buts contre" className="no-underline">BC</abbr></th>
              <th className={num}><abbr title="Différence de buts" className="no-underline">Diff</abbr></th>
              <th className="px-2 text-center sm:px-3"><abbr title="Points" className="no-underline">Pts</abbr></th>
              <th className="hidden pr-4 text-left sm:table-cell">Forme</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => {
              const q = r.rank <= table.qualifiers;
              const elim = showOut && !q;
              const out = withdrawn?.has(r.participantId);
              const name = names[r.participantId] ?? '?';
              return (
                <tr key={r.participantId} className={cx('border-t border-line/70', r.participantId === me && 'bg-accent-soft')}>
                  <td className={cx('sticky left-0 z-10 py-2.5 pr-2 pl-4', r.participantId === me ? 'bg-[color-mix(in_srgb,var(--accent)_13%,var(--card))]' : 'bg-card')} colSpan={2}>
                    <span className={cx('absolute top-2 bottom-2 left-0 w-1 rounded-r-full', q ? 'bg-accent' : elim ? 'bg-danger/70' : 'bg-transparent')} aria-hidden />
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cx(
                          'font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-base font-extrabold',
                          r.rank === 1 ? 'bg-gold-soft text-gold' : q ? 'bg-accent-soft text-accent-ink' : 'text-muted',
                        )}
                      >
                        {r.rank}
                      </span>
                      <Crest name={name} size={22} />
                      <span className="max-w-[5.5rem] truncate font-semibold sm:max-w-[9rem]">{name}</span>
                      {out && <span className="text-[10px] font-bold text-danger uppercase">retiré</span>}
                      {r.adjustment !== 0 && (
                        <span className="text-[10px] font-bold text-warn" title="Points retirés ou ajoutés par l'organisateur">
                          {r.adjustment > 0 ? '+' : ''}
                          {r.adjustment}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className={cx(num, 'text-muted')}>{r.played}</td>
                  <td className={cx(num, 'text-muted')}>{r.won}</td>
                  <td className={cx(num, 'text-muted')}>{r.drawn}</td>
                  <td className={cx(num, 'text-muted')}>{r.lost}</td>
                  <td className={cx(num, 'text-muted')}>{r.gf}</td>
                  <td className={cx(num, 'text-muted')}>{r.ga}</td>
                  <td className={cx(num, 'font-semibold', r.gd > 0 ? 'text-accent-ink' : r.gd < 0 ? 'text-danger' : 'text-muted')}>{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                  <td className="font-display px-2 text-center text-xl font-extrabold sm:px-3">{r.points}</td>
                  <td className="hidden pr-4 sm:table-cell">
                    <FormDots form={r.form} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {table.qualifiers > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-muted">
          <span className="flex items-center gap-2">
            <span className="inline-block h-3 w-1 rounded-full bg-accent" aria-hidden /> {zoneLabel}
          </span>
          {showOut && (
            <span className="flex items-center gap-2">
              <span className="inline-block h-3 w-1 rounded-full bg-danger/70" aria-hidden /> {eliminatedLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
