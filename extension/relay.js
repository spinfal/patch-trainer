// pass the menu key into the game frame when the frame isn't focused
window.addEventListener('keydown', e => {
  const toggle = e.code === 'Insert' || e.key === 'Insert' || e.code === 'Backquote' || e.key === '`';
  if (!toggle || e.repeat || e.target.closest?.('input, textarea, [contenteditable]')) return;
  for (const frame of document.querySelectorAll('iframe')) {
    let origin;
    try { origin = new URL(frame.src).origin; } catch { continue; }
    if (origin.endsWith('.patchusercontent.com')) frame.contentWindow.postMessage('pt-toggle', origin);
  }
}, true);

// "request mod menu" button on games that don't have one yet
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'closed' });
root.innerHTML = `<style>
  button { position: fixed; z-index: 2147483647; padding: 0 12px; height: 24px; font: 600 12px system-ui, sans-serif; color: #14161a;
    background: #ffd92e; border: 0; border-radius: 6px; cursor: pointer; }
  button:hover { background: #ffe66b; }
  button.play { top: 4px; left: 50%; transform: translateX(-50%); }
  button.page { right: 20px; bottom: 20px; height: 36px; font-size: 14px; }
</style><button>request mod menu</button>`;
const button = root.querySelector('button');
let shown = null;
button.onclick = () => chrome.runtime.sendMessage({ type: 'request', path: shown });

// patch swaps pages without reloading, so keep an eye on the address
let last = null;
async function check() {
  if (location.pathname === last) return;
  const here = last = location.pathname;
  host.remove();
  const [, page, path] = here.match(/^\/(play|games)\/([\w.-]+\/[\w.-]+)\/?$/) ?? [];
  if (!path || await chrome.runtime.sendMessage({ type: 'supported', path }) !== false || here !== last) return;
  shown = path;
  button.className = page === 'play' ? 'play' : 'page';
  document.documentElement.append(host);
}
const timer = setInterval(() => check().catch(() => clearInterval(timer)), 700);
