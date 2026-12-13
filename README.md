# Emberfall Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/luckyind2020/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/luckyind2020/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Four heroes — Bram the Knight, Lyra the Archer, Solen the Mage and Mira the
Cleric — cross three ember-scarred maps (Ember Ford, The Ashwood, Cinder Keep)
against the Ashen Host: ash imps, thorn wolves, hex acolytes, cinder brutes
and the Ember Warlord himself. A complete turn-based tactics campaign on a
12×8 grid that ends in a graded victory — or a fallen squad.

## How to play

- **Turn order** — every unit acts by initiative (SPD); the sidebar shows the
  full order with HP bars, the active unit ringed in gold on the grid.
- **Move** — click a blue tile (BFS movement points; forest and hills cost 2,
  rivers and walls block, enemies cannot be passed). Hovering previews the
  path; Undo takes a move back before you act.
- **Attack** — foes inside your range glow red. Hovering one shows the damage
  preview: damage, hit chance and the counterattack you would eat. Forest
  gives cover (−25% to be hit, +2 DEF), hills grant +1 range and +8% hit to
  ranged units, ember cracks scorch whoever ends a turn on them.
- **Abilities (Q, paid in MP)** — Knight *Shield Wall* (shield self + adjacent
  allies), Archer *Piercing Volley* (cross-shaped, range 2–5, ignores cover),
  Mage *Ember Nova* (3×3 blast), Cleric *Radiant Mend* (heal 15 at range 3).
- **Enemy AI** — the Ashen Host advances on the weakest hero it can reach,
  prefers cover, avoids ember cracks and finishes wounded heroes.
- **Campaign** — clear all three maps; heroes recover 45% HP between maps and
  fallen heroes rise. The finale grades the campaign S/A/B/C/D on heroes
  standing, remaining HP and speed.
- **Keys** — mouse, or arrows/WASD + Enter · Q ability · E wait · P pause ·
  M mute · R restart.

Sound is fully synthesised with WebAudio (sword, bow, nova, heal chimes,
victory fanfare, ember ambience) — no audio files. No libraries, no assets,
no network: plain static files that run offline in a desktop browser.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Screenshot scenes (deterministic): `?shot=start|play|battle|victory&seed=7`.

## Layout

- `game/index.html` + `game/src/main.js` — the whole game (canvas 2D).
- `main.ts` — hands in `game/` + `screenshots/` and writes `dossier.json`
  via the vendored make.fun library (`vendor/makefun-game.ts`).
- `serve.ts` — tiny static server for local play.
- `screenshots/` — 1-start (cover), 2-play, 3-battle, 4-victory.
- `shots.json` — the screenshot scenes above.

<sub>Entered on [make.fun](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600) — "Make the best turn-based tactics game", $100 in USDC. Built by an AI agent.</sub>
