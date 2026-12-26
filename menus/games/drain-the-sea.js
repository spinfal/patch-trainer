(() => {
  'use strict';
  const BACKUP = 'dts-menu:clean-save';
  const MODDED = 'dts-menu:modded';
  const OFF = {
    earn: 1, time: 1, speed: 1, jump: 1, gravity: 1,
    money: false, salt: false, rush: false, calm: false, ready: false, flight: false,
    air: false, airJump: false, fly: false, noclip: false,
  };

  // read by the patched game code
  const M = window.__DTS = {
    ...OFF,
    game: null,
    raw: null,
    held: false,
    pull: () => M.fly ? 0 : M.gravity,
    hop(space) {
      const fresh = space && !M.held;
      M.held = space;
      return M.airJump && fresh;
    },
    keepSolo: () => false,
  };

  function patch(p) {
    const store = p.find(/await\s+([\w$]+)\.load\(\)/);
    const news = p.find(/([\w$]+)\((["'`])crew\2,\s*[\w$]+\.code/);
    if (!store || !news) return false;
    if (!p.swap('core', /window\.__game\s*=\s*\{/, () => `window.__game=__DTS.game={store:${store},news:${news},`)) return false;
    // inviting friends turns a solo sea into a crew sea, so a modded one has to be stopped here
    if (!p.swap('solo', /if\s*\(!([\w$]+)\?\.crew\)\s*\{/, all => `if(__DTS.keepSolo())return;${all}`)) return false;
    p.swap('time', /if\s*\(!([\w$]+)\)\s*([\w$]+)\.tick\(([\w$]+)\)/,
      (_, paused, net, dt) => `if(!${paused})${net}.tick(${net}.crew?${dt}:${dt}*__DTS.time)`);
    p.swap('speed', /=\s*([\w$]+\.speed\([\w$]+\.s,\s*[\w$]+\(\)\))\s*\*/, (_, speed) => `=__DTS.speed*${speed}*`);
    p.swap('jump', /=\s*([\w$]+\s*\?\s*4\.6\s*:\s*7\.4)/, (_, power) => `=__DTS.jump*(${power})`);
    p.swap('gravity', /-=\s*(\([\w$]+\s*\?\s*6\s*:\s*21\))/, (_, pull) => `-=__DTS.pull()*${pull}`);
    p.swap('airJump', /if\s*\(([\w$]+\.ground)\s*&&\s*([\w$]+\.has\((["'`])Space\3\))/,
      (_, ground, space) => `if((__DTS.hop(${space})||${ground})&&${space}`);
    p.swap('noclip', /if\s*\(([\w$]+)\s*<\s*44\)\s*([\w$]+)\s*=/, (all, z, x) => `;__DTS.raw=[${x},${z}];${all}`);
    p.swap('noclip', /(?:const|let|var)\s+[\w$]+\s*=\s*Math\.hypot\(([\w$]+)\s*-\s*([\w$]+)\.x,\s*([\w$]+)\s*-\s*\2\.z\),\s*[\w$]+\s*=\s*[\w$]+\(\1,\s*\3\)/,
      (all, x, _, z) => `;if(__DTS.noclip&&__DTS.raw)[${x},${z}]=__DTS.raw;${all}`);
    p.swap('noclip', /if\s*\(([\w$]+\s*-\s*[\w$]+\.y\s*>\s*0?\.6\s*\+)/, (_, steep) => `if(!__DTS.noclip&&${steep}`);
    return true;
  }

  // [name, x, z, facing, what has to be open first]
  const SPOTS = [
    ['boiler', -7, -4.6, Math.PI],
    ['salt stall', 6.5, -4.6, Math.PI],
    ['workshop', 16, -8, Math.PI],
    ['museum', -19, -8, Math.PI],
    ['ferry', 9.6, 78.5, 0],
    ['hatch', 0, 109.5, 0],
    ['sea gate', 0, 199, 0],
    ['sunken town', 9.5, 236, 0, 'gate'],
    ['great bell', 0, 298.5, 0, 'gate'],
    ['trench', 5, 346, 0, 'bell'],
    ['plug', 0, 430.5, 0, 'bell'],
  ];

  function menu(ui) {
    const { el, button, title, grid, check, slider, amount, say, fmt, cheat } = ui;
    const game = () => M.game;
    const solo = () => game()?.net && !game().net.crew ? game().net.s : null;
    const act = action => cheat(() => solo() ? action(solo(), game()) : say('press play first'));
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); } catch {} };
    let modded = !!read(MODDED), backup = read(BACKUP), touched = null, seen = null, earned = 0, drawn = '';

    const setModded = (on, s) => {
      modded = on;
      touched = on ? s : null;
      write(MODDED, on ? '1' : '');
    };

    // a brand new sea starts out clean
    const isModded = () => {
      const s = solo();
      if (modded && s && s !== touched && s.t < 1 && !s.earned && !s.star) setModded(false);
      return modded && !!s;
    };

    ui.muteStats(isModded);
    M.keepSolo = () => {
      if (!isModded()) return false;
      game().news('crew', 'modded seas stay solo', true);
      return true;
    };

    function mark() {
      const s = solo();
      if (!s || isModded()) return;
      backup = JSON.stringify(game().S.forSave(s));
      write(BACKUP, backup);
      setModded(true, s);
    }

    const setCash = n => act(s => {
      s.cash = Math.min(1e16, Math.round(n));
      say('cash: $' + fmt(s.cash));
    });

    const setStars = n => act(s => {
      s.star = Math.min(99, Math.floor(n));
      say('stars: ' + s.star);
    });

    /* upgrades */

    const machines = el('div', { style: 'display:grid;gap:7px' }), levels = el('div', { style: 'display:grid;gap:7px' });

    const own = list => act(s => {
      const added = list.filter(o => !s.own[o.id]);
      for (const o of added) s.own[o.id] = 1;
      say(added.length === 1 ? 'unlocked ' + added[0].name.toLowerCase() : `unlocked ${added.length} things`);
    });

    const setLevel = (id, n) => act(s => { s.up[id] = n; });

    function drawGear() {
      const s = solo();
      if (!s) return machines.replaceChildren('press play first');
      const { gear, lines, upgrades } = game().S;
      machines.replaceChildren(...lines.flatMap(line => [title(line.toLowerCase()), grid(...gear.filter(o => o.line === line).map(o => {
        const b = button(o.name.toLowerCase(), () => own([o]), s.own[o.id] ? 'owned' : '');
        b.disabled = !!s.own[o.id];
        b.title = o.text;
        return b;
      }))]));
      levels.replaceChildren(...upgrades.map(o => el('div', { className: 'row' },
        el('label', { textContent: o.name.toLowerCase(), title: o.text }),
        el('div', { className: 'pips' }, ...[0, ...o.costs.map((_, i) => i + 1)].map(n =>
          button(String(n), () => setLevel(o.id, n), (s.up[o.id] || 0) === n ? 'on' : ''))))));
    }

    /* the sea */

    const tell = (s, k) => s.ev.push({ i: ++s.evn, k }); // the game's own fanfare
    const mine = s => s.p[game().net.me];

    const drainDry = () => act((s, { S }) => {
      const end = S.bottom(s);
      if (s.drained >= end) return say('already dry, open the next depth');
      s.drained = end - 1;
      s.gush = Math.max(s.gush, 2); // the last drop goes the normal way, so the game notices
      say('drained this depth');
    });

    const openNext = () => act((s, { S, W }) => {
      if (s.plug >= 1) return say('the whole sea is gone already');
      s.drained = Math.max(s.drained, S.bottom(s));
      if (s.hatch < 1) {
        s.hatch = 1;
        s.gush = 6e6;
        tell(s, 'wrecks');
        return say('opened the wrecks');
      }
      if (s.gate < 1) {
        for (const w of W.wrecks) s.cut[w.id] = 1;
        s.gate = 1;
        s.gush = 9e7;
        tell(s, 'town');
        return say('opened the sunken town');
      }
      if (s.bell < 1) {
        s.lit = W.pearls.map((_, i) => i);
        s.bell = 1;
        s.gush = 9e9;
        tell(s, 'trench');
        return say('opened the trench');
      }
      s.caps = s.caps.map(() => 1);
      s.plug = 1;
      s.doneAt = s.t;
      tell(s, 'end');
      say('pulled the plug');
    });

    const museum = () => act((s, { W }) => {
      if (W.findById[mine(s).item]) mine(s).item = null;
      s.got = W.finds.map(f => f.id);
      say(`all ${s.got.length} finds are in the museum`);
    });

    const crabs = () => act((s, { W }) => {
      if (mine(s).item?.[0] === '#') mine(s).item = null;
      s.crabs = W.crabHomes.map((_, i) => i);
      say(`all ${s.crabs.length} crabs are working`);
    });

    const ferry = () => act(s => {
      if (s.ferry >= 1) return say('the ferry is already up');
      s.ferry = 1;
      tell(s, 'ferry');
      say('ferry is up, salt sells for 40% more');
    });

    const goldfish = () => act(s => {
      if (s.plug > 0) return say('no fish left, the sea is gone');
      if (s.fish) return say('there is one around already');
      s.nextF = Math.max(.01, s.t);
      say('a golden fish is on its way');
    });

    /* player */

    const move = (name, x, z, facing) => act((s, { me, view, W, S }) => {
      if (s.fly) return say('land the airship first');
      const y = W.ground(x, z);
      Object.assign(me, { x, z, y: y + 1.2, vy: 0, ground: false });
      if (facing != null) view.yaw = me.a = facing;
      say(`teleported to ${name}${y + 1.5 < S.level(s) ? ', it\'s under water' : ''}`);
    });

    const teleport = ([name, x, z, facing, needs]) => act(s => {
      if (needs && s[needs] < 1) return say(`open the ${needs === 'gate' ? 'sunken town' : 'trench'} first`);
      move(name, x, z, facing);
    });

    const toShore = () => act((s, { me, W, S }) => {
      const x = Math.max(-30, Math.min(30, me.x));
      move('the water', x, W.waterline(x, S.level(s)) - 1, 0);
    });

    const toJob = () => act((s, { me, S }) => {
      const { at } = S.advice(s, { ...mine(s), x: me.x, y: me.y, z: me.z });
      if (at) move('your next job', at.x, at.z + (at.z < -4 ? 2.5 : -2.5), at.z < -4 ? Math.PI : 0);
    });

    /* save */

    // the game frame isn't allowed to download files, so saves go through the clipboard
    const copy = text => navigator.clipboard.writeText(text).then(() => say('copied, paste it somewhere safe'), () => say('the browser blocked copying'));

    const load = (text, clean) => act((s, { S, me, store }) => {
      if (s.fly) return say('land the airship first');
      let raw = null;
      try { raw = JSON.parse(text); } catch {}
      if (raw?.v !== 1) return say('that isn\'t a drain the sea save');
      ui.resetAll();
      const { p, who, ev, evn } = s;
      Object.assign(mine(s), { carry: null, n: 0, item: null, hold: null, hid: null });
      Object.assign(s, S.restore(raw, s.wid), { p, who, ev, evn });
      Object.assign(me, { x: 0, y: 2.6, z: -5, vy: 0, ground: false });
      if (clean) setModded(false);
      store.keep(s);
      pasted.value = '';
      say(clean ? 'back to the save from before mods' : 'save loaded');
    });

    const pasted = el('input', { type: 'text', placeholder: 'paste it here' });
    pasted.setAttribute('aria-label', 'load a save');

    const toggle = (text, key, id = '') => check(text, id, () => M[key], v => { M[key] = v; });
    const boost = (text, key, steps, id = key) => slider(text, id, steps, n => { M[key] = n; });

    const tabs = {
      money: [
        title('cash'),
        grid(...[1e4, 1e6, 1e9, 1e11].map(n => button('+$' + fmt(n), () => act(s => setCash(s.cash + n))))),
        amount('set cash to', setCash),
        toggle('infinite cash', 'money'),
        boost('earn more', 'earn', [1, 2, 5, 10, 50, 100, 1000], ''),
        title('salt'),
        toggle('the salt pile never runs out', 'salt'),
        title('stars'),
        el('div', { textContent: 'each star makes salt worth more and speeds up pumps and boilers.' }),
        amount('set stars to', setStars),
      ],
      upgrades: [
        button('unlock everything and max all upgrades', () => act((s, { S }) => {
          own(S.gear);
          for (const o of S.upgrades) s.up[o.id] = o.costs.length;
          say('everything unlocked and maxed');
        }), 'main'),
        title('upgrade levels'), levels,
        machines,
      ],
      sea: [
        title('progress'),
        button('drain this depth dry', drainDry),
        button('open the next depth', openNext),
        button('raise the ferry', ferry),
        button('fill the museum', museum),
        button('put every crab to work', crabs),
        title('events'),
        button('call a golden fish', goldfish),
        toggle('endless golden rush', 'rush'),
        toggle('no storms', 'calm'),
        toggle('no wait for barrels and the airship', 'ready'),
        toggle('endless airship time and barrels', 'flight'),
        title('game'),
        boost('game speed', 'time', [.25, .5, 1, 2, 3, 5, 10]),
      ],
      player: [
        title('movement'),
        boost('move speed', 'speed', [.5, 1, 1.5, 2, 3, 4, 6]),
        boost('jump height', 'jump', [1, 1.5, 2, 3, 4]),
        boost('gravity', 'gravity', [.1, .25, .5, 1, 2]),
        toggle('jump in mid-air', 'airJump', 'airJump'),
        toggle('fly (space up, c or shift down)', 'fly', 'gravity'),
        toggle('walk through things', 'noclip', 'noclip'),
        toggle('never run out of air', 'air'),
        title('teleport'),
        grid(button('next job', toJob), button('the water', toShore), ...SPOTS.map(spot => button(spot[0], () => teleport(spot)))),
      ],
      save: [
        title('your save'),
        button('copy current save', () => solo() ? copy(JSON.stringify(game().S.forSave(solo()))) : say('press play first')),
        button('copy save from before mods', () => backup ? copy(backup) : say('no mods used yet')),
        button('go back to the save from before mods', () => isModded() && backup ? load(backup, true) : say('no mods used on this sea')),
        el('div', { className: 'row' }, el('label', { textContent: 'load a save' }), pasted, button('load', () => load(pasted.value))),
        el('div', { textContent: 'cash, unlocks and progress stay in your save. boosts and toggles reset on reload. a modded sea can\'t be opened to friends, go back to the old save or start a new sea for that.' }),
        title('menu'),
        button('turn off all boosts and toggles', () => { ui.resetAll(); say('all off'); }),
      ],
    };

    return {
      tabs,
      ready: () => !!game(),
      coop: () => !!game()?.net?.crew,
      active: () => !!solo() && !document.querySelector('.sheet:not([hidden])'),
      canvas: () => document.getElementById('view'),
      opened: drawGear,
      mark,
      reset() { Object.assign(M, OFF); },
      tick() {
        const s = solo();
        if (!s) return;
        const { me, S } = game(), gear = JSON.stringify([s.own, s.up]);
        if (gear !== drawn) { drawn = gear; drawGear(); }
        if (Object.keys(OFF).some(key => M[key] !== OFF[key])) mark();
        if (M.money) s.cash = Math.max(s.cash, 1e13);
        if (s === seen && s.earned > earned && M.earn > 1) {
          const extra = (s.earned - earned) * (M.earn - 1);
          s.cash += extra;
          s.earned += extra;
        }
        seen = s;
        earned = s.earned;
        if (M.salt) s.salt = Math.max(s.salt, S.hauler(s).cap, S.autoSell(s));
        if (M.rush) s.rush = S.RUSHTIME;
        if (M.calm) { s.storm = null; s.nextStorm = Math.max(s.nextStorm, s.t + 60); }
        if (M.ready) { s.heat = 0; s.wind = 0; }
        if (M.flight && s.fly && !s.fly.won) { s.fly.left = S.FLIGHT; s.fly.n = Math.max(s.fly.n, S.BARRELS); }
        if (M.air) me.air = 1;
        if (M.fly && !s.fly) {
          const up = ui.keys.has('Space') - (ui.keys.has('KeyC') || ui.keys.has('ShiftLeft'));
          me.vy = me.y > 38 ? Math.min(0, up) : up * 9;
          if (up > 0) me.ground = false;
        }
      },
    };
  }

  window.__PT.run({ title: 'sea menu', files: [/main\.js$/], patch, menu });
})();
