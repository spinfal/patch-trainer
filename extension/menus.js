// pulls the game list and menus from the repo, and hooks each menu into its own game's frame
const REPO = 'spinfal/patch-trainer';
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const KEY = /^[a-z0-9-]+$/;
const PATH = /^[\w.-]+\/[\w.-]+$/;

export const allowed = () => { try { chrome.userScripts.getScripts(); return true; } catch { return false; } };
export const saved = async () => (await chrome.storage.local.get('menus')).menus ?? { sha: '', games: [], code: {} };

async function get(url, options) {
  const res = await fetch(url, { cache: 'no-cache', credentials: 'omit', ...options });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

// reads everything from one commit, so the list and the menus always belong together
async function download() {
  const old = await saved();
  const head = await get(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { accept: 'application/vnd.github.sha' } });
  const sha = (await head.text()).trim();
  if (sha === old.sha) return old;
  const file = async path => (await get(`https://raw.githubusercontent.com/${REPO}/${sha}/menus/${path}`)).text();
  const games = JSON.parse(await file('games.json')).games.filter(g => KEY.test(g.key) && ID.test(g.id) && PATH.test(g.path));
  const names = ['core', ...games.map(g => `games/${g.key}`)];
  const code = Object.fromEntries(await Promise.all(names.map(async name => [name, await file(`${name}.js`)])));
  const menus = { sha, games, code };
  await chrome.storage.local.set({ menus });
  return menus;
}

async function register({ games, code }) {
  if (!allowed()) return;
  await chrome.userScripts.unregister();
  if (!games.length) return;
  await chrome.userScripts.register(games.map(game => ({
    id: game.key,
    matches: [`https://${game.id.replaceAll('-', '')}-production.patchusercontent.com/*`],
    js: [{ code: code.core }, { code: code[`games/${game.key}`] }],
    world: 'MAIN',
    runAt: 'document_start',
    allFrames: true,
  })));
}

// falls back to the last downloaded copy when github can't be reached
export async function sync() {
  return navigator.locks.request('sync', async () => {
    let menus, error = null;
    try { menus = await download(); } catch (err) { error = err; menus = await saved(); }
    await register(menus);
    return { ...menus, error };
  });
}

// what patch is serving right now for owner/slug, read from its play page
export async function live(path) {
  const html = await (await get(`https://patch.gg/play/${path}`)).text();
  const data = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)/g)].map(m => JSON.parse(m[1])).join('');
  const at = data.indexOf('"player":{"id"');
  if (at < 0) return null;
  const field = name => data.slice(at).match(new RegExp(`"${name}":"([^"]*)"`))?.[1] ?? '';
  return { id: field('id'), name: field('name'), version: field('version') };
}

// opens a filled-in request on github. nothing is sent until the person submits it there.
export async function request(path) {
  if (!PATH.test(path)) return;
  const info = await live(path).catch(() => null);
  const query = new URLSearchParams({
    template: 'menu-request.yml',
    title: `menu request: ${info?.name || path}`,
    game: `https://patch.gg/play/${path}`,
    id: info?.id || 'unknown',
    version: info?.version || 'unknown',
  });
  await chrome.tabs.create({ url: `https://github.com/${REPO}/issues/new?${query}` });
}
