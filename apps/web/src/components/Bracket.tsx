import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Crown } from 'lucide-react';
import { BYE, NONE, roundName, type BracketState, type Entrant, type KoTie } from '@efoot/engine';
import { fmtDateTime } from '../lib/format';
import { Crest, TrophyCup, cx } from './ui';

/**
 * Tableau à élimination interactif : scores cumulés, tirs au but,
 * chemin d'un joueur surligné (toucher un nom).
 */
export function Bracket({ state, names, me }: { state: BracketState; names: Record<string, string>; me?: string | null }) {
  const [focus, setFocus] = useState<string | null>(me ?? null);
  const label = (e: Entrant) => (e === null ? 'À déterminer' : e === BYE ? 'Exempt' : e === NONE ? '—' : (names[e] ?? '?'));
  const isReal = (e: Entrant): e is string => e !== null && e !== BYE && e !== NONE;

  const Side = ({ e, score, pens, winner, decided }: { e: Entrant; score: number | null; pens: number | null; winner: boolean; decided: boolean }) => {
    const real = isReal(e);
    const focused = real && focus === e;
    return (
      <button
        type="button"
        disabled={!real}
        onClick={() => real && setFocus(focus === e ? null : e)}
        className={cx(
          'flex min-h-10 w-full items-center gap-2 px-2.5 text-left text-[13px] transition',
          decided && !winner && 'opacity-45',
          focused && 'bg-accent-soft',
        )}
      >
        {real ? <Crest name={label(e)} size={20} /> : <span className="h-[22px] w-5 rounded-md border border-dashed border-line" aria-hidden />}
        <span className={cx('flex-1 truncate', winner ? 'font-bold' : 'font-medium', !real && 'text-muted italic', focused && 'text-accent-ink')}>{label(e)}</span>
        <span className="font-display tabular shrink-0 text-base font-extrabold">
          {score ?? ''}
          {pens !== null && <sup className="ml-0.5 text-[10px] text-muted">({pens})</sup>}
        </span>
      </button>
    );
  };

  const TieBox = ({ t }: { t: KoTie }) => {
    const inPath = focus && (t.a === focus || t.b === focus);
    const first = t.matches.slice().sort((x, y) => x.leg - y.leg)[0];
    const link = first?.id ? `/m/${first.id}` : null;
    const isBye = t.a === BYE || t.b === BYE;
    return (
      <div className={cx('w-52 overflow-hidden rounded-2xl border bg-card shadow-card transition', inPath ? 'border-accent ring-2 ring-accent/30' : 'border-line', isBye && 'opacity-60')}>
        <Side e={t.a} score={t.aggA} pens={t.pensA} winner={t.decided && t.winner === t.a} decided={t.decided} />
        <div className="mx-2.5 border-t border-line/70" />
        <Side e={t.b} score={t.aggB} pens={t.pensB} winner={t.decided && t.winner === t.b} decided={t.decided} />
        {link && (
          <Link to={link} className="flex items-center justify-between border-t border-line/70 bg-card-2/60 px-2.5 py-1.5 text-[11px] font-semibold text-muted hover:text-accent-ink">
            <span>
              {t.legs === 2 ? 'Aller-retour · ' : ''}
              {t.decided ? 'Voir le match' : fmtDateTime(first?.scheduledAt ?? null)}
            </span>
            <ChevronRight size={13} />
          </Link>
        )}
      </div>
    );
  };

  const champ = isReal(state.champion) ? names[state.champion] : null;

  return (
    <div>
      <p className="mb-3 text-xs text-muted">Touche un joueur pour suivre son parcours.</p>
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4 pb-3">
        <div className="flex min-w-max gap-5">
          {state.rounds.map((ties, r) => (
            <div key={r} className="flex flex-col">
              <h3 className="font-display mb-3 rounded-full bg-card-2 px-3 py-1 text-center text-sm font-bold tracking-wide uppercase">{roundName(r, state.roundsCount)}</h3>
              <div className="flex flex-1 flex-col justify-around gap-4">
                {ties.map((t) => (
                  <TieBox key={t.tie} t={t} />
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-col justify-center">
            <div className={cx('hero w-44 rounded-3xl p-4 text-center', !champ && 'opacity-70')}>
              <div className="pitch-lines" />
              <TrophyCup size={52} className="mx-auto" />
              <p className="hero-muted mt-1 flex items-center justify-center gap-1 text-[11px] font-bold tracking-wider uppercase">
                <Crown size={12} /> Champion
              </p>
              <p className="font-display mt-1 truncate text-xl font-extrabold uppercase">{champ ?? '?'}</p>
            </div>
          </div>
        </div>
      </div>
      {state.thirdPlace && (
        <div className="mt-4">
          <h3 className="font-display mb-2 text-sm font-bold tracking-wide text-muted uppercase">Petite finale</h3>
          <TieBox t={state.thirdPlace} />
        </div>
      )}
    </div>
  );
}
