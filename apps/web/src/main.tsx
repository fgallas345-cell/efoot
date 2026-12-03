import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { del, get, set } from 'idb-keyval';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastProvider } from './components/toast';
import { Layout } from './components/Layout';
import { PageSkeleton } from './components/ui';
import { ApiError } from './lib/api';
import Login from './pages/Login';
import Home from './pages/Home';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/800-italic.css';
import './index.css';

const Calendar = lazy(() => import('./pages/Calendar'));
const Competitions = lazy(() => import('./pages/Competitions'));
const CompetitionPage = lazy(() => import('./pages/CompetitionPage'));
const Wizard = lazy(() => import('./pages/Wizard'));
const NewCompetition = lazy(() => import('./pages/NewCompetition'));
const MatchPage = lazy(() => import('./pages/MatchPage'));
const Organize = lazy(() => import('./pages/Organize'));
const Profile = lazy(() => import('./pages/Profile'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Admin = lazy(() => import('./pages/Admin'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      gcTime: 7 * 86400_000, // garde les données pour la consultation hors ligne
      retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
      networkMode: 'offlineFirst',
    },
    mutations: { networkMode: 'offlineFirst' },
  },
});

const persister = createAsyncStoragePersister({
  storage: {
    // IndexedDB peut rester bloqué (navigation privée, WebView) : on n'attend jamais plus d'1,5 s
    getItem: async (k) =>
      (await Promise.race([get(k).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 1500))])) ?? null,
    setItem: (k, v) => set(k, v).catch(() => {}),
    removeItem: (k) => del(k).catch(() => {}),
  },
  key: 'efoot-query-cache',
  throttleTime: 2000,
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { token, user, loading } = useAuth();
  const loc = useLocation();
  if (!token) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (loading && !user) return <PageSkeleton />;
  return <>{children}</>;
}

const guard = (el: React.ReactNode) => <RequireAuth>{el}</RequireAuth>;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * 86400_000, buster: 'v1' }}>
      <ToastProvider>
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<div className="p-4"><PageSkeleton /></div>}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route element={<Layout />}>
                  <Route index element={guard(<Home />)} />
                  <Route path="calendar" element={guard(<Calendar />)} />
                  <Route path="competitions" element={guard(<Competitions />)} />
                  <Route path="organize" element={guard(<Organize />)} />
                  <Route path="organize/new" element={guard(<NewCompetition />)} />
                  <Route path="c/:id/edit" element={guard(<Wizard />)} />
                  {/* Lien public : consultable sans compte */}
                  <Route path="c/:id" element={<CompetitionPage />} />
                  <Route path="m/:id" element={<MatchPage />} />
                  <Route path="profile" element={guard(<Profile />)} />
                  <Route path="notifications" element={guard(<Notifications />)} />
                  <Route path="privacy" element={<Privacy />} />
                  <Route path="admin" element={guard(<Admin />)} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
      </ToastProvider>
    </PersistQueryClientProvider>
  </StrictMode>,
);
