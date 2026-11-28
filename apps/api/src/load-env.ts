/** Node uniquement : charge le `.env` de la racine du dépôt (à importer avant tout autre module). */
import { config } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(API_ROOT, '../..');

config({ path: path.join(REPO_ROOT, '.env') });
