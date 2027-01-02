(() => {
  'use strict';
  const BACKUP = 'ete-menu:clean-save';
  const MODDED = 'ete-menu:modded';
  const OFF = {
    bite: 1, depth: 1, eat: 1, grow: 1, calories: 1, time: 1, speed: 1, jump: 1, gravity: 1,
    auto: false, finish: false, airJump: false, fly: false, noclip: false,
  };

  // read by the patched game code
  const M = window.__ETE = {
    ...OFF,
    game: null,
    up: 0,
    modded: () => false,
    // steps that are too big make the game drop the bite
    chew: (dt, tempo) => M.eat > 1 ? Math.min(dt * tempo, Math.max(dt, .12)) : dt * tempo,
    // a save with more calories than the planet has doesn't load
    feed: n => Math.round(Math.max(n, Math.min(n * M.calories, 7e26 - M.game.route.here.cal))),
    fall: (v, g, dt) => M.fly ? M.up * g * .5 : v - g * dt * M.gravity,
  };

  function patch(p) {
    if (!p.swap('core', /window\.lane=Object\.assign\(/, () => 'window.lane=__ETE.game=Object.assign(')) return false;
    // a modded world tour is never saved and never reaches the leaderboard
    if (!p.swap('tour', /=([\w$]+)\|\|!([\w$]+\.write\([\w$]+\))/, (_, off, write) => `=${off}||!(__ETE.modded()||${write})`)) return false;
    if (!p.swap('tour', /([\w$]+\.record\([\w$]+\.cleared\+)/, record => `__ETE.modded()||${record}`)) return false;
    p.swap('solo', /if\(!([\w$]+)&&\(([\w$]+)\.isolatedCut\|\|\2\.anchored\)\)\{([\w$]+)\.room\(null\)/,
      (all, join, _, menu) => `if(!${join}&&__ETE.modded()){${menu}.room(null);${menu}.error("modded earths stay solo. start a new earth or go back to your old save first.");return}${all}`);
    p.swap('calories', /=(([\w$]+)\.endless\?\2\.endless\.portion\([\w$]+\):Math\.max\(1,Math\.round\([^()]+\)\))/,
      (_, calories) => `=__ETE.feed(${calories})`);
    p.swap('eat', /([\w$]+)\*=([\w$]+\.perks\.tempo)/, (_, dt, tempo) => `${dt}=__ETE.chew(${dt},${tempo})`);
    p.swap('time', /=(Math\.min\(\.065,[\w$]+\))/, (_, dt) => `=__ETE.time*${dt}`);
    p.swap('gravity', /([\w$]+)\.v-=\1\.g\*([\w$]+)/, (_, air, dt) => `${air}.v=__ETE.fall(${air}.v,${air}.g,${dt})`);
    p.swap('jump', /(if\(![\w$]+(?:\|\|[\w$]+){5}\)return!1;let ([\w$]+)=[\w$]+\([\w$]+\.bodySize\);return )([\w$]+-[\w$]+>\.086\*\2\?!1:\(([\w$]+)=\{v:3\.72\*\2)/,
      (_, head, size, rest, air) => `if(__ETE.airJump)${air}=null;${head}!__ETE.airJump&&${rest}*Math.sqrt(__ETE.jump)`);
    return true;
  }

  // the game's own viewpoints around the block
  const STREET = ['red car', 'the street', 'sidewalk', 'bike', 'picket fence', 'stop sign', 'next door', 'garage', 'dead end'];

  // [name, longitude, latitude]
  const CITIES = [
    ['new york', -74.012, 40.705], ['london', -.128, 51.507], ['paris', 2.352, 48.857], ['rome', 12.496, 41.903],
    ['cairo', 31.136, 29.979], ['tokyo', 139.77, 35.665], ['sydney', 151.209, -33.868], ['rio', -43.172, -22.907],
    ['mount everest', 86.925, 27.988], ['hawaii', -157.827, 21.276], ['north pole', 0, 89.5], ['south pole', 0, -89.5],
  ];

  function menu(ui) {
    const { el, button, title, grid, check, slider, amount, say, fmt, cheat } = ui;
    const G = () => M.game;
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); } catch {} };
    const act = action => cheat(() => action(G().route.here, G()));
    const onEarth = action => act((here, g) => g.route.endless ? say('only on your own earth, not on the world tour') : action(here, g));
    const onTour = action => act((here, g) => g.route.endless ? action(g.route.endless, here, g) : say('start the world tour first'));
    let flagged = !!read(MODDED), backup = read(BACKUP), tour = null, hooked = false, wait = 0, drawn = '', spot = null;
    let tourPoints = 0, tourTools = 0;

    // earth saves carry the game's own "not a ranked run" flag, so their time never gets on the leaderboard
    const isModded = () => {
      const route = G()?.route;
      if (!route || route.guest) return false;
      return route.endless ? route.endless === tour : flagged && !!route.here.priorRun;
    };
    M.modded = isModded;
    ui.muteStats(isModded);

    const pack = () => {
      const { journey } = window.__cakeShared, { route } = G();
      return JSON.stringify({ version: route.version, world: journey.packWorld(route.here) });
    };

    function raise(target, key, more) {
      const { get } = Object.getOwnPropertyDescriptor(target, key);
      Object.defineProperty(target, key, { configurable: true, enumerable: true, get: () => more(get.call(target)) });
    }

    function mark() {
      if (isModded()) return;
      const { route } = G();
      if (route.endless) {
        tour = route.endless;
        tourPoints = tourTools = 0;
        raise(tour, 'points', n => n + tourPoints);
        raise(tour, 'cleared', n => Math.max(n, tourTools));
        raise(tour, 'status', () => 'Modded tour, not saved.');
        return;
      }
      if (route.here.events.length || !backup) {
        try {
          backup = pack();
        } catch (err) {
          say('couldn\'t back up this save, so nothing was changed');
          throw err;
        }
        write(BACKUP, backup);
      }
      flagged = true;
      write(MODDED, '1');
      route.here.priorRun = true;
      route.save(true);
    }

    function hook({ route, map }) {
      hooked = true;
      const { extras } = route, { stroke } = extras, { grow } = route, { unlock } = window.patch ?? {};
      extras.stroke = target => {
        const s = stroke(target), width = s.width * M.bite, depth = (1 + s.depth) * M.depth - 1;
        // the game rejects saves with scoops over 3.5x wide or 6x deep
        return {
          ...s,
          tempo: s.tempo * M.eat,
          width: M.bite > 1 ? Math.max(s.width, Math.min(3.49, width)) : width,
          depth: M.depth > 1 ? Math.max(s.depth, Math.min(4.99 - s.extra, depth)) : depth,
        };
      };
      raise(extras, 'speed', n => n * M.speed);
      route.grow = (...args) => {
        const { size } = route.here;
        return Math.max(size, Math.min(biggest(), size + (grow(...args) - size) * M.grow));
      };
      if (unlock) window.patch.unlock = async (...args) => isModded() ? false : unlock.apply(window.patch, args);
      const walk = map.move;
      map.move = function (at, x, z, ...rest) {
        if (!M.noclip) return walk.call(this, at, x, z, ...rest);
        at.x += x;
        at.z += z;
      };
    }

    // the size you'd have after eating all of it
    const biggest = () => {
      const { place } = G().route;
      return window.__cakeShared.journey.growth(place, 1, place.goal * 1e6);
    };

    const refresh = g => {
      g.route.extras.recalc();
      g.game.ui.stats();
      g.route.save();
      draw();
    };

    /* eating */

    const setSize = n => onEarth((here, g) => {
      n = Math.max(1, Math.min(biggest(), n));
      if (n < here.size) here.legacyPoints = Math.max(here.legacyPoints || 0, g.route.extras.earned); // keep the points
      g.game.stop();
      here.size = n;
      g.nav.grow(n, true);
      refresh(g);
      say('size: ' + fmt(n) + 'x');
    });

    const setCalories = n => onEarth((here, g) => {
      here.cal = Math.round(Math.min(1e24, n));
      refresh(g);
      say('calories: ' + fmt(here.cal));
    });

    /* upgrades */

    const ranks = el('div', { style: 'display:grid;gap:7px' }), tools = grid();

    // 48 points buy every rank on earth. the tour has no last rank, so it gets a pile
    const freePoints = (here, { route }) => {
      if (route.endless) tourPoints = 1e6;
      else here.legacyPoints = 48;
    };

    const setRank = (ids, n) => act((here, g) => {
      const { extras } = g.route, limit = g.route.endless ? 40 : 8;
      freePoints(here, g);
      n = Math.max(0, Math.min(limit, n));
      here.picks = here.picks.filter(id => !ids.includes(id)).concat(ids.flatMap(id => Array(n).fill(id)));
      refresh(g);
      say(ids.length > 1 ? 'every upgrade is maxed' : `rank ${extras.levels[ids[0]]}`);
    });

    const unlockTools = list => act((here, g) => {
      if (g.route.endless) tourTools = Math.max(tourTools, ...list.map(t => t.planets || 0));
      else here.cal = Math.max(here.cal, ...list.map(t => t.goal || 0));
      refresh(g);
    });

    const pickTool = tool => act((here, g) => {
      if (!g.route.extras.gear.owned(tool)) unlockTools([tool]);
      g.route.extras.equip(tool.id);
      draw();
      say('equipped ' + tool.name.toLowerCase());
    });

    const fillBook = () => act((here, g) => {
      const { keys, tourKeys } = window.__cakeShared.flavors;
      for (const key of g.route.endless?.spec.location ? tourKeys : keys) if (!g.route.book.has(key)) g.route.book.set(key, 1);
      g.game.ui.stats();
      say(`${g.route.book.size} flavors in the book`);
    });

    function draw() {
      const g = G();
      if (!g?.ready) return;
      const { extras, endless } = g.route, { gear } = extras;
      ranks.replaceChildren(...window.__cakeShared.tasting.upgrades.map(up => {
        const n = extras.levels[up.id];
        return el('div', { className: 'row' },
          el('label', { textContent: up.name.toLowerCase(), title: up.hint }),
          el('span', { className: 'value', textContent: n }),
          button('-', () => setRank([up.id], n - 1)), button('+', () => setRank([up.id], n + 1)),
          button('max', () => setRank([up.id], endless ? 40 : 8)));
      }));
      tools.replaceChildren(...gear.tools.map(tool => {
        const b = button(tool.name.toLowerCase(), () => pickTool(tool), gear.owned(tool) ? 'owned' : '');
        b.title = tool.hint ?? '';
        return b;
      }));
    }

    /* world */

    const crackCore = () => onTour((mode, here, g) => {
      if (mode.core) return say('the core is open already');
      here.cal += Math.ceil(mode.spec.target * (1 - mode.ratio));
      here.size = mode.sync();
      g.game.stop();
      g.nav.grow(here.size, true);
      refresh(g);
      say('core exposed');
    });

    const nextStop = () => onTour((mode, here, g) => {
      if (mode.complete) return say('already on the way');
      g.game.stop();
      here.ratio = 1;
      mode.sync();
      say('off to the next stop');
    });

    const travel = (name, go) => act((here, g) => {
      if (!playing()) return say('press play and close the game\'s menu first');
      g.game.stop();
      if (go(g, here) === false) return;
      g.nav.remember();
      g.route.save();
      say('teleported to ' + name);
    });

    const toStreet = i => travel(STREET[i], g => {
      if (g.route.endless) {
        say('the street is only on your own earth');
        return false;
      }
      g.nav.view(i + 1);
    });

    const toCity = ([name, lon, lat]) => travel(name, g => {
      g.nav.view(1);
      g.world.orbit.locate(lon, lat, 0, -.6);
    });

    const keepSpot = () => act((here, g) => {
      g.nav.remember();
      spot = here.view?.slice();
      say(spot ? 'spot saved' : 'press play first');
    });

    const toSpot = () => spot ? travel('your spot', (g, here) => {
      here.view = spot.slice();
      g.nav.recall();
    }) : say('save a spot first');

    /* save */

    // the game frame isn't allowed to download files, so saves go through the clipboard
    const copy = text => navigator.clipboard.writeText(text).then(() => say('copied, paste it somewhere safe'), () => say('the browser blocked copying'));

    const load = (text, clean) => onEarth((_, g) => {
      let here = null;
      try {
        const raw = JSON.parse(text);
        if (raw.version === g.route.version) here = window.__cakeShared.journey.unpackWorld(raw.world);
      } catch {}
      if (!here) return say('that isn\'t an eat the earth save');
      ui.resetAll();
      g.game.stop();
      g.nav.suspend();
      if (!g.route.clear()) return say('the game is saving in another tab, close that one first');
      Object.assign(g.route.here, here);
      if (!clean) g.route.here.priorRun = true;
      write(MODDED, clean ? '' : '1');
      g.route.save(true);
      location.reload();
    });

    const pasted = el('input', { type: 'text', placeholder: 'paste it here' });
    pasted.setAttribute('aria-label', 'load a save');

    const toggle = (text, key, id = '') => check(text, id, () => M[key], v => { M[key] = v; });
    const boost = (text, key, steps, id = '') => slider(text, id, steps, n => { M[key] = n; });

    const tabs = {
      eating: [
        title('scoops'),
        boost('bite size', 'bite', [.5, 1, 1.5, 2, 2.5, 3, 3.5]),
        boost('bite depth', 'depth', [.5, 1, 1.5, 2, 3, 5]),
        boost('eating speed', 'eat', [.5, 1, 1.5, 2, 3, 5, 10], 'eat'),
        boost('growth', 'grow', [0, .5, 1, 2, 5, 10, 50, 100]),
        boost('calories', 'calories', [1, 2, 5, 10, 50, 100, 1000], 'calories'),
        toggle('keep eating whatever i look at', 'auto'),
        title('size'),
        grid(...[['human', 1], ['house', 12], ['skyscraper', 400], ['mountain', 9e3], ['country', 6e5], ['planet', 3e6]].map(([name, n]) => button(name, () => setSize(n)))),
        amount('set size to', setSize),
        title('progress'),
        amount('set calories to', setCalories),
        toggle('one bite eats the whole planet', 'finish'),
      ],
      upgrades: [
        button('unlock everything and max all upgrades', () => act((here, g) => {
          unlockTools(g.route.extras.gear.tools);
          fillBook();
          setRank(window.__cakeShared.tasting.upgrades.map(up => up.id), 99);
          say('everything unlocked and maxed');
        }), 'main'),
        button('give me all the upgrade points', () => act((here, g) => {
          freePoints(here, g);
          refresh(g);
          say(fmt(g.route.extras.available) + ' points to spend');
        })),
        title('body upgrades'), ranks,
        title('tools, click to unlock and equip'), tools,
        title('flavors'),
        button('fill the flavor book', fillBook),
      ],
      world: [
        title('world tour'),
        button('crack the core', crackCore),
        button('skip to the next stop', nextStop),
        title('game'),
        boost('game speed', 'time', [.25, .5, 1, 1.5, 2, 3], 'time'),
        title('teleport'),
        grid(button('save this spot', keepSpot), button('back to my spot', toSpot)),
        title('home street'),
        grid(...STREET.map((name, i) => button(name, () => toStreet(i)))),
        title('around the world'),
        grid(...CITIES.map(city => button(city[0], () => toCity(city)))),
      ],
      player: [
        title('movement'),
        boost('move speed', 'speed', [.5, 1, 1.5, 2, 3, 5, 10]),
        boost('jump height', 'jump', [1, 1.5, 2, 3, 5, 10], 'jump'),
        boost('gravity', 'gravity', [.1, .25, .5, 1, 2], 'gravity'),
        toggle('jump in mid-air', 'airJump', 'jump'),
        toggle('fly (space up, x down)', 'fly', 'gravity'),
        toggle('walk through things', 'noclip'),
      ],
      save: [
        title('your save'),
        button('copy current save', () => G()?.ready ? G().route.endless ? say('leave the world tour first') : copy(pack()) : say('game is still loading')),
        button('copy save from before mods', () => backup ? copy(backup) : say('no mods used yet')),
        button('go back to the save from before mods', () => flagged && backup ? load(backup, true) : say('no mods used on this earth')),
        el('div', { className: 'row' }, el('label', { textContent: 'load a save' }), pasted, button('load', () => load(pasted.value))),
        el('div', { textContent: 'size, upgrades, tools and calories stay in your save. boosts, toggles and the flavor book reset on reload. a modded world tour isn\'t saved, your real one comes back when you reload. a modded earth can\'t be hosted for friends and doesn\'t get on the leaderboard.' }),
        title('menu'),
        button('turn off all boosts and toggles', () => { ui.resetAll(); say('all off'); }),
      ],
    };

    const playing = () => {
      const g = G();
      return !!g?.ready && !g.preparingTour && !g.menu?.open && !g.game.ui.open && !g.intro?.playing && g.nav.enabled;
    };

    return {
      tabs,
      ready: () => !!G()?.ready,
      coop: () => !!G() && (!!G().party || G().route.guest),
      active: playing,
      canvas: () => G().renderer.domElement,
      opened: draw,
      mark,
      reset() { Object.assign(M, OFF); },
      tick(dt) {
        const g = G(), { route, game } = g;
        if (!hooked) hook(g);
        const now = JSON.stringify([route.here.picks, route.here.cal, route.endless?.round]);
        if (now !== drawn) { drawn = now; draw(); }
        if (Object.keys(OFF).some(key => M[key] !== OFF[key])) mark();
        M.up = ui.keys.has('Space') - ui.keys.has('KeyX');
        if (M.finish && game.active) Object.defineProperty(game.active, 'last', { configurable: true, get: () => M.finish, set() {} });
        if (M.auto && playing() && !game.active && (wait -= dt) <= 0 && g.renderer.domElement.classList.contains('near')) {
          wait = .1;
          game.take(.5, .5);
        }
      },
    };
  }

  window.__PT.run({ title: 'earth menu', files: [/assets\/play-/], patch, menu });
})();
