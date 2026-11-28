import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserDTO } from '@efoot/engine';
import { Api, ApiError, tokenStore } from './api';
import { KeyRound, LockOpen, ShieldCheck } from 'lucide-react';
import { Button, Field, Input, Modal } from '../components/ui';
import { useToast } from '../components/toast';

interface AuthCtx {
  token: string | null;
  user: UserDTO | null;
  loading: boolean;
  setSession: (token: string, user?: UserDTO) => void;
  logout: () => void;
  /** Exécute une action d'organisateur : demande le code si besoin, et une confirmation si le serveur l'exige. */
  run: <T>(fn: (force: boolean) => Promise<T>) => Promise<T | undefined>;
  askPin: () => Promise<boolean>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider manquant');
  return c;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const token = useSyncExternalStore(tokenStore.subscribe, tokenStore.get, () => null);
  const me = useQuery({ queryKey: ['me', token], queryFn: Api.me, enabled: !!token, staleTime: 60_000, retry: 1 });

  const setSession = useCallback(
    (t: string, user?: UserDTO) => {
      tokenStore.set(t);
      if (user) qc.setQueryData(['me', t], user);
    },
    [qc],
  );

  const logout = useCallback(() => {
    tokenStore.set(null);
    qc.clear();
  }, [qc]);

  // ---- Dialogue du code organisateur
  const [pinMode, setPinMode] = useState<'verify' | 'setup' | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const askPin = useCallback((mode?: 'verify' | 'setup') => {
    const user = qc.getQueryData<UserDTO>(['me', tokenStore.get()]);
    setPinMode(mode ?? (user?.hasPin ? 'verify' : 'setup'));
    return new Promise<boolean>((res) => (resolver.current = res));
  }, [qc]);
  const closePin = (ok: boolean) => {
    setPinMode(null);
    resolver.current?.(ok);
    resolver.current = null;
  };

  const run = useCallback(
    async <T,>(fn: (force: boolean) => Promise<T>): Promise<T | undefined> => {
      let force = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          return await fn(force);
        } catch (e) {
          if (e instanceof ApiError && (e.code === 'pin_required' || e.code === 'pin_setup_required')) {
            const ok = await askPin(e.code === 'pin_setup_required' ? 'setup' : 'verify');
            if (!ok) return undefined;
            continue;
          }
          if (e instanceof ApiError && e.code === 'needs_confirmation' && !force) {
            if (!window.confirm(e.message)) return undefined;
            force = true;
            continue;
          }
          toast.error((e as Error).message);
          return undefined;
        }
      }
      return undefined;
    },
    [askPin, toast],
  );

  const value: AuthCtx = {
    token,
    user: token ? (me.data ?? null) : null,
    loading: !!token && me.isLoading,
    setSession,
    logout,
    run,
    askPin: () => askPin(),
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <PinDialog mode={pinMode} onDone={closePin} onSession={setSession} />
    </Ctx.Provider>
  );
}

function PinDialog({ mode, onDone, onSession }: { mode: 'verify' | 'setup' | null; onDone: (ok: boolean) => void; onSession: (t: string, u: UserDTO) => void }) {
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPin('');
    setPin2('');
    setError(null);
  }, [mode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'setup' && pin !== pin2) return setError('Les deux codes ne correspondent pas.');
    setBusy(true);
    try {
      const r = mode === 'setup' ? await Api.setPin(pin) : await Api.verifyPin(pin);
      onSession(r.token, r.user);
      onDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!mode} onClose={() => onDone(false)} title={mode === 'setup' ? 'Code organisateur' : 'Déverrouiller'} icon={mode === 'setup' ? ShieldCheck : KeyRound}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">
          {mode === 'setup'
            ? 'Ce code protège vos compétitions : sans lui, personne ne peut modifier les résultats, même avec votre numéro.'
            : 'Saisissez votre code pour gérer vos compétitions. Il reste actif quelques heures sur cet appareil.'}
        </p>
        <Field label="Code (4 à 6 chiffres)" htmlFor="pin" error={error}>
          <Input
            id="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{4,6}"
            maxLength={6}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            className="text-center text-2xl tracking-[0.5em]"
          />
        </Field>
        {mode === 'setup' && (
          <Field label="Confirmer le code" htmlFor="pin2">
            <Input
              id="pin2"
              inputMode="numeric"
              maxLength={6}
              value={pin2}
              onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
              className="text-center text-2xl tracking-[0.5em]"
            />
          </Field>
        )}
        <Button type="submit" size="lg" className="w-full" icon={mode === 'setup' ? ShieldCheck : LockOpen} loading={busy} disabled={pin.length < 4}>
          {mode === 'setup' ? 'Créer le code' : 'Déverrouiller'}
        </Button>
      </form>
    </Modal>
  );
}
