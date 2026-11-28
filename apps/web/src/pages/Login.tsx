import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Dices, ShieldCheck, Trophy, UserRound } from 'lucide-react';
import { Api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, Input } from '../components/ui';
import { PhoneInput, getDefaultCountry, saveCountry } from '../components/PhoneInput';
import { Brand } from '../components/Layout';

const FEATURES = [
  { icon: Dices, label: 'Tirage au sort automatique' },
  { icon: CalendarCheck, label: 'Calendrier qui respecte vos horaires' },
  { icon: Trophy, label: 'Classements et tableau en direct' },
];

export default function Login() {
  const { token, setSession } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from ?? '/';
  const [country, setCountry] = useState(getDefaultCountry);
  const [phone, setPhone] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [needPseudo, setNeedPseudo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token) return <Navigate to={from} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await Api.login(phone, country, needPseudo ? pseudo : undefined);
      saveCountry(country);
      if (r.needPseudo) {
        setNeedPseudo(true);
        return;
      }
      setSession(r.token!, r.user);
      nav(from, { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-6 pb-8">
      <Brand size={34} />

      <section className="hero mt-6 rounded-[2rem] px-6 pt-8 pb-7">
        <div className="pitch-lines" />
        <img src="/icons/logo-mark.svg" alt="" width={84} height={84} className="absolute -top-3 -right-3 rotate-12 opacity-90" />
        <p className="hero-muted text-xs font-bold tracking-[0.2em] uppercase">Compétitions entre amis</p>
        <h1 className="font-display mt-2 text-[2.6rem] leading-[0.95] font-extrabold uppercase italic">
          Organise.
          <br />
          Joue.
          <br />
          <span className="text-gradient">Soulève la coupe.</span>
        </h1>
        <ul className="mt-6 space-y-2.5">
          {FEATURES.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-3 text-sm font-medium">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-accent">
                <Icon size={17} />
              </span>
              {label}
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={submit} className="-mt-4 space-y-4 rounded-[2rem] border border-line bg-card p-5 shadow-card">
        <Field label="Ton numéro de téléphone" htmlFor="phone" error={!needPseudo ? error : null}>
          <PhoneInput id="phone" country={country} onCountry={setCountry} value={phone} onChange={setPhone} autoFocus />
        </Field>
        {needPseudo && (
          <Field label="Choisis ton pseudo" htmlFor="pseudo" hint="Nouveau numéro : on crée ton compte." error={error}>
            <div className="relative">
              <UserRound size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
              <Input id="pseudo" value={pseudo} onChange={(e) => setPseudo(e.target.value)} maxLength={30} autoFocus autoComplete="nickname" className="pl-10" />
            </div>
          </Field>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy} iconRight={ArrowRight} disabled={phone.trim().length < 6 || (needPseudo && pseudo.trim().length < 2)}>
          Entrer
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <ShieldCheck size={14} /> Pas de code SMS, pas de mot de passe
        </p>
      </form>

      <p className="mt-auto pt-8 text-center text-xs text-muted">
        En continuant, tu acceptes les{' '}
        <Link to="/privacy" className="underline">
          conditions et la politique de confidentialité
        </Link>
        .<br />
        Application non affiliée à Konami.
      </p>
    </div>
  );
}
