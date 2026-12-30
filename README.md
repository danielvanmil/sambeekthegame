# ’t Duvelsklökske van Sambèk

A walking game in Brabants dialect, set in the real streets of Sambeek on Christmas night. The site is plain files with no build step.

## Run it locally

    python tools/server.py

On Windows you can also double-click `speul.bat`, which starts the server and opens the game.

Then open http://localhost:8765. Opening `index.html` directly does not work, because the page has to load `map.json`.

## Tasks

Nothing needs to be installed with npm; Node and Python are enough.

- `npm start`: play at http://localhost:8765
- `npm run tunnel`: play on a phone through a temporary public address
- `npm run check`: check all scripts for syntax errors
- `npm run map -- main.json trees.json river.json`: rebuild `site/map.json` and the blocks of houses in `site/tiles/` from Overpass API output
- `node tools/build-roofs.js`: add the measured roofs to `site/tiles/` again. Always run it after `npm run map`, which writes the houses without them

## Try it on a phone

Double-click `tunnel.bat` (or run `python tools/tunnel.py`). It starts the game, shows a QR code to scan and a temporary public https address. It works from any network and needs no account.

The tunnel is a separate program, so it stays open when you close the window or restart the game: start it again and the address is the same. Changes in `site/` need no restart at all: the game on the phone notices them within a few seconds and reloads itself. `npm run tunnel:stop` closes the tunnel. After that, or after the computer restarts, the next address is a new one.

Anyone with the address can open the game, including the Google key in `config.js`, while the game runs. The address can change, so a key with website restrictions must also allow `https://*.lhr.life/*`, or `https://*.trycloudflare.com/*` if you have cloudflared installed.

## Put it online

Upload the contents of `site/` to any static host, such as GitHub Pages, Netlify, Cloudflare Pages or your own web space.

## Switch on Google Street View

1. In the Google Cloud console, create a project with billing and enable the **Maps JavaScript API**.
2. Create an API key. Restrict it to your web address (Website restrictions) and to the Maps JavaScript API. Set a daily quota, because Google charges for use above its free allowance.
3. Copy `site/config.example.js` to `site/config.js` and put the key in it. Git ignores `config.js`, so upload it yourself when you put the game online.

The start screen button "Speul op Google Street View" then works, and you can switch views while playing. Set the key to `'DEV'` to try it without a key: Google then shows inverted colours and a watermark.

## Playing together

Players see each other without accounts. Positions, nicknames and waves travel through two free public MQTT servers (EMQX and HiveMQ), set in `site/multi.js`. Messages are encrypted with a key made from the group code, so only people with a group's link can read them. Photos are only sent inside a private group, and only if the player ticks the box. The public servers come without any guarantee. To use your own, add `servers: ['wss://...']` to `site/config.js`.

Chat works the same way: free text only inside private groups, fixed phrases (`PHRASES` in `site/multi.js`) elsewhere. Chat is not stored; newcomers do not see earlier messages. The fixed phrases also appear live on `/dashboard/`, without nicknames; messages in private groups are never sent there. Groups are private unless their maker puts them on the public list.

Multiplayer needs https or localhost, and does not work on the claude.ai page.

The overview "Wie is wor?" shows how many people play together and in which street of the game they are. Members of private groups are only counted: no name and no place. People who play alone connect to the same servers to be counted, also without name or place.

"Nor huis" asks the browser for the player's location after a tap. It stays in that browser. Homes in the village are moved to the nearest crossing, because other players can see where someone walks.

## Horses and shortcuts

The four horses and their speed, breath and colours are in `KINDS` in `site/horse.js`. The shortcuts ("Rap noar") are in `PLACES` in `site/game.js`: where you arrive and the point you look at.

## Counting

`/dashboard/` shows who is playing now. `site/tally.js` counts visits and a few events (game started or finished, solo, open village or group, horse chosen, De Stip visited) at https://danielm.goatcounter.com. It sends fixed words only, no names, groups or places, and only from the real addresses, so local and tunnel tests are not counted. The dashboard shows those numbers once "Allow adding visitor counts on your website" is on in the GoatCounter settings.

## Pilskes

Stories (1), tasks (2), the devil (3), Rim's secrets and the horse (1) earn pilskes; De Stip is the place to spend them. The ranks are in `RANKS` in `site/game.js`.

## Files

- `site/game.js`: story, tasks, controls and mini-games
- `site/world.js`: the 3D village. Houses, trees and hedges load per block of 320 m when a player comes near
- `site/sw.js`: keeps the game on the player's device, so later visits start without waiting. Add new files that load at the start to its `CORE` list
- `site/lang.js`: the Dutch version of every text, for players who choose Nederlands. A new text in the game needs a line here
- `site/pub.js`: De Stip, the pub for a break. Put your own photos in `site/stip/` as `1.jpg` to `8.jpg`
- `site/stories.js`: the 15 village stories in Sambèks and Dutch, with their places and sources. Correct them here
- `site/google.js`: Street View mode
- `site/multi.js`: playing together
- `site/zammeks.js`: word list that checks if chat messages are in Sambèks
- `site/map.json`: streets, buildings and water, made by `tools/build-map.js` from Overpass API output

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL).

Roof shapes and building years: 3DBAG by the 3D geoinformation research group (TU Delft) and 3DGI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), simplified to whole centimetres.

© 2026 Daniel van Mil, [dvanmil@gmail.com](mailto:dvanmil@gmail.com)
