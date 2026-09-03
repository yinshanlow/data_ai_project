/** `npm run seed`, (re)creates the demo scenario. `npm run seed:clear` removes it. */
import { seedScenario, clearSeed } from '../lib/seed.ts';

if (process.argv.includes('--clear')) clearSeed();
else {
  clearSeed();
  seedScenario();
}
