(() => {
  'use strict';
  const BACKUP = 'tml-menu:clean-save'; // same key as the userscript, so old backups carry over

  // read by the patched game code every frame
  const M = window.__TML = {
    game: null,
    items: null,
    mods: null,
    mul: Array(12).fill(1),
    cash: 1,
    time: 1,
    jump: 1,
    gravity: 1,
    airJump: false,
    noclip: false,
    rig: '',
    slot(reels) {
      const i = M.rig ? reels.indexOf(M.rig) : -1;
      return i < 0 ? null : [i, i, i];
    },
  };

  function patch(p) {
    const names = {
      refresh: p.find(/\{state:\w+,opt:\w+,[^{}]*?refresh:([\w$]+),save:[\w$]+,[^{}]*?start:\(\)/),
      snap: p.find(/\.write\(([\w$]+)\(\)\)\}catch/),
      items: p.find(/([\w$]+)=\[\["twist","Hand juicer"/),
      mods: p.find(/([\w$]+)=\[\["Deep sides"/),
    };
    if (Object.values(names).some(n => !n)) return false;
    if (!p.swap('core', /=\{crew:([\w$]+),guests:/,
      (_, crew) => `=__TML.game={refresh:${names.refresh},snap:${names.snap},items:${names.items},mods:${names.mods},crew:${crew},guests:`)) return false;
    p.swap('mul', /=\((\w+),(\w+)\)=>(1\+\(\1\.mods\?\.\[\2\]\|\|0\)\*[\w$]+\[\2\]\.percent\/100)/,
      (_, b, a, body) => `=(${b},${a})=>__TML.mul[${a}]*(${body})`);
    p.swap('cash', /(\w+)\.wallet\+=(\w+),\1\.sold\+=\2/,
      (_, b, n) => `${b}.wallet+=Math.round(${n}*__TML.cash),${b}.sold+=${n}`);
    p.swap('time', /=([\w$]+\(\([\w$]+-[\w$]+\)\/1e3,0,\.052\))/, (_, dt) => `=__TML.time*${dt}`);
    p.swap('jump', /\|\|!([\w$]+)\|\|(\([\w$]+=[\w$]+,[\w$]+\.y=5\.85)/,
      (_, grounded, rest) => `||!(${grounded}||__TML.airJump)||${rest}*__TML.jump`);
    p.swap('gravity', /\.y-=16\.5\*/, () => '.y-=16.5*__TML.gravity*');
    p.swap('noclip', /(disabled:([\w$]+)\}of [\w$]+\)\{if\()\2\|\|/, (_, head, off) => `${head}__TML.noclip||${off}||`);
    p.swap('rig', /crypto\.getRandomValues\(new Uint8Array\(3\)\)(,\w+=>\w+%([\w$]+)\.length)/,
      (all, tail, reels) => `__TML.slot(${reels})||${all.slice(0, -tail.length)}${tail}`);
    return true;
  }

  // [name, stand at x z, look at x y z]
  const SPOTS = [
    ['lemon hill', 3.6, -5.4, 3.8, .7, -8.6],
    ['cutting board', 8.65, 10.9, 8.65, 1, 9.25],
    ['lemonade stand', 6.94, 15.2, 6.94, 1, 13.05],
    ['presses', 10.6, 9.3, 10.6, .9, 7.03],
    ['workshop', 18.6, 9.35, 20.97, 1.2, 9.35],
    ['slot machine', 26.1, 14.2, 27.94, 1.2, 13.31],
    ['driveway', 3.83, 19.85, 5, 1.5, 10],
  ];

  function menu(ui) {
    const { el, button, title, grid, check, slider, amount, say, fmt, cheat } = ui;
    const on = { money: false, sell: false, fly: false };
    let sellRate = 100, sellTimer = 0, cleanSave = null;
    const G = () => M.game;
    const act = action => cheat(() => action(M.game.state, M.game));

    ui.muteStats(() => G()?.state.modded);

    const setCash = n => act((s, g) => {
      s.wallet = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER / 1e4, Math.round(n)));
      g.refresh();
      if (g.shop.open) g.shop.sync();
      say('cash: $' + fmt(s.wallet));
    });

    const sell = (n, quiet) => act((s, g) => {
      if (s.finished || s.lastHand) return say('nothing left to sell');
      n = Math.min(Math.round(n), g.plant.supply() - 1);
      if (!(n > 0)) return say('only the last lemon is left, squeeze that one by hand');
      s.sold += n;
      s.wallet += Math.round(n * M.cash);
      g.refresh('sale', 'tank', n);
      if (!quiet) say('sold ' + fmt(n) + ' cups');
    });

    const setSold = n => act((s, g) => {
      if (s.finished || s.lastHand) return say('too late, this street is finished');
      const max = s.sold + Math.max(0, g.plant.supply() - 1);
      n = Math.max(0, Math.min(max, Math.round(n)));
      s.sold = n;
      g.lastSold = n;
      g.refresh();
      say('cups sold: ' + fmt(n));
    });

    const itemGrid = grid(), modList = el('div', { style: 'display:grid;gap:7px' });

    const unlock = list => act((s, g) => {
      let added = 0;
      for (const item of list) {
        if (s.owned.includes(item.id)) continue;
        s.owned = [...s.owned, item.id];
        s.tier = s.owned.length;
        if (item.id === 'motor') s.motorOn = true;
        if (['motor', 'giant', 'twin'].includes(item.id)) s.motorPhase = 0;
        g.plant.install(item, list.length > 1);
        added++;
      }
      g.refresh();
      if (g.shop.open) g.shop.sync(true);
      drawItems();
      say(added ? `unlocked ${added} item${added > 1 ? 's' : ''}` : 'already owned');
    });

    const setMod = (i, level) => act((s, g) => {
      s.mods[i] = Math.max(0, Math.min(4, level));
      g.refresh();
      if (g.shop.open) g.shop.sync();
      drawItems();
    });

    function drawItems() {
      const g = G();
      if (!g) return;
      itemGrid.replaceChildren(...g.items.map(item => {
        const owned = g.state.owned.includes(item.id);
        const b = button(item.name, () => unlock([item]), owned ? 'owned' : '');
        b.disabled = owned;
        return b;
      }));
      modList.replaceChildren(...g.mods.map((mod, i) => el('div', { className: 'row' },
        el('label', { textContent: mod.name.toLowerCase(), title: mod.description }),
        el('div', { className: 'pips' }, ...[0, 1, 2, 3, 4].map(n =>
          button(String(n), () => setMod(i, n), g.state.mods[i] === n ? 'on' : ''))))));
    }

    const teleport = spot => act((s, g) => {
      if (!g.active) return say('unpause first');
      if (g.plant.busy || g.tool.working || g.shop.open || g.casino.open) return say('step away from what you\'re using first');
      const [name, x, z, lx, ly, lz] = spot;
      g.warp(x, 1.75, z, lx, ly, lz);
      say('teleported to ' + name);
    });

    function download(text, name) {
      const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }

    const BIG = [.5, 1, 2, 3, 5, 10, 25, 50, 100];
    const boost = (text, i, steps = BIG) => slider(text, 'mul', steps, n => { M.mul[i] = n; });
    const rigButton = ([text, value]) => {
      const b = button(text, () => cheat(() => {
        M.rig = value;
        say(value ? 'next pulls land on ' + text : 'slots are random again');
      }));
      b.disabled = !ui.has('rig');
      return b;
    };

    const tabs = {
      money: [
        title('cash'),
        grid(...[1e3, 1e5, 1e7, 1e9].map(n =>
          button('+$' + fmt(n), () => G() ? setCash(G().state.wallet + n) : say('game is still loading')))),
        amount('set cash to', setCash),
        check('infinite cash', '', () => on.money, v => { on.money = v; }),
        slider('cash per cup', 'cash', [1, 2, 5, 10, 50, 100, 1000], n => { M.cash = n; }),
        title('sales'),
        check('auto sell from the hill', '', () => on.sell, v => { on.sell = v; }),
        el('div', { className: 'row' }, el('label', { textContent: 'cups per second' }),
          ...[['100', 100], ['10k', 1e4], ['1m', 1e6]].map(([text, n]) =>
            button(text, () => { sellRate = n; say('auto sell rate: ' + fmt(n) + ' a second'); }))),
        amount('set cups sold to', setSold),
        button('skip to the end of the hill', () => setSold(1e9)),
        title('slot machine'),
        el('div', { className: 'row' }, el('label', { textContent: 'force result' }),
          ...[['off', ''], ['cherry', 'cherry'], ['jackpot', 'gold']].map(rigButton)),
      ],
      upgrades: [
        button('unlock everything and max all upgrades', () => act((s, g) => {
          unlock(g.items);
          g.mods.forEach((_, i) => { s.mods[i] = 4; });
          g.refresh();
          drawItems();
          say('everything unlocked and maxed');
        }), 'main'),
        title('equipment'), itemGrid,
        title('upgrade levels'), modList,
      ],
      boosts: [
        title('work'),
        boost('carry size', 0), boost('press speed', 1), boost('pickup speed', 5), boost('pour speed', 6), boost('unload speed', 11),
        title('machines'),
        boost('tank size', 7), boost('hopper size', 8), boost('belt speed', 9), boost('loader scoop', 10),
        boost('drive speed', 3, [.5, 1, 1.5, 2, 3, 4]),
        title('game'),
        slider('game speed', 'time', [.25, .5, 1, 1.5, 2, 3, 5], n => { M.time = n; }),
      ],
      player: [
        title('movement'),
        boost('move speed', 4, [.5, 1, 1.5, 2, 3, 4, 6]),
        slider('jump height', 'jump', [1, 1.5, 2, 3, 4], n => { M.jump = n; }),
        slider('gravity', 'gravity', [.1, .25, .5, 1, 2], n => { if (!on.fly) M.gravity = n; }),
        check('jump in mid-air', 'jump', () => M.airJump, v => { M.airJump = v; }),
        check('fly (space up, c or ctrl down)', 'gravity', () => on.fly, v => { on.fly = v; M.gravity = v ? 0 : 1; }),
        check('walk through things', 'noclip', () => M.noclip, v => { M.noclip = v; }),
        title('teleport'),
        grid(...SPOTS.map(spot => button(spot[0], () => teleport(spot)))),
      ],
      save: [
        title('your save'),
        button('download current save', () => G() ? download(G().snap(), 'too-many-lemons-current.json') : say('game is still loading')),
        button('download save from before mods', () => {
          let text = cleanSave;
          try { text ||= localStorage.getItem(BACKUP); } catch {}
          text ? download(text, 'too-many-lemons-before-mods.json') : say('no mods used on this save yet');
        }),
        el('div', { textContent: 'load either file from the game\'s own import button. cash, unlocks and cups sold stay in your save. boosts and toggles reset on reload.' }),
        title('menu'),
        button('turn off all boosts and toggles', () => { ui.resetAll(); say('all off'); }),
      ],
    };

    return {
      tabs,
      ready: () => !!G(),
      coop: () => !!G()?.crew.live,
      active: () => !!G()?.active,
      canvas: () => G()?.renderer.domElement,
      opened: drawItems,
      // runs before the first cheat on a save
      mark() {
        const s = G().state;
        if (!s.modded) {
          cleanSave = G().snap();
          try { localStorage.setItem(BACKUP, cleanSave); } catch {}
        }
        s.modded = true;
        s.finishReported = true; // the game skips its completion report when this is set
      },
      reset() {
        M.mul.fill(1);
        Object.assign(M, { cash: 1, time: 1, jump: 1, gravity: 1, airJump: false, noclip: false, rig: '' });
        Object.assign(on, { money: false, sell: false, fly: false });
      },
      tick(dt) {
        const g = G(), s = g.state;
        if (on.money && s.wallet < 999999999) { s.wallet = 999999999; g.refresh(); }
        if (on.sell && g.active && !s.finished && (sellTimer += dt) >= 1) {
          sellTimer = 0;
          sell(sellRate, true);
        }
        if (on.fly && g.active) {
          const up = ui.keys.has('Space') - (ui.keys.has('ControlLeft') || ui.keys.has('KeyC'));
          g.vel.y = up * 7;
        }
      },
    };
  }

  window.__PT.run({ title: 'lemon menu', mark: 'billion-lemons', patch, menu });
})();
