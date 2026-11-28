import { useState } from 'react';
import { TIEBREAKER_LABELS, TIEBREAKERS, WEEKDAY_LABELS, type CompetitionSettings, type Format, type Tiebreaker } from '@efoot/engine';
import { ArrowDown, ArrowUp, CalendarDays, Clock, Flag, ListOrdered, Plus, Save, Swords, X, type LucideIcon } from 'lucide-react';
import { Button, Card, Field, IconBox, Input, Select, Toggle, cx } from './ui';

const TIMEZONES = [
  'Africa/Abidjan',
  'Africa/Dakar',
  'Africa/Bamako',
  'Africa/Ouagadougou',
  'Africa/Conakry',
  'Africa/Lome',
  'Africa/Porto-Novo',
  'Africa/Niamey',
  'Africa/Douala',
  'Africa/Libreville',
  'Africa/Brazzaville',
  'Africa/Kinshasa',
  'Africa/Lagos',
  'Africa/Casablanca',
  'Africa/Algiers',
  'Africa/Tunis',
  'Europe/Paris',
  'Europe/Brussels',
  'Europe/London',
  'America/Montreal',
  'UTC',
];

function Num({ label, value, onChange, min = 0, max = 999, suffix, hint }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; suffix?: string; hint?: string }) {
  const id = label.replace(/\W+/g, '-');
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex items-center gap-2">
        <Input id={id} type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
        {suffix && <span className="shrink-0 text-sm text-muted">{suffix}</span>}
      </div>
    </Field>
  );
}

function Section({ title, children, icon }: { title: string; children: React.ReactNode; icon: LucideIcon }) {
  return (
    <Card className="space-y-4 p-5">
      <h3 className="font-display flex items-center gap-2.5 text-xl font-bold uppercase">
        <IconBox icon={icon} size={34} />
        {title}
      </h3>
      {children}
    </Card>
  );
}

/**
 * Règles et horaires. `locked` = compétition publiée : la structure du tirage n'est plus modifiable.
 */
export function RulesForm({
  initial,
  format,
  locked,
  submitLabel,
  onSubmit,
}: {
  initial: CompetitionSettings;
  format: Format;
  locked?: boolean;
  submitLabel: string;
  onSubmit: (s: CompetitionSettings) => Promise<void>;
}) {
  const [s, setS] = useState<CompetitionSettings>(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof CompetitionSettings>(k: K, v: CompetitionSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const hasLeague = format !== 'knockout';
  const hasKo = format !== 'league';
  const gapIsDays = s.minGapMinutes >= 1440 && s.minGapMinutes % 1440 === 0;

  const moveTb = (i: number, d: -1 | 1) => {
    const t = s.tiebreakers.slice();
    const j = i + d;
    if (j < 0 || j >= t.length) return;
    [t[i], t[j]] = [t[j], t[i]];
    set('tiebreakers', t);
  };
  const toggleTb = (tb: Tiebreaker) =>
    set('tiebreakers', s.tiebreakers.includes(tb) ? s.tiebreakers.filter((x) => x !== tb) : [...s.tiebreakers, tb]);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit(s);
        } finally {
          setBusy(false);
        }
      }}
    >
      {hasLeague && (
        <Section title="Points" icon={ListOrdered}>
          <div className="grid grid-cols-3 gap-3">
            <Num label="Victoire" value={s.points.win} onChange={(n) => set('points', { ...s.points, win: n })} max={10} />
            <Num label="Nul" value={s.points.draw} onChange={(n) => set('points', { ...s.points, draw: n })} max={10} />
            <Num label="Défaite" value={s.points.loss} onChange={(n) => set('points', { ...s.points, loss: n })} max={10} />
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Critères de départage (dans l'ordre)</p>
            <ol className="space-y-1.5">
              {s.tiebreakers.map((tb, i) => (
                <li key={tb} className="flex items-center gap-2 rounded-2xl border border-line bg-card-2 py-1 pr-1 pl-3 text-sm">
                  <span className="font-display w-5 text-lg font-extrabold text-accent-ink">{i + 1}</span>
                  <span className="flex-1">{TIEBREAKER_LABELS[tb]}</span>
                  <button type="button" className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-card disabled:opacity-30" onClick={() => moveTb(i, -1)} aria-label="Monter" disabled={i === 0}>
                    <ArrowUp size={16} />
                  </button>
                  <button type="button" className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-card disabled:opacity-30" onClick={() => moveTb(i, 1)} aria-label="Descendre" disabled={i === s.tiebreakers.length - 1}>
                    <ArrowDown size={16} />
                  </button>
                  {s.tiebreakers.length > 1 && (
                    <button type="button" className="flex h-9 w-9 items-center justify-center rounded-xl text-danger hover:bg-card" onClick={() => toggleTb(tb)} aria-label="Retirer">
                      <X size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TIEBREAKERS.filter((t) => !s.tiebreakers.includes(t)).map((t) => (
                <button type="button" key={t} onClick={() => toggleTb(t)} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-line px-3 text-xs font-semibold text-muted hover:border-accent hover:text-fg">
                  <Plus size={13} /> {TIEBREAKER_LABELS[t]}
                </button>
              ))}
            </div>
          </div>
        </Section>
      )}

      <Section title="Matchs" icon={Swords}>
        <div className="grid grid-cols-2 gap-3">
          <Num label="Durée de jeu" value={s.matchMinutes} onChange={(n) => set('matchMinutes', n)} min={1} max={180} suffix="min" />
          <Num label="Durée d'un créneau" value={s.slotMinutes} onChange={(n) => set('slotMinutes', n)} min={5} max={360} suffix="min" hint="Temps réservé par match" />
        </div>
        <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
          {hasLeague && (
            <Field label="Matchs de championnat / groupes" htmlFor="legs">
              <Select id="legs" value={s.leagueLegs} onChange={(e) => set('leagueLegs', Number(e.target.value) as 1 | 2)}>
                <option value={1}>Aller simple</option>
                <option value={2}>Aller-retour</option>
              </Select>
            </Field>
          )}
          {format === 'groups_knockout' && (
            <div className="grid grid-cols-2 gap-3">
              <Num label="Joueurs par groupe" value={s.groupSize} onChange={(n) => set('groupSize', n)} min={2} max={16} />
              <Num label="Qualifiés par groupe" value={s.qualifiersPerGroup} onChange={(n) => set('qualifiersPerGroup', n)} min={1} max={8} />
            </div>
          )}
          {format === 'league_playoff' && <Num label="Qualifiés pour les play-offs" value={s.playoffQualifiers} onChange={(n) => set('playoffQualifiers', n)} min={2} max={64} />}
          {hasKo && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tours à élimination" htmlFor="ko">
                  <Select id="ko" value={s.knockoutLegs} onChange={(e) => set('knockoutLegs', Number(e.target.value) as 1 | 2)}>
                    <option value={1}>Match unique</option>
                    <option value={2}>Aller-retour</option>
                  </Select>
                </Field>
                <Field label="Finale" htmlFor="final">
                  <Select id="final" value={s.finalLegs} onChange={(e) => set('finalLegs', Number(e.target.value) as 1 | 2)}>
                    <option value={1}>Match unique</option>
                    <option value={2}>Aller-retour</option>
                  </Select>
                </Field>
              </div>
              <Toggle label="Petite finale" description="Match pour la 3e place" checked={s.thirdPlace} onChange={(v) => set('thirdPlace', v)} />
            </>
          )}
        </fieldset>
        {hasKo && <Toggle label="Prolongations" description="En cas d'égalité sur un match décisif, avant les tirs au but" checked={s.extraTime} onChange={(v) => set('extraTime', v)} />}
      </Section>

      <Section title="Jours et heures de jeu" icon={CalendarDays}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date de début" htmlFor="start">
            <Input id="start" type="date" value={s.startDate} onChange={(e) => set('startDate', e.target.value)} required />
          </Field>
          <Field label="Fin souhaitée" htmlFor="deadline" hint="Facultatif">
            <Input id="deadline" type="date" value={s.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || null)} />
          </Field>
        </div>
        <Field label="Fuseau horaire de la compétition" htmlFor="tz" hint="Les joueurs voient les heures dans le fuseau de leur téléphone.">
          <Select id="tz" value={s.timezone} onChange={(e) => set('timezone', e.target.value)}>
            {Array.from(new Set([s.timezone, Intl.DateTimeFormat().resolvedOptions().timeZone, ...TIMEZONES])).map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
        </Field>
        <div className="space-y-3">
          {s.availability.map((rule, i) => (
            <div key={i} className="space-y-3 rounded-2xl border border-line bg-card-2 p-3">
              <div className="flex flex-wrap gap-1" role="group" aria-label="Jours">
                {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                  const on = rule.days.includes(d);
                  return (
                    <button
                      type="button"
                      key={d}
                      aria-pressed={on}
                      onClick={() => {
                        const days = on ? rule.days.filter((x) => x !== d) : [...rule.days, d];
                        if (!days.length) return;
                        set('availability', s.availability.map((r, j) => (j === i ? { ...r, days } : r)));
                      }}
                      className={cx('min-h-9 min-w-11 rounded-xl border px-2 text-xs font-bold transition', on ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-card text-muted')}
                    >
                      {WEEKDAY_LABELS[d]}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <Input type="time" aria-label="Début" value={rule.start} onChange={(e) => set('availability', s.availability.map((r, j) => (j === i ? { ...r, start: e.target.value } : r)))} />
                <Clock size={16} className="shrink-0 text-muted" />
                <Input type="time" aria-label="Fin" value={rule.end} onChange={(e) => set('availability', s.availability.map((r, j) => (j === i ? { ...r, end: e.target.value } : r)))} />
                {s.availability.length > 1 && (
                  <button type="button" aria-label="Supprimer la plage" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-danger hover:bg-card" onClick={() => set('availability', s.availability.filter((_, j) => j !== i))}>
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={() => set('availability', [...s.availability, { days: [0], start: '16:00', end: '22:00' }])}>
            Ajouter une plage horaire
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Intervalle minimum entre deux matchs d'un joueur" htmlFor="gap">
            <div className="flex gap-2">
              <Input
                id="gap"
                type="number"
                min={0}
                value={gapIsDays ? s.minGapMinutes / 1440 : s.minGapMinutes}
                onChange={(e) => set('minGapMinutes', (Number(e.target.value) || 0) * (gapIsDays ? 1440 : 1))}
              />
              <Select aria-label="Unité" value={gapIsDays ? 'd' : 'm'} onChange={(e) => set('minGapMinutes', e.target.value === 'd' ? 1440 : 30)} className="w-24">
                <option value="m">min</option>
                <option value="d">jour(s)</option>
              </Select>
            </div>
          </Field>
          <Num label="Maximum de matchs par joueur et par jour" value={s.maxPerDay} onChange={(n) => set('maxPerDay', n)} min={1} max={20} />
        </div>
        <Num label="Matchs joués en même temps" value={s.maxConcurrent} onChange={(n) => set('maxConcurrent', n)} min={0} max={100} hint="0 = illimité (utile si les joueurs partagent des consoles)" />
      </Section>

      <Section title="Forfaits et retards" icon={Flag}>
        <div className="grid grid-cols-2 gap-3">
          <Num label="Retard toléré" value={s.forfeitDelayMinutes} onChange={(n) => set('forfeitDelayMinutes', n)} max={1440} suffix="min" hint="Au-delà, forfait possible" />
          <Num label="Délai pour un match reporté" value={s.postponeHours} onChange={(n) => set('postponeHours', n)} min={1} max={720} suffix="h" />
          <Num label="Score d'un forfait : vainqueur" value={s.forfeitScore.winner} onChange={(n) => set('forfeitScore', { ...s.forfeitScore, winner: n })} max={20} />
          <Num label="Score d'un forfait : perdant" value={s.forfeitScore.loser} onChange={(n) => set('forfeitScore', { ...s.forfeitScore, loser: n })} max={20} />
        </div>
        <Num label="Alerte si aucun résultat après" value={s.resultTimeoutHours} onChange={(n) => set('resultTimeoutHours', n)} min={1} max={720} suffix="h" />
        <Toggle label="Forfait automatique" description="Si aucun résultat n'est saisi après ce délai" checked={s.autoForfeit} onChange={(v) => set('autoForfeit', v)} />
        {s.autoForfeit && (
          <Field label="Type de forfait automatique" htmlFor="aff">
            <Select id="aff" value={s.autoForfeitType} onChange={(e) => set('autoForfeitType', e.target.value as CompetitionSettings['autoForfeitType'])}>
              <option value="double">Double forfait (recommandé)</option>
              <option value="home">Forfait du joueur à domicile</option>
              <option value="away">Forfait du joueur à l'extérieur</option>
            </Select>
          </Field>
        )}
        <Field label="Si un joueur abandonne" htmlFor="wd">
          <Select id="wd" value={s.withdrawalPolicy} onChange={(e) => set('withdrawalPolicy', e.target.value as CompetitionSettings['withdrawalPolicy'])}>
            <option value="forfeit_remaining">Ses matchs restants sont perdus par forfait</option>
            <option value="void_if_under_half">Ses matchs sont annulés s'il a joué moins de la moitié</option>
          </Select>
        </Field>
      </Section>

      <Button type="submit" size="lg" className="w-full" icon={Save} loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
