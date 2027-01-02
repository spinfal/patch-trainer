// lists games whose live version isn't the tested one. usage: npm run outdated
import { readFileSync } from 'node:fs';
import { live } from '../extension/menus.js';

const { games } = JSON.parse(readFileSync(new URL('../menus/games.json', import.meta.url), 'utf8'));
const results = await Promise.all(games.map(async ({ key, path, id, tested }) => {
  try {
    const now = await live(path);
    if (!now?.id || !now.version) return { key, tested, error: 'no game data on the play page' };
    if (now.id !== id) return { key, tested, live: now.version, error: `game id changed to ${now.id}` };
    return now.version === tested ? null : { key, tested, live: now.version };
  } catch (err) {
    return { key, tested, error: String(err) };
  }
}));
console.log(JSON.stringify(results.filter(Boolean), null, 2));
