# adding a game

a menu is two things: an entry in `menus/games.json` and a file at `menus/games/<key>.js`.

## 1. the entry
```json
{ "key": "my-game", "name": "My Game", "path": "owner/my-game", "id": "<game uuid>", "tested": "1.0.0", "features": ["cash", "fly"] }
```
the id and version are in the play page's data, inside `"player":{`.

## 2. the menu file
```js
(() => {
  'use strict';
  const M = window.__MYGAME = { state: null, speed: 1 }; // read by the patched game code

  function patch(p) {
    // must match exactly once. return false when the game can't be hooked at all.
    if (!p.swap('core', /=\{player:(\w+),/, (_, player) => `=__MYGAME.state={player:${player},`)) return false;
    p.swap('speed', /\*moveSpeed/, () => '*moveSpeed*__MYGAME.speed');
    return true;
  }

  function menu(ui) {
    return {
      tabs: { player: [ui.slider('move speed', 'speed', [.5, 1, 2, 5], n => { M.speed = n; })] },
      ready: () => !!M.state,
      coop: () => false,
      active: () => true,
      canvas: () => document.querySelector('canvas'),
      mark() {},
      reset() { M.speed = 1; },
      tick(dt) {},
    };
  }

  window.__PT.run({ title: 'my menu', files: [/assets\/index-/], patch, menu });
})();
```

### how the game loads decides the hook
- **script files** (most games): set `files` to what needs patching. a regex matches the page's script tags, a string is a path like `'js/player.js'`. use `'index.html'` for small inline scripts.
- **one huge inline script** (over about 10 mb): leave out `files` and set `mark` to a string only the main script has.

### what `menu(ui)` returns
| field | what it does |
|---|---|
| `tabs` | tab name to a list of elements |
| `ready()` | the game has loaded and can be changed |
| `coop()` | true in a room with other people. everything switches off |
| `active()` | the player is in the game, not paused or in a menu |
| `canvas()` | the element that takes the mouse lock |
| `mark()` | runs before every cheat. back up the save the first time |
| `reset()` | puts every boost and toggle back |
| `tick(dt)` | runs every frame |
| `opened()` | optional, runs when the menu opens |

`ui` has `el, button, title, grid, check, slider, amount, say, fmt, cheat, keys, muteStats, resetAll, has`. the second argument of `check` and `slider` is a patch id: the control disables itself when that patch didn't match. run every change through `ui.cheat`.

## 3. test it
```
npm install
npm run check -- my-game --shot menu.png
npm run check -- my-game --eval "window.__MYGAME.speed = 5; window.__MYGAME.state.player.x"
```
it passes when the game is hooked, ready, and no patch is missing.

## 4. keep it current
`npm run outdated` lists every game whose live version isn't the tested one. run the check on those, fix the patterns that stopped matching, then set `tested` to the new version.

## rules
- singleplayer only. no cheats that touch other players, leaderboards or purchases
- keep modded runs out of the creator's stats with `ui.muteStats`
- back up the player's save before the first change
- never commit a game's own code or files, only the patterns that match it
- match on the shape of the code, not on minified names, since those change every build
