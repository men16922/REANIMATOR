# Devpost submission text (draft)

Category: **Resurrection**. Paste each section into the matching Devpost field.

- Live demo: https://dlr55kf9v2hn7.cloudfront.net (desktop Chrome, Edge, Firefox or Safari with WebGL2); phones get touch controls in landscape
- Code: https://github.com/men16922/REANIMATOR (MIT)
- Video: https://youtu.be/TvyT1M4yLzY

## Short description (tagline)

A new 3D metroidvania in your browser, plus a Physics Lab that checks restored 1996 *Abuse* movement code against recordings of the original game.

## Who it is for

People who like run-and-gun and metroidvania games and can play it in a browser, and people curious how a 1996 game's movement can be rebuilt and checked instead of imitated. What they get: a playable three-stage game, and a Lab where the restoration claim can be tested (including a demo mutation that makes it fail). We have not measured player numbers, enjoyment or any productivity effect.

## Inspiration

*Abuse* (Crack dot Com, 1996) was a DOS run-and-gun with mouse aim and a headlamp in the dark. Its movement felt unlike anything else, and that feel is what usually gets lost in remakes. We wanted to bring it back as a game people can play today, and to prove that the feel survived instead of just claiming it.

## What it does

REANIMATOR has two parts. The **Physics Lab** replays movement code restored from the 1996 DOS game *Abuse* next to the original run log and compares 11 fields at every logged tick with zero tolerance (three development scenarios and one sealed holdout). The **3D game** is a new design that began with that research and has its own 60 Hz movement.

In the 3D game you wake in a sealed cryo station, fight down to the reactor, break the Core Warden and escape a 90-second meltdown. Two more stages follow (Foundry Line, Reactor Spire), each with its own boss.

- Six connected sectors with weapon-locked doors, hidden walls and ability gates (Thruster Boots, Crawl Slide, Scan Lens and more).
- Six weapons, a dash, a melee counter, three bosses with telegraphed phases.
- Music and sound are synthesised at runtime; there are no audio files.
- **Touch controls on phones** in landscape (see the note under "What it does").
- **Classic View** (`V`): a 320x200, 256-colour dithered render of the same scene.
- **Physics Lab** (Extras menu): the original 1996 movement log next to a replay of the restored movement code (`motion.ts`, not the 3D game's own movement). A mutation mode changes one constant and shows the check failing.

**Mobile:** the same URL works in a phone browser held in landscape, with on-screen touch controls (left stick: run, up to jump, down to drop; right stick: aim and fire, with Aim assist on; JUMP and DASH, plus USE, CTR and SCAN only when they apply). It was tested in emulated touch mode and an Android emulator, not on a physical phone, so desktop with keyboard and mouse is still the recommended way to judge it.

The two parts are separate. The Lab covers the restored 15 Hz movement code. The 3D game uses its own 60 Hz movement (`motion3d.ts`), designed for this game after studying the original's movement rules, and it is not compared against the original.

## How we built it

The resurrection part comes first. We analysed the *Abuse* DOS shareware 1.05 binary (LE executable converted to ELF, then decompiled), read the game's Lisp scripts, and recorded the original running in DOSBox with an instrumented harness. From that we rebuilt the player movement (run, jump, gravity, wall contact) in TypeScript. The restored engine matches the original log on all 11 measured fields at every logged tick in three development scenarios and one sealed holdout scenario that was never used for tuning. The 15 Hz tick is a design value; the original tick rate was not measured.

Starting from that research we designed a new 3D game with Three.js and WebGL2, with its own 60 Hz movement. The levels, enemies, bosses, art and music are original. Models came from Meshy. A release check fails the build if any original *Abuse* file ends up in it.

How Kiro helped, as problem -> feature -> result (details and evidence in `docs/KIRO_USAGE.md`):

- **Keeping verified physics from drifting across many agent sessions.** Problem: each new session could "fix" the restored engine to make a test pass. Used: an always-on steering file listing the sealed files and the restoration scope, a PostFileSave hook that runs `make check` when the engine or verifier is saved (4 runs logged on 2026-11-14, all exit 0), and a PreToolUse hook that blocks writes to sealed files (script tested by hand; no in-Kiro trigger recorded yet). Result: the restored engine and the holdout stayed untouched while the 3D game was built around them.
- **Building a large game without losing the thread.** Problem: five specs' worth of work (binary reference, restored motion, 2D slice, 3D, metroidvania). Used: Kiro specs with requirements/design/tasks (85 of 91 tasks checked; the open ones are human playtests and an MCP connection), and 14 rounds of parallel sub-agents, one git worktree each, merged by an integration agent that re-ran the gate. Result: the 3D game, three stages and three bosses, with `make check` as the common bar.
- **Bugs unit tests could not see.** Problem: invisible menus, SVG transforms overridden by CSS animations, an instanced buffer one lamp short. Used: the Playwright MCP to drive a real Chrome for screenshots and console checks; the Meshy MCP generated the 11-piece terrain kit. Result: those bugs were found and fixed. Not used: Kiro powers and property-based testing. The REA reverse-engineering tool ran as a CLI, not through Kiro.

## Challenges we ran into

- The original is a 32-bit DOS/4GW executable. Our decompiler only saw the stub until we wrote an LE-to-ELF converter that applies 17,885 fixups.
- Getting exact frame matches needed the fractional accumulators the original uses for falling and jumping. The first holdout run failed. We traced it to a single `yacel = 0` write in the binary, fixed the engine, then sealed a new holdout.
- Some bugs only showed in the browser and never in unit tests: SVG transforms overridden by CSS animations, an instanced buffer one lamp short, menus left invisible by an animation that never finished. Checking every round in a real browser caught them.

## Accomplishments that we're proud of

- Selected 1996 movement scenarios restored and verified tick by tick, zero tolerance, against logs of the original, including one sealed holdout. We do not claim anything beyond those four scenarios.
- A complete game with three stages, three bosses and three endings that runs at 60 fps in a browser.
- A deterministic simulation. Bots play every stage on every difficulty as part of `make check`, along with 768 unit tests.

## What we learned

A restoration needs a verification contract, not just a feeling of "close enough". That means sealed files, a holdout that is never tuned against, and a clear record of what was measured versus what was designed. Specs and steering kept that contract intact across many agent sessions.

## What's next

- Human playtests. So far every full playthrough was by a bot.
- Restoring more of the original's behaviour, such as weapon timing, using the same observe-and-verify loop.

## Prior work disclosure

Before the hackathon the author had built two unrelated projects. MYTHOS: BLACKOUT is a separate game; we read its design notes but reused no code or assets. REA is the author's MIT-licensed reverse-engineering tool; we used its CLI for the decompilation. The first commit in this repository is dated 2026-11-14, inside the submission period. Details are in `docs/PREEXISTING_WORK.md`.

## Built with

typescript, three.js, webgl2, webaudio, vite, node.js, kiro, meshy, playwright, ghidra, dosbox, aws-s3, aws-cloudfront
