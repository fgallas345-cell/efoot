/**
 * Compile l'API (routes + moteur + dépendances) en un seul fichier pour l'Edge Function Supabase :
 *   supabase/functions/api/index.js
 * Les modules Node intégrés restent des imports `node:` (pris en charge par Deno).
 */
import { build } from 'esbuild';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outfile = path.join(root, 'supabase/functions/api/index.js');

await build({
  entryPoints: [path.join(here, '../src/edge.ts')],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  minify: false,
  legalComments: 'none',
  // Les modules intégrés de Node sont fournis par Deno sous le préfixe node:
  external: [...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
  plugins: [
    {
      name: 'node-prefix',
      setup(b) {
        b.onResolve({ filter: new RegExp(`^(${builtinModules.join('|').replace(/\//g, '\\/')})$`) }, (args) => ({ path: `node:${args.path}`, external: true }));
      },
    },
  ],
  // Les dépendances CommonJS (web-push…) utilisent require() et les globales Node
  banner: {
    js: [
      '// Généré par apps/api/scripts/build-edge.mjs — ne pas modifier à la main.',
      "import { createRequire as __createRequire } from 'node:module';",
      "import { Buffer as __Buffer } from 'node:buffer';",
      "import __process from 'node:process';",
      "import { setImmediate as __setImmediate, clearImmediate as __clearImmediate } from 'node:timers';",
      'const require = __createRequire(import.meta.url);',
      'globalThis.global ??= globalThis;',
      'globalThis.Buffer ??= __Buffer;',
      'globalThis.process ??= __process;',
      'globalThis.setImmediate ??= __setImmediate;',
      'globalThis.clearImmediate ??= __clearImmediate;',
    ].join('\n'),
  },
  logLevel: 'info',
});
console.log(`✔ Edge Function compilée : ${path.relative(root, outfile)}`);
