import { allowed, live, request, saved, sync } from '../menus.js';

const $ = id => document.getElementById(id);
const make = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const here = tab?.url?.match(/^https:\/\/patch\.gg\/(?:play|games)\/([\w.-]+\/[\w.-]+)/)?.[1];
let cards = [];

function card(game) {
  const status = make('p', { textContent: `made for v${game.tested}` });
  live(game.path).then(now => {
    if (!now?.version) return;
    const same = now.version === game.tested;
    status.className = same ? 'ok' : 'stale';
    status.textContent = same ? `v${now.version}, tested` : `game is on v${now.version}, tested on v${game.tested}. some cheats may be off`;
  }).catch(() => {});
  return make('li', { className: here === game.path ? 'here' : '' },
    make('div', { className: 'top' }, make('strong', { textContent: game.name }),
      make('a', { textContent: 'play', href: `https://patch.gg/play/${game.path}`, target: '_blank' })),
    make('p', { textContent: `by ${game.path.split('/')[0]}` }),
    make('p', { textContent: game.features.join(', ') }),
    status);
}

function draw() {
  const q = $('search').value.trim().toLowerCase();
  const hits = cards.filter(c => c.text.includes(q)).map(c => c.node);
  $('list').replaceChildren(...hits.length ? hits : [make('li', { textContent: cards.length ? 'no supported game matches that' : 'no games loaded yet' })]);
}

function show({ sha, games }) {
  $('count').textContent = `${games.length} game${games.length === 1 ? '' : 's'}`;
  cards = games.map(game => ({ node: card(game), text: `${game.name} ${game.path}`.toLowerCase() }));
  $('request').hidden = !sha || !here || games.some(g => g.path === here);
  draw();
}

function note(...kids) {
  $('note').replaceChildren(...kids);
  $('note').hidden = false;
}

$('search').oninput = draw;
$('request').onclick = () => request(here);
const old = await saved();
show(old);
const now = await sync();
if (now.sha !== old.sha) show(now);
if (!allowed()) {
  note('menus are off. turn on "allow user scripts" for patch trainer, then open this again.',
    make('button', { textContent: 'open settings', onclick: () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` }) }));
} else if (now.error) note(now.sha ? 'couldn\'t check for new menus, using the saved ones.' : 'couldn\'t download the menus. check your connection.');
