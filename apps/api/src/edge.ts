/**
 * Point d'entrée de l'Edge Function Supabase `api`.
 * Compilé par `npm run build:edge` vers supabase/functions/api/index.js.
 */
import { buildApi } from './app';

const handle = buildApi();

Deno.serve((req: Request) => handle(req));

declare const Deno: { serve(h: (req: Request) => Response | Promise<Response>): unknown };
