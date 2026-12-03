import { createApp } from './http';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { competitionRoutes } from './routes/competitions';
import { matchRoutes } from './routes/matches';
import { meRoutes } from './routes/me';
import { miscRoutes } from './routes/misc';

/** Toutes les routes de l'API, partagées entre le serveur Node (dev) et l'Edge Function Supabase. */
export function buildApi() {
  const { app, handle } = createApp();
  authRoutes(app);
  competitionRoutes(app);
  matchRoutes(app);
  meRoutes(app);
  miscRoutes(app);
  adminRoutes(app);
  return handle;
}
