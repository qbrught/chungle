// Copy the shared parser module into the submit-result Edge Function.
// games.ts has no imports, so the same bytes run in Next.js and in Deno.
// Run after every parser change: npm run sync:games
import { copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src/lib/games.ts');
const targets = ['supabase/functions/submit-result/games.ts'];

for (const t of targets) {
  const dest = join(root, t);
  copyFileSync(src, dest);
  if (!readFileSync(src).equals(readFileSync(dest))) {
    console.error(`Copy to ${t} does not match`);
    process.exit(1);
  }
  console.log(`synced src/lib/games.ts -> ${t}`);
}
