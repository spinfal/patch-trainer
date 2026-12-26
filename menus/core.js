// shared engine for every game module: patches the game, draws the menu, handles keys
(() => {
  'use strict';
  if (window.__PT) return;

  const PARENT = 'https://patch.gg';
  const HELD = 'text/pt-held';
  const isInsert = e => e.code === 'Insert' || e.key === 'Insert';
  const isToggle = e => isInsert(e) || e.code === 'Backquote' || e.key === '`';

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .opener { position: fixed; z-index: 2147483647; left: 16px; bottom: 16px; padding: 8px 14px; background: #ffd92e; color: #2b2505;
      border-color: #2b2505; font: 600 14px Fredoka, system-ui, sans-serif; }
    .opener:hover { background: #ffe66b; }
    .opener.playing { display: none; }
    .panel { position: fixed; z-index: 2147483647; top: 64px; left: 24px; width: 372px; max-width: calc(100vw - 32px);
      max-height: calc(100vh - 88px); display: flex; flex-direction: column; background: #1b1d16; color: #f4f1df;
      border: 1px solid #3b3f2e; border-radius: 12px; overflow: hidden; box-shadow: 0 18px 50px #0009;
      font: 500 14px/1.35 Fredoka, system-ui, sans-serif; user-select: none; }
    header { display: flex; align-items: center; gap: 8px; padding: 11px 14px; background: #ffd92e; color: #2b2505; cursor: grab;
      font-weight: 700; font-size: 16px; touch-action: none; }
    header span { margin-left: auto; font-size: 12px; font-weight: 500; }
    nav { display: flex; background: #24271c; }
    nav button { flex: 1; padding: 9px 0; border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: none; color: #b9b79f; }
    nav button.on { color: #ffd92e; border-color: #ffd92e; }
    main { overflow-y: auto; padding: 12px 14px; scrollbar-width: thin; scrollbar-color: #555a42 transparent; }
    section { display: grid; gap: 10px; }
    h3 { margin: 8px 0 0; font-size: 12px; font-weight: 600; color: #a9a88c; }
    h3:first-child { margin-top: 0; }
    .row { display: flex; align-items: center; gap: 8px; }
    .row > label, .grow { flex: 1; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    button { font: inherit; color: #f4f1df; background: #34382a; border: 1px solid #484d39; border-radius: 7px; padding: 7px 10px; cursor: pointer; }
    button:hover { background: #42472f; }
    button:focus-visible, input:focus-visible { outline: 2px solid #ffd92e; outline-offset: 1px; }
    button:disabled { opacity: .5; cursor: default; }
    button.main { background: #ffd92e; color: #2b2505; border-color: #ffd92e; font-weight: 600; }
    button.owned { color: #a6d96a; border-color: #4c6a2c; opacity: .85; }
    input[type=text] { width: 128px; font: inherit; color: #f4f1df; background: #11130d; border: 1px solid #484d39; border-radius: 7px;
      padding: 6px 9px; user-select: text; }
    input[type=range] { flex: 1; min-width: 0; accent-color: #ffd92e; }
    input[type=checkbox] { appearance: none; flex: none; width: 36px; height: 20px; margin: 0; border-radius: 10px; background: #484d39; position: relative; cursor: pointer; }
    input[type=checkbox]::after { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #f4f1df; transition: left .12s; }
    input[type=checkbox]:checked { background: #e0b900; }
    input[type=checkbox]:checked::after { left: 19px; }
    .name { width: 112px; flex: none; }
    .value { width: 42px; text-align: right; font-variant-numeric: tabular-nums; }
    .pips { display: flex; gap: 4px; }
    .pips button { width: 26px; padding: 3px 0; }
    .pips button.on { background: #ffd92e; border-color: #ffd92e; color: #2b2505; }
    footer { padding: 8px 14px; min-height: 34px; background: #24271c; color: #cfcdb4; font-size: 13px; }
    .coop main { opacity: .35; pointer-events: none; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`;

  function el(tag, props = {}, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }

  function notice(text) {
    const box = el('div', { textContent: text });
    box.style.cssText = 'position:fixed;z-index:2147483647;left:16px;bottom:16px;padding:10px 14px;border-radius:9px;background:#1b1d16;color:#ffd92e;font:600 14px system-ui,sans-serif';
    document.body.append(box);
    setTimeout(() => box.remove(), 12000);
  }

  function run(game) {
    const missing = new Set(); // patches that didn't match, their controls get disabled
    const keys = new Set(); // keys currently held
    const resets = [];
    let mod, root, panel, opener, status;
    let open = false, relock = false;

    /* patching */

    // files: [{ url, code }]. every swap has to match exactly once across all of them.
    function patch(files) {
      const before = files.map(f => f.code).join('\n');
      const ok = game.patch({
        find: re => before.match(re)?.[1],
        swap(id, re, to) {
          const all = new RegExp(re.source, re.flags.replace('g', '') + 'g');
          const hits = files.map(f => f.code.match(all)?.length || 0);
          if (hits.reduce((x, y) => x + y, 0) !== 1) { missing.add(id); return false; }
          const file = files[hits.indexOf(1)];
          file.code = file.code.replace(re, to);
          return true;
        },
      });
      return !!ok;
    }

    const unsupported = () => notice('patch trainer doesn\'t support this game version yet, running it unmodded.');

    // for games that are one huge inline script: hold it while it streams in, then run a patched copy
    function hookInline() {
      const held = [];
      const watcher = new MutationObserver(list => {
        for (const change of list) {
          for (const node of change.addedNodes) {
            if (node.nodeName !== 'SCRIPT' || node.src || node.getAttribute('type') || !document.body?.contains(node)) continue;
            node.setAttribute('type', HELD);
            held.push(node);
          }
        }
      });
      watcher.observe(document, { childList: true, subtree: true });
      document.addEventListener('DOMContentLoaded', () => {
        watcher.disconnect();
        let ok = false;
        for (const old of held) {
          const file = { url: location.href, code: old.textContent };
          const original = file.code;
          if (original.includes(game.mark)) ok = patch([file]) || ok;
          old.replaceWith(el('script', { textContent: ok ? file.code : original }));
        }
        if (ok) start();
        else unsupported();
      }, { once: true });
      listen();
    }

    // a patched module runs from a blob, so its relative paths have to be made absolute
    const absolute = (code, url) => code
      .replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'`])(\.\.?\/[^"'`\n]+)\2/g, (_, head, q, path) => head + q + new URL(path, url).href + q)
      .replace(/\bimport\.meta\.url\b/g, JSON.stringify(url));

    // for games made of script files: stop the page, patch the files, then write the page in ourselves
    async function hookFiles() {
      document.open(); // ends the normal page load. also drops listeners, so they get added right after
      listen();
      const text = async url => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        return res.text();
      };
      const html = await text(location.href);
      let page = html, ok = false;
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const entries = [...doc.querySelectorAll('script[src]')].map(s => new URL(s.getAttribute('src'), location.href).href);
        const urls = game.files.flatMap(f => f instanceof RegExp ? entries.filter(u => f.test(u)) : [new URL(f, location.origin).href]);
        const index = new URL('/index.html', location.origin).href; // list 'index.html' to patch inline scripts
        const files = await Promise.all([...new Set(urls)].map(async url => ({ url, code: url === index ? html : await text(url) })));
        ok = files.length > 0 && patch(files);
        if (ok) {
          const imports = {};
          for (const f of files) {
            if (f.url === index) page = f.code;
            else imports[f.url] = URL.createObjectURL(new Blob([absolute(f.code, f.url)], { type: 'text/javascript' }));
          }
          // module scripts go through an import map, so every import of a patched file gets the patched copy
          page = page.replace(/<script\b([^>]*?)\ssrc=(["'])(.*?)\2([^>]*)>\s*<\/script>/gi, (tag, a, q, src, b) => {
            const url = new URL(src, location.href).href;
            if (!imports[url]) return tag;
            const attrs = `${a}${b}`;
            return /type=["']?module/i.test(attrs) ? `<script type="module">import ${JSON.stringify(url)};</script>` : `<script${attrs} src="${imports[url]}"></script>`;
          });
          const map = `<script type="importmap">${JSON.stringify({ imports })}</script>`;
          page = /<head[^>]*>/i.test(page) ? page.replace(/<head[^>]*>/i, head => head + map) : map + page;
        }
      } catch (err) {
        console.error('[patch trainer]', err);
        page = html;
        ok = false;
      }
      document.addEventListener('DOMContentLoaded', () => { if (ok) start(); else unsupported(); }, { once: true });
      document.write(page);
      document.close();
    }

    /* ui helpers handed to game modules */

    const say = text => { status.textContent = text; };
    const fmt = n => Math.round(n).toLocaleString('en-US');
    const button = (text, onPress, cls = '') => el('button', {
      type: 'button', textContent: text, className: cls,
      onclick: e => { onPress(); e.currentTarget.blur(); },
    });
    const title = text => el('h3', { textContent: text });
    const grid = (...kids) => el('div', { className: 'grid' }, ...kids);

    // every cheat goes through here
    function cheat(action) {
      if (!mod.ready()) return say('game is still loading');
      if (mod.coop()) return say('off in co-op');
      mod.mark();
      return action();
    }

    function check(text, id, get, set) {
      const box = el('input', { type: 'checkbox', disabled: missing.has(id) });
      box.onchange = () => {
        const want = box.checked;
        cheat(() => set(want));
        box.checked = get();
        box.blur();
      };
      resets.push(() => { box.checked = false; });
      return el('label', { className: 'row' }, el('span', { className: 'grow', textContent: text }), box);
    }

    function slider(text, id, steps, set) {
      const base = steps.indexOf(1);
      const range = el('input', { type: 'range', min: 0, max: steps.length - 1, step: 1, value: base, disabled: missing.has(id) });
      range.setAttribute('aria-label', text);
      const value = el('span', { className: 'value', textContent: '1x' });
      const reset = () => { range.value = base; value.textContent = '1x'; };
      range.oninput = () => {
        if (!mod.ready() || mod.coop()) { reset(); return cheat(() => {}); }
        const n = steps[range.value];
        value.textContent = n + 'x';
        cheat(() => set(n));
      };
      range.onchange = () => range.blur();
      resets.push(reset);
      return el('div', { className: 'row' }, el('span', { className: 'name', textContent: text }), range, value);
    }

    function amount(text, onValue) {
      const input = el('input', { type: 'text', inputMode: 'numeric', placeholder: 'e.g. 2.5m' });
      input.setAttribute('aria-label', text);
      const go = () => {
        const m = input.value.trim().toLowerCase().replace(/[$,\s]/g, '').match(/^(\d*\.?\d+)([kmb]?)$/);
        if (!m) return say('type a number, like 5000, 20k or 1.5m');
        onValue(m[1] * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[m[2]]);
      };
      return el('div', { className: 'row' }, el('label', { textContent: text }), input, button('set', go));
    }

    // keeps modded runs out of the creator's stats
    function muteStats(isModded) {
      const sdk = window.patch;
      if (typeof sdk?.track !== 'function') return;
      const track = sdk.track;
      sdk.track = function (...args) {
        if (isModded()) return;
        return track.apply(this, args);
      };
    }

    function resetAll() {
      mod.reset();
      for (const fn of resets) fn();
    }

    /* input */

    const typing = e => {
      const node = e.composedPath()[0];
      return node instanceof HTMLInputElement && node.type === 'text';
    };

    // tells the game the mouse really is free now, so it can pause like normal
    function handBack() {
      relock = false;
      document.dispatchEvent(new Event('pointerlockchange'));
    }

    function toggle() {
      open = !open;
      panel.hidden = !open;
      opener.hidden = open;
      if (open) {
        mod.opened?.();
        if (document.pointerLockElement) { relock = true; document.exitPointerLock(); }
      } else {
        root.activeElement?.blur();
        if (relock) Promise.resolve(mod.canvas()?.requestPointerLock()).then(() => { relock = false; }, handBack);
      }
    }

    function listen() {
      window.addEventListener('keydown', e => {
        if (!panel) return;
        if (isToggle(e) && (isInsert(e) || !typing(e))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) toggle();
          return;
        }
        if (open && typing(e)) return e.stopImmediatePropagation();
        keys.add(e.code);
      }, true);
      window.addEventListener('keyup', e => {
        keys.delete(e.code);
        if (open && typing(e)) e.stopImmediatePropagation();
      }, true);
      window.addEventListener('blur', () => keys.clear());
      window.addEventListener('message', e => {
        if (e.origin === PARENT && e.source === window.parent && e.data === 'pt-toggle' && panel) toggle();
      });
      // keep the camera still and the game unpaused while the menu has the mouse
      window.addEventListener('mousemove', e => { if (open) e.stopImmediatePropagation(); }, true);
      document.addEventListener('pointerlockchange', e => {
        if (relock && e.isTrusted && !document.pointerLockElement) e.stopImmediatePropagation();
      }, true);
    }

    /* panel */

    let last = 0, wasCoop = false;
    function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      if (!mod.ready()) return;
      const coop = mod.coop(), active = mod.active();
      if (coop !== wasCoop) {
        wasCoop = coop;
        if (coop) { resetAll(); say('co-op room detected, everything is off'); }
        panel.classList.toggle('coop', coop);
      }
      if (relock && !active) handBack();
      opener.classList.toggle('playing', active);
      if (!coop) mod.tick(dt);
    }

    function start() {
      const host = el('div');
      root = host.attachShadow({ mode: 'open' });
      status = el('footer', { textContent: 'insert or ` hides this menu' });
      status.setAttribute('role', 'status');
      mod = game.menu({ el, button, title, grid, check, slider, amount, say, fmt, cheat, keys, muteStats, resetAll, has: id => !missing.has(id) });

      const main = el('main'), nav = el('nav'), pages = {};
      for (const [name, kids] of Object.entries(mod.tabs)) {
        const first = !nav.children.length;
        pages[name] = el('section', { hidden: !first }, ...kids);
        main.append(pages[name]);
        const tab = button(name, () => {
          for (const [key, page] of Object.entries(pages)) page.hidden = key !== name;
          for (const b of nav.children) b.classList.toggle('on', b === tab);
          main.scrollTop = 0;
        }, first ? 'on' : '');
        nav.append(tab);
      }

      const head = el('header', {}, game.title, el('span', { textContent: 'singleplayer' }));
      panel = el('div', { className: 'panel', hidden: true }, head, nav, main, status);
      opener = button('mod menu (insert or `)', toggle, 'opener');
      head.onpointerdown = e => {
        const box = panel.getBoundingClientRect(), dx = e.clientX - box.left, dy = e.clientY - box.top;
        head.setPointerCapture(e.pointerId);
        head.onpointermove = m => {
          panel.style.left = Math.max(0, Math.min(innerWidth - 80, m.clientX - dx)) + 'px';
          panel.style.top = Math.max(0, Math.min(innerHeight - 40, m.clientY - dy)) + 'px';
        };
        head.onpointerup = () => { head.onpointermove = null; };
      };
      root.append(el('style', { textContent: CSS }), panel, opener);
      document.body.append(host);
      if (missing.size) console.warn('[patch trainer] not available in this game version:', [...missing].join(', '));
      window.__PT.missing = [...missing];
      window.__PT.menu = mod;
      requestAnimationFrame(loop);
    }

    if (game.files) hookFiles();
    else hookInline();
  }

  window.__PT = { run, missing: [] };
})();
