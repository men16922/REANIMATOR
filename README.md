# REANIMATOR

![REANIMATOR title screen](public/og-image.png)

**A new 3D side-view sci-fi metroidvania that runs in your browser, plus a Physics Lab that checks restored movement code from the 1996 DOS game *Abuse* against recordings of the original.**

Two separate parts: the **Physics Lab** (restoration, verified against the original run logs) and the **3D game** (new design that started from that research and uses its own 60 Hz movement). Who it is for: players of run-and-gun / metroidvania games, and people interested in how a 1996 game's movement can be rebuilt and checked rather than just imitated.

- **Play live:** https://dlr55kf9v2hn7.cloudfront.net (desktop WebGL2 browser; phones get touch controls in landscape)
- **Trailer:** https://youtu.be/TvyT1M4yLzY
- **Guides:** [Judges' guide](docs/JUDGES.md) · [Kiro usage](docs/KIRO_USAGE.md)
- **Judges, 2 minutes:** open the live app, press **Play** (move `A`/`D`, jump `W`/`Space`, aim and fire with the mouse), then open **Extras > Physics lab** and tick **Demo mutation** to see the check fail.

You wake in a sealed cryo station. Something below keeps the reactor burning. Reach the core, break it, and get out. Then take the Foundry Line and the Reactor Spire.

## Features

- **Three stages.** Stage 1 is a six-sector cryo facility with locked doors, hidden walls, ability gates, the three-phase Core Warden and a Meltdown escape with three endings. Stage 2 (Foundry Line) ends with the Slag Foreman mini-boss. Stage 3 (Reactor Spire) adds Cryo Bulwarks, frost-shielded stalkers that shrug off Pulse and Scattergun fire from the front, and ends with the Spire Warden. Stages unlock in order and keep best times.
- **Metroid-style abilities:** Thruster Boots (double jump), Crawl Slide, Blast Core, Scan Lens, Thermal Plating and Energy Tanks.
- **Six weapons** (Pulse, Scattergun, Grenade, Rail-Cannon, Flamer, Rocket), a dash with brief invulnerability, a melee counter and a scan pulse.
- **Per-stage sound.** Music, ambience and effects are synthesised at runtime. Each stage re-voices the sector themes: the Foundry is lower and slower with anvil hits, the Spire is colder and brighter with glassy arpeggios.
- **Classic View** (press `V`): a 320x200, 256-colour dithered look with an optional CRT filter.
- **Physics lab** (Extras menu): the original *Abuse* movement log next to a replay of the restored `motion.ts` (not the 3D game's own movement), with a mutation mode that shows the check failing when one constant changes.
- Assist options, reduce flashing, gore level, three difficulties and a skippable tutorial you can replay.

## Screenshots

| Stage 1: Cryo Facility | Stage 2: Foundry Line | Stage 3: Reactor Spire |
|---|---|---|
| ![Stage 1 Airlock Bay (live CloudFront build)](docs/evidence/r27_first90/6-aws-cloudfront-play.png) | ![Stage 2 Slag Pits](docs/evidence/r26_fix/c-s2-slag.png) | ![Stage 3 Warden Arena](docs/evidence/r26_fix/c-s3-arena.png) |

| Slag Foreman wind-up | Spire Warden intro | Classic View (320x200) |
|---|---|---|
| ![Slag Foreman wind-up](docs/evidence/r21_foreman/foreman_telegraph_after.png) | ![Spire Warden intro card](docs/evidence/r21_stage3/spire_warden_intro_card.png) | ![Classic View 320x200 dithered mode](docs/evidence/showcase/classic.png) |

![Physics lab: original log and engine replay](docs/evidence/showcase/lab.png)

## Controls

| Key | Action |
|---|---|
| `A` `D` | Run |
| `W` / `Space` | Jump (twice with Thruster Boots) |
| `S` | Drop through grates |
| `Shift` | Dash |
| `Ctrl` | Sneak |
| Mouse, left click | Aim and fire (hold to charge the Rail-Cannon) |
| `1`-`6` / `Q` | Weapons |
| `E` | Headlamp |
| `X` | Counter |
| `Z` | Scan pulse |
| `F` | Save station or console |
| `Tab` | Sector map |
| `V` | Classic View |
| `Esc` | Pause (full controls and settings) |

## The Abuse restoration, and what it covers

The project started as a reverse-engineering exercise on the *Abuse* DOS shareware 1.05 binary. The player movement physics (run, jump, gravity, wall contact) were rebuilt in `src/engine/motion.ts` from binary analysis, the game's Lisp scripts and recorded runs of the original. The restored engine replays three development scenarios (S1, S2, S3) and one sealed holdout scenario (M05) with an exact match on all 11 measured fields at every logged tick (zero tolerance). The 15 Hz tick is a design value; the original tick rate was not measured.

That is the whole scope of the restoration, and it is exercised by the Physics Lab (`src/ui/lab.ts`, `tools/reference/scenario.ts`, `src/engine/motion.ts`). The 3D game does not run `motion.ts`: it runs `src/game3d/world3d.ts` on `src/engine/motion3d.ts`, a separate 60 Hz capsule movement system written for this game after studying the original's movement rules, and it is not compared against any original log. The 3D game is new design: the levels, enemies, weapons, bosses, art, music and the 60 Hz 3D movement in `src/engine/motion3d.ts` are original work. No *Abuse* code, data or assets ship in the build, and a release check (`tools/release/check-dist.ts`) fails the build if any do. The verification rules are in [docs/reference/VERIFICATION_CONTRACT.md](docs/reference/VERIFICATION_CONTRACT.md).

## System requirements

A desktop browser with WebGL2 (current Chrome, Edge, Firefox or Safari), a keyboard and mouse (or gamepad), and a GPU from the last ten years.

**Phones and tablets:** open the same URL in the mobile browser and hold the device in landscape. The game fills the screen and on-screen touch controls appear automatically: the left stick runs (push up to jump, down to drop), the right stick aims and fires (Aim assist starts on), JUMP and DASH stay on screen, and USE, CTR and SCAN appear only when there is something to use, counter or scan. Tap a weapon or LIGHT on the HUD to switch. Tested so far only in emulated touch mode and an Android emulator, not on a physical phone. An optional Android/iOS WebView wrapper of the same web build is in [`mobile/`](mobile/README.md).

## Run from source

Node 26.12.1 or newer is required.

```bash
npm install
npm run dev        # development server at http://localhost:5173
npm run build      # production build in dist/
make check         # type check, unit tests, bot playthroughs, reachability, build, dist guard
make release       # runs all checks, then writes release/reanimator-<version>-web.zip
```

Production builds (`npm run build` and the live demo) strip debug hooks. Debug hooks are enabled automatically in `npm run dev`, or in a `make smoke-build` (`VITE_DEBUG_HOOKS=1`, output in `dist-debug/`) opened with `?debug=1`.

## Tests

`make check` runs the TypeScript check, 768 unit tests, the movement replays against the original logs, deterministic bot playthroughs of all three stages on every difficulty, reachability checks for every gate and secret, a production build and the dist guard. The simulation is deterministic, so bot results are pinned to the tick.

## How it was built

Development used Kiro (spec-driven tasks, steering rules and agent hooks) for planning, implementation and the verification gate; see [docs/KIRO_USAGE.md](docs/KIRO_USAGE.md). Character and prop models were generated with Meshy.

## Credits and licenses

Built with TypeScript, Three.js (MIT), Vite and WebAudio. Music and effects are synthesised at runtime. The run-and-gun feel nods to *Abuse* (1996); no assets from that game are included. Code is MIT licensed, see [LICENSE](LICENSE); what the license covers is in [NOTICE.md](NOTICE.md). Release notes are in [CHANGELOG.md](CHANGELOG.md).
