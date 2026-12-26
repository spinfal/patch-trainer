# patch trainer

singleplayer mod menus for games on [patch.gg](https://patch.gg). open a supported game, press insert or `` ` ``, and the menu is there.

not made by or connected to patch.

## install
1. [download the repo](https://github.com/spinfal/patch-trainer/archive/refs/heads/main.zip) and unzip it somewhere it can stay
2. open `chrome://extensions`, turn on developer mode, click "load unpacked" and pick the `extension` folder
3. on the extension's details page, turn on **allow user scripts** (needs chrome 138 or newer)
4. click the extension once to load the menus, then reload any open patch.gg tabs

new menus show up on their own. you only need to reinstall when the extension itself changes.

## request a game
open a game that isn't supported yet and click **request mod menu**. it fills in a github issue for you to submit.

singleplayer only. menus switch themselves off in co-op, and online multiplayer games won't be added.

## what it runs
the extension downloads the menus in [`menus/`](menus) from this repo's main branch. each menu only runs inside its own game's frame. it sends nothing anywhere.

## add a game yourself
see [docs/adding-a-game.md](docs/adding-a-game.md).
