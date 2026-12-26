// runs a menu against the live game. usage: npm run check -- <key> [--shot file.png] [--eval "js"] [--wait seconds]
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values, positionals: [key] } = parseArgs({
  allowPositionals: true,
  options: { shot: { type: 'string' }, eval: { type: 'string' }, wait: { type: 'string', default: '90' } },
});
const read = path => readFileSync(new URL(`../menus/${path}`, import.meta.url), 'utf8');
const game = JSON.parse(read('games.json')).games.find(g => g.key === key);
if (!game) { console.error(`no game with key "${key}" in menus/games.json`); process.exit(1); }

const origin = `https://${game.id.replaceAll('-', '')}-production.patchusercontent.com`;
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
await page.addInitScript(`if (location.origin === ${JSON.stringify(origin)}) { ${read('core.js')}\n${read(`games/${key}.js`)} }`);
await page.goto(`https://patch.gg/play/${game.path}`, { waitUntil: 'domcontentloaded', timeout: 60000 });

const result = { game: key, hooked: false, ready: false, missing: [], errors };
const frame = () => page.frames().find(f => f.url().startsWith(origin));
const end = Date.now() + values.wait * 1000;
while (Date.now() < end && !result.ready) {
  await page.waitForTimeout(1000);
  const state = await frame()?.evaluate(() => ({
    hooked: !!window.__PT?.menu, ready: !!window.__PT?.menu?.ready(), missing: window.__PT?.missing ?? [],
  })).catch(() => null);
  Object.assign(result, state);
}
if (result.hooked && values.eval) {
  result.eval = await frame().evaluate(values.eval).catch(e => String(e));
}
if (result.hooked && values.shot) {
  await frame().locator('button.opener').evaluate(b => b.click());
  await frame().locator('.panel').waitFor();
  await page.waitForTimeout(4000); // software rendering is slow to repaint
  await page.screenshot({ path: values.shot, timeout: 60000 });
}
await browser.close();
console.log(JSON.stringify(result, null, 2));
process.exit(result.hooked && result.ready && !result.missing.length ? 0 : 1);
