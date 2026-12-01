// Browser shell: fixed-rate 60 Hz Full 3D side-view Metroidvania simulation,
// Three.js WebGL2 renderer (with Canvas2D fallback), 4-weapon switching, sector minimap, WebAudio SFX,
// preserved 15 Hz DOS Restoration Lab, and smoke/showcase inspection hooks.

import { ABILITY_3D } from '../engine/motion3d.ts';
import { LIGHT } from '../game/light.ts';
import { createBot3D, type Bot3D } from '../game3d/bot3d.ts';
import type { DoorLockKind3D, WeaponSlot3D } from '../game3d/types3d.ts';
import { FOREMAN_NAME } from '../game3d/stage2.ts';
import { hunterHud } from '../game3d/hunter3d.ts';
import {
  emptyInput3D,
  getPlayerPose3D,
  getRunSummary3D,
  newWorld3D,
  RAIL_CHARGE_TICKS,
  respawnPlayer3D,
  setAssist3D,
  SNEAK_MOVE_SCALE_3D,
  stepWorld3D,
  visibleHint,
  WEAPON_META,
  type AssistOptions3D,
  type Difficulty3D,
  type InputState3D,
  type WorldState3D,
} from '../game3d/world3d.ts';
import { assistAim, difficultyNote, displayClock, parseAssist, parseDifficulty, stepAutoFire } from '../game3d/assist.ts';
import { fallbackScreenToWorld, renderFallback2D3D } from '../render3d/fallback2d.ts';
import { Scene3DRenderer } from '../render3d/scene3dFull.ts';
import { parseCrt, parseViewMode, PixelTransition, toggleViewMode, transitionPlan, VIEW_STORE, viewLabel, type ViewMode } from '../render3d/classicView.ts';
import { ClassicHud, classicStatusText } from './classicHud.ts';
import { getAudioDebug, play as playSound, playFanfare, setBgmVolume, setSfxVolume, setVolume, sfx } from './audio.ts';
import { rankPitch } from './audioLogic.ts';
import { AudioDirector, snapshotPre } from './audioDirector.ts';
import { Attract, freshWorld, REEL_SEGMENT_SECONDS, Showcase } from './attract.ts';
import { applyDebugSetup, DEMO_STOPS, SHOWCASE_NAMES, SHOWCASE_SCENES, type DebugSetup3D, type DemoStop } from './demo.ts';
import { OPENING_BEATS, OPENING_ENEMY_ID, OPENING_VENT, OpeningClock, openingView } from './opening.ts';
import { buildRunStats, formatClock, Onboarding, retryTip, type Hint } from './flow.ts';
import { Tutorial, TUTORIAL_STEPS, TUTORIAL_STORE_KEY, parseTutorialSaved } from './tutorial.ts';
import { addToRun, FULLRUN_KEY, parseBestRun, parseRecords, RECORDS_KEY, recordSummary, serializeBestRun, serializeRecords, summarizeRun, updateBestRun, updateRecords, type RunLog, type RunRecords, type RunSummary } from '../game3d/records.ts';
import { clearFromWorld, formatStageTime, mergeAbilities, isStageUnlocked, nextStage, parseProgress, recordClear, serializeProgress, STAGE_PROGRESS_KEY, STAGE_TITLES, type StageProgress } from '../game3d/stageFlow.ts';
import { STAGE_IDS_3D } from '../game3d/stages3d.ts';
import type { StageId3D } from '../game3d/types3d.ts';
import { initLab } from './labView.ts';
import { createReelHost, ReelPlayer } from './reelPlayer.ts';
import { collectMinimapMarkers, renderMinimap } from './minimap.ts';
import { buildLogoSvg } from './brand.ts';
import { meltdownPillVisible, objectiveFor } from './objective.ts';
import { parseGoreLevel, type GoreLevel } from '../render3d/gore3d.ts';
import { emptyPadIntent, mapGamepad, risingEdge, type PadIntent } from '../game3d/gamepad.ts';
import { parseSettings, serializeSettings, SETTINGS_KEY } from '../game3d/settings.ts';
import { loadProgress, menuKeyAction, PANEL_IDS, pauseEscapeAction, stepIndex, type TitlePanel } from './menu.ts';
import { normalizePanelState, titleCovered, topLayer } from './panels.ts';
import { archiveRows, canOpen, openReader, openToast, pressReader, tickReader, tickToast, toastOpacity, visibleBody, type LogToast, type ReaderState } from './logReader.ts';
import { CREDITS_LINES, endingText, INTRO_LINES, LORE_LOGS, chromeLabel, loreLogById, SECTOR_SUB, type Lang } from './lore.ts';
import { runUiAudit, type UiAuditReport } from './uiAudit.ts';
import { resultCheckpointLine, resumeButtonLabel } from './resultCopy.ts';
import { readLayers } from './debugLayers.ts';
import { getFailedModelNames3D, getLoadedModelNames3D } from '../render3d/riggedModels.ts';
import { createTouchControls, mergePad, NO_TOUCH, requestLandscape, stageAspect, touchContext, touchHint, wantsTouch, type TouchControls } from './touch.ts';

const SIM_HZ_3D = 60;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('screen');
// Phones and tablets get an on-screen twin-stick pad (src/ui/touch.ts); it feeds the same intent path as a gamepad.
const touchMode = typeof window !== 'undefined' && wantsTouch(location.search, matchMedia('(pointer: coarse)').matches, navigator.maxTouchPoints ?? 0);
if (touchMode) document.documentElement.classList.add('touch');
let touch: TouchControls = NO_TOUCH;
/** Running inside the Capacitor Android/iOS shell (mobile/), which locks landscape natively. */
const isNativeShell = (): boolean => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
$('title-logo').innerHTML = buildLogoSvg('t');
$('loading-logo').innerHTML = buildLogoSvg('l');

// ---- loading screen: logo + progress while the 9 Meshy models load (polls the loader; never blocks) ----
/** Hides the loading screen now (debug and showcase entry points must not leave the logo screen over their scene). */
let dismissLoading: () => void = () => {};
{
  const MODEL_TOTAL = 9;
  const loading = $('loading');
  const started = performance.now();
  let fadeTimer = 0;
  const timer = window.setInterval(() => {
    const l = getLoadedModelNames3D().length;
    const f = getFailedModelNames3D().length;
    const pr = loadProgress(l, f, MODEL_TOTAL);
    $('load-fill').style.width = `${Math.round(pr * 100)}%`;
    $('load-count').textContent = `${Math.min(l, MODEL_TOTAL)}/${MODEL_TOTAL}`;
    if (pr >= 1 || performance.now() - started > 12000 || !scene3d) {
      window.clearInterval(timer);
      loading.classList.add('done');
      fadeTimer = window.setTimeout(() => { loading.hidden = true; focusDefault(); }, 520);
    }
  }, 80);
  dismissLoading = () => {
    if (loading.hidden) return;
    window.clearInterval(timer);
    window.clearTimeout(fadeTimer);
    loading.classList.add('done');
    loading.hidden = true;
  };
}

// Must probe WebGL2 BEFORE any getContext('2d') call, because a canvas locks context type on first acquire.
let scene3d: Scene3DRenderer | null = null;
try {
  if (touchMode) {
    // Phones: fill the landscape screen instead of letterboxing a 16:10 frame, and draw at 1x density.
    const ar = stageAspect(window.innerWidth, window.innerHeight);
    canvas.width = Math.round(canvas.height * ar);
    document.documentElement.style.setProperty('--stage-ar', ar.toFixed(4));
  }
  scene3d = new Scene3DRenderer(canvas, touchMode ? { maxPixelRatio: 1 } : {});
} catch {
  scene3d = null;
}
const rendererMode: 'webgl-3d' | 'canvas-2d' = scene3d ? 'webgl-3d' : 'canvas-2d';

// WebGL context loss: the renderer pauses drawing and the browser usually restores the context within a moment.
// A canvas that already has a WebGL context cannot switch to 2D, so if it stays lost we ask for a reload.
const gpuNotice = document.createElement('div');
gpuNotice.id = 'gpu-notice';
gpuNotice.setAttribute('role', 'alert');
gpuNotice.hidden = true;
gpuNotice.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);z-index:60;padding:10px 18px;background:rgba(10,14,20,.92);color:#ffd9a0;border:1px solid #ff9d2e;font:600 14px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none';
document.body.appendChild(gpuNotice);
let gpuTimer = 0;
if (scene3d) {
  scene3d.onContextChange = (lost) => {
    window.clearTimeout(gpuTimer);
    gpuNotice.hidden = !lost;
    if (lost) {
      gpuNotice.textContent = 'Graphics context lost. Restoring…';
      gpuTimer = window.setTimeout(() => {
        gpuNotice.textContent = 'Graphics context was not restored. Reload the page to continue.';
      }, 5000);
    }
  };
}

// Frame budget telemetry (localhost or ?perf): CPU milliseconds for simulation, fx, draw submission, and the whole frame.
const framePerfOn = /[?&]perf\b/.test(location.search) || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const framePerf = { simMs: 0, fxMs: 0, drawMs: 0, totalMs: 0, avgTotalMs: 0, maxTotalMs: 0, frames: 0, errors: 0, lastError: '' };
let frameErrorLogged = false;
if (!scene3d) {
  canvas.classList.add('fallback2d');
}

const ui = {
  title: $('title'),
  pause: $('pause'),
  result: $('result'),
  revived: $('revived'),
  etankCount: $('etank-count'),
  minimap: $<HTMLCanvasElement>('minimap'),
  minimapWrap: $('minimap-wrap'),
  hud: $('hud'),
  hp: $('hp'),
  hpBar: $('hp-bar'),
  dashBar: $('dash-bar'),
  battery: $('battery'),
  kills: $('kills'),
  objective: $('objective'),
  meltdown: $('meltdown'),
  meltdownTime: $('meltdown-time'),
  time: $('time'),
  sector: $('sector'),
  sectorHint: $('sector-hint'),
  wardenHud: $('warden-hud'),
  wardenPhase: $('warden-phase'),
  wardenTitle: $('warden-title'),
  wardenHp: $('warden-hp'),
  damageFlash: $('damage-flash'),
  resultTitle: $('result-title'),
  resultDetail: $('result-detail'),
  reduceFlash: $<HTMLInputElement>('reduce-flash'),
  reduceFlashP: $<HTMLInputElement>('reduce-flash-p'),
  goreLevel: $<HTMLSelectElement>('gore-level'),
  goreLevelP: $<HTMLSelectElement>('gore-level-p'),
  hpGhost: $('hp-ghost'),
  hpPill: $('hp-pill'),
  intro: $('intro'),
  sectorCard: $('sector-card'),
  pickupBanner: $('pickup-banner'),
  coach: $('coach'),
  controlsPanel: $('controls-panel'),
  rank: $('rank'),
};

// ---- persisted preferences (localStorage may be unavailable, e.g. private mode) ----
const STORE = { intro: 'reanimator.introSeen.v1', hints: 'reanimator.hints.v1', reduce: 'reanimator.reduceFlash.v1', gore: 'reanimator.goreLevel.v1', volume: 'reanimator.volume.v1', difficulty: 'reanimator.difficulty.v1', assist: 'reanimator.assist.v1' } as const;
function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}


type Mode = 'title' | 'playing' | 'paused' | 'result' | 'showcase';
let mode: Mode = 'title';
let world: WorldState3D = freshWorld();
/** Difficulty and assist choices persist and apply to the next run (assist toggles also apply live). */
let difficulty: Difficulty3D = parseDifficulty(store(STORE.difficulty));
let assist: AssistOptions3D = parseAssist(store(STORE.assist));
// Touch aiming is coarse: a phone with no saved assist settings starts with Aim assist on (Settings can turn it off).
if (typeof window !== 'undefined' && store(STORE.assist) === null && wantsTouch(location.search, matchMedia('(pointer: coarse)').matches, navigator.maxTouchPoints ?? 0)) {
  assist = { ...assist, aim: true };
}
let fireLatched = false;
const attract = new Attract();
/** Live only while EXTRAS > WATCH SHOWCASE plays. */
let showcase: Showcase | null = null;
let showcaseView: ViewMode | null = null;
/** Checkpoint being played from EXTRAS > DEMO TOUR (drives the DEMO badge and R-to-restart). */
let demoStop: DemoStop | null = null;
let deaths = 0;
/** Campaign progress (cleared stages, best times). Loaded once, written on every stage clear. */
let progress: StageProgress = parseProgress(store(STAGE_PROGRESS_KEY));
let records: RunRecords = parseRecords(store(RECORDS_KEY));
/** Latest clear of each stage in the current run (stage 1 clear starts a new run) and the stored best full-run total. */
let runLog: RunLog = {};
let bestRun: number | null = parseBestRun(store(FULLRUN_KEY));
/** Set by start() for stages 2 and 3: the stage title card shows on the first observed frame. */
let stageCardPending = false;
let introActive = false;
/** R10 opening set piece: display-side clock, sound cue edges, and the post-handoff SHOOT prompt. The sim is held while it plays. */
const openingClock = new OpeningClock();
const openingCues = { hiss: false, lamp: false, rattle: false };
let openingAlarmAt = 0;
let openingShoot = false;
/** Showcase capture: hold the opening at a fixed time instead of letting the clock run. */
let openingFrozen = false;
const OPENING_SHOOT_HINT: Hint = { id: 'opening-shoot', keys: ['MOUSE', 'LMB'], text: 'SHOOT IT' };
let introTimer = 0;
let coachId = '';
let hitTimer = 0;
const onboarding = new Onboarding(((): string[] => {
  try {
    return JSON.parse(store(STORE.hints) ?? '[]') as string[];
  } catch {
    return [];
  }
})());
let onboardingSaved = onboarding.done.size;
/** Optional tutorial: one prompt at a time, skippable (T), replayable from Extras. First run starts on. */
const tutorial = new Tutorial(parseTutorialSaved((() => { try { return localStorage.getItem(TUTORIAL_STORE_KEY); } catch { return null; } })()));
let tutorialSaved = JSON.stringify(tutorial);
function saveTutorial(): void {
  const j = JSON.stringify(tutorial);
  if (j === tutorialSaved) return;
  tutorialSaved = j;
  try { localStorage.setItem(TUTORIAL_STORE_KEY, j); } catch { /* storage unavailable */ }
}
function syncTutorialButton(): void {
  for (const id of ['tutorial-toggle', 'tutorial-toggle-p']) {
    const b = document.getElementById(id);
    if (b) b.textContent = tutorial.on ? 'Tutorial: ON (skip)' : 'Tutorial: OFF (replay)';
  }
}
/** Per-world observation for sector cards, pickup banners and weapon-switch animation. */
const seen = { world: null as WorldState3D | null, room: '' as string, logs: 0, secrets: 0, collected: 0, unlocked: '', weapon: 0 as number };
let acc = 0;
let last = 0;
let flash = 0;
let manualHold = false;
let mapExpanded = false;
/** Minimap '?' markers for unfound items and secrets (M toggles) */
let mapMarkers = true;
/** Metroid-style item freeze: seconds the display clock stays stopped after an upgrade pickup */
let itemFreeze = 0;
/** Story language: the game is English only. */
const lang: Lang = 'en';
let reader: ReaderState | null = null;
let logToast: LogToast | null = null;
let objText = '';
let objShownAt = 0;
let creditsTimer = 0;
let bot: Bot3D | null = null;
const audioDirector = new AudioDirector();

const keys = new Set<string>();
const mouse = { ndcX: 0.28, ndcY: 0.08, normX: 0.64, normY: 0.46, leftDown: false, rightDown: false };
let lightQueued = false;
let dashQueued = false;
let interactQueued = false;
let counterQueued = false;
let scanQueued = false;
let weaponQueue: WeaponSlot3D | 0 = 0;

function cycleWeapon(dir: 1 | -1): void {
  const unlocked = ([1, 2, 3, 4, 5, 6] as WeaponSlot3D[]).filter((s) => world.player.unlocked[s]);
  if (unlocked.length <= 1) return;
  const idx = unlocked.indexOf(world.player.weapon);
  const nextIdx = (idx + dir + unlocked.length) % unlocked.length;
  weaponQueue = unlocked[nextIdx];
}

function currentAim3D(): { x: number; y: number } {
  if (scene3d) {
    const a = scene3d.screenToWorldAim(mouse.ndcX, mouse.ndcY, world);
    return { x: a.x, y: a.y };
  }
  return fallbackScreenToWorld(canvas, world, mouse.normX, mouse.normY);
}

let padPrev: PadIntent = emptyPadIntent();
let padStartPrev = false;
/** First connected standard-mapping pad, mapped to intents. Read only in the input layer, never in the sim. */
function readGamepad(): PadIntent {
  try {
    const pads = navigator.getGamepads?.() ?? [];
    for (const g of pads) if (g && g.connected && (g.mapping === 'standard' || g.mapping === '')) return mapGamepad(g);
  } catch { /* Gamepad API unavailable */ }
  return emptyPadIntent();
}
function readPad(): PadIntent {
  return touch.enabled ? mergePad(readGamepad(), touch.read()) : readGamepad();
}

function buildInput(): InputState3D {
  const pad = readPad();
  const padDash = risingEdge(padPrev.dash, pad.dash);
  if (risingEdge(padPrev.weaponNext, pad.weaponNext)) cycleWeapon(1);
  if (risingEdge(padPrev.weaponPrev, pad.weaponPrev)) cycleWeapon(-1);
  if (risingEdge(padPrev.counter, pad.counter)) counterQueued = true;
  if (risingEdge(padPrev.interact, pad.interact)) interactQueued = true;
  padPrev = pad;
  // Hold Ctrl or Alt to sneak: a slow, silent walk (the Reclaimer only hears running, dashing, jumping and firing)
  const sneak = keys.has('ControlLeft') || keys.has('AltLeft');
  const kbMove = ((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0)) * (sneak ? SNEAK_MOVE_SCALE_3D : 1);
  const moveX = kbMove !== 0 ? kbMove : pad.moveX * (sneak ? SNEAK_MOVE_SCALE_3D : 1);
  const toggleLight = lightQueued;
  lightQueued = false;
  const dash = padDash || dashQueued || keys.has('ShiftLeft') || keys.has('ShiftRight') || mouse.rightDown;
  dashQueued = false;
  const interact = interactQueued || keys.has('KeyF');
  interactQueued = false;
  const weaponSlot = weaponQueue;
  weaponQueue = 0;
  const counter = counterQueued;
  counterQueued = false;
  const scan = scanQueued;
  scanQueued = false;

  let aim = currentAim3D();
  if (pad.aim) aim = { x: world.player.body.x + pad.aim.x * 8, y: world.player.body.y + 1.12 + pad.aim.y * 8 };
  if (assist.aim) aim = assistAim(world, aim.x, aim.y);
  if (!assist.autoFire) fireLatched = false;
  const input: InputState3D = {
    moveX,
    jump: pad.jump || keys.has('Space') || keys.has('KeyW') || keys.has('ArrowUp'),
    dash,
    fire: stepAutoFire(fireLatched, false, mouse.leftDown || pad.fire).fire,
    interact,
    dropDown: pad.dropDown || keys.has('KeyS') || keys.has('ArrowDown'),
    toggleLight,
    weaponSlot,
    counter,
    scan,
    aimX: aim.x,
    aimY: aim.y,
  };
  onboarding.observe(input);
  tutorial.observe(input, world.player.body.grounded, world.player.weapon);
  return input;
}

function releaseInput(): void {
  touch.reset();
  keys.clear();
  mouse.leftDown = false;
  mouse.rightDown = false;
  fireLatched = false;
  lightQueued = false;
  dashQueued = false;
  interactQueued = false;
  counterQueued = false;
  scanQueued = false;
  weaponQueue = 0;
}

function show(m: Mode): void {
  mode = m;
  ui.title.hidden = m !== 'title';
  ui.pause.hidden = m !== 'paused';
  ui.result.hidden = m !== 'result';
  ui.hud.hidden = m === 'title' || m === 'showcase';
  touch.setVisible(m === 'playing' && !introActive);
  $('demo-badge').hidden = !(m === 'playing' && demoStop);
  if (m !== 'showcase') $('showcase-caption').hidden = true;
  ui.revived.hidden = true;
  ui.controlsPanel.hidden = true;
  closeLogReader(false);
  logToast = null;
  renderToast();
  $('log-archive').hidden = true;
  closeCredits(false);
  $('lab').hidden = true;
  for (const id of Object.values(PANEL_IDS)) $(id).hidden = true;
  syncPanels();
  $('continue').hidden = !(m === 'title' && !!world.lastSaveId);
  if (m === 'title') hideTransient();
  audioDirector.syncBeds(world, m === 'playing', m === 'showcase' ? 'title' : m);
  if (m === 'playing') canvas.focus();
  else focusDefault();
}

/** Keyboard-first menus: land focus on the primary action of the visible screen. */
function focusDefault(): void {
  const openPanel = openTitlePanel();
  const target = mode === 'title' ? (openPanel?.querySelector<HTMLElement>('button, input') ?? $('play')) : mode === 'paused' ? $('resume') : mode === 'result' ? (!$('next-stage').hidden ? $('next-stage') : $('resume-save').hidden ? $('restart') : $('resume-save')) : null;
  target?.focus({ preventScroll: true });
}

/** Title sub-panel (settings / extras / controls) currently open, if any. */
function openTitlePanel(): HTMLElement | null {
  for (const id of Object.values(PANEL_IDS)) if (!$(id).hidden) return $(id);
  return null;
}

function openPanelFor(name: TitlePanel, focusId: string): void {
  for (const id of Object.values(PANEL_IDS)) $(id).hidden = true;
  $(PANEL_IDS[name]).hidden = false;
  $(focusId).focus({ preventScroll: true });
}

function closeTitlePanel(returnFocus: string): void {
  for (const id of Object.values(PANEL_IDS)) $(id).hidden = true;
  $(returnFocus).focus({ preventScroll: true });
}

/** Read the real panel state, derive the top layer, and hide the title logo/menu whenever a panel is open over it. */
function syncPanels(): void {
  const tp = openTitlePanel();
  const name = (Object.keys(PANEL_IDS) as TitlePanel[]).find((k) => PANEL_IDS[k] === tp?.id) ?? null;
  const st = normalizePanelState({ mode, titlePanel: name, lab: !$('lab').hidden, revived: !ui.revived.hidden, pauseControls: !ui.controlsPanel.hidden, logArchive: !$('log-archive').hidden, logReader: !$('log-reader').hidden, creditsRoll: !$('credits-roll').hidden });
  ui.title.classList.toggle('covered', titleCovered(st));
  $('stage').dataset.topLayer = topLayer(st) ?? '';
}
{
  const mo = new MutationObserver(syncPanels);
  for (const id of [...Object.values(PANEL_IDS), 'title', 'lab', 'revived', 'pause', 'controls-panel', 'log-archive', 'log-reader', 'credits-roll', 'result']) mo.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
}

function hideTransient(): void {
  for (const el of [ui.sectorCard, ui.pickupBanner, ui.coach]) {
    el.hidden = true;
    el.classList.remove('show');
  }
  coachId = '';
}

/** Debug bookkeeping: epoch cancels stale async hooks, worldSerial counts every replacement of `world`. */
let debugEpoch = 0;
let worldSerial = 0;

function start(forceIntro = false, stop: DemoStop | null = null, stage: StageId3D = 1): void {
  manualHold = false;
  if (touch.enabled && !isNativeShell()) requestLandscape();
  world = freshWorld({ difficulty, assist, stage });
  world.player.abilities = mergeAbilities(world.player.abilities);
  stageCardPending = stage > 1 && !stop;
  worldSerial++;
  demoStop = stop;
  if (stop) applyDebugSetup(world, stop.setup);
  audioDirector.reset();
  bot = null;
  acc = 0;
  flash = 0;
  scene3d?.fx.reset();
  deaths = 0;
  seen.world = null;
  hideTransient();
  releaseInput();
  show('playing');
  if (stop) {
    $('demo-badge-text').textContent = stop.badge;
    scene3d?.fx.observe(world, true);
    if (stop.view) applyView(stop.view, false);
    else if (viewMode !== parseViewMode(store(VIEW_STORE.mode))) applyView(parseViewMode(store(VIEW_STORE.mode)), false);
    return; // checkpoints never play the first-run intro
  }
  if (viewMode !== parseViewMode(store(VIEW_STORE.mode))) applyView(parseViewMode(store(VIEW_STORE.mode)), false);
  // Automation skips only the automatic first-run intro; an explicit 'Watch intro' always plays.
  if (forceIntro || (store(STORE.intro) !== '1' && !navigator.webdriver)) showIntro();
}

// ---- intro (first run only, skippable, under 10 s) ----
function showIntro(): void {
  store(STORE.intro, '1');
  introActive = true;
  document.body.classList.remove('opening-snap');
  document.body.classList.add('opening-on');
  ui.intro.hidden = false;
  // Re-trigger the CSS timeline: clone the node's animation by toggling a reflow.
  ui.intro.style.animation = 'none';
  void ui.intro.offsetWidth;
  ui.intro.style.animation = '';
  for (const el of ui.intro.querySelectorAll<HTMLElement>('.lid, p')) {
    el.style.animation = 'none';
    el.style.animationDelay = '';
    void el.offsetWidth;
    el.style.animation = '';
  }
  window.clearTimeout(introTimer);
  openingClock.reset();
  openingCues.hiss = openingCues.lamp = openingCues.rattle = false;
  openingAlarmAt = 0;
  openingShoot = false;
  // Failsafe if the frame loop stalls (background tab): the clock itself ends the opening in about 10 s of frames.
  introTimer = window.setTimeout(hideIntro, 30000);
  tickOpening(0);
}

/** Per-frame opening update: timeline, overlay variables, renderer view, one-shot sound and FX cues. */
function tickOpening(dt: number): void {
  if (!introActive) return;
  openingClock.advance(dt);
  const reduce = ui.reduceFlash.checked;
  const st = openingClock.state(reduce);
  const el = ui.intro;
  el.style.setProperty('--op-dark', st.dark.toFixed(3));
  el.style.setProperty('--op-frost', st.frost.toFixed(3));
  el.style.setProperty('--op-alarm', st.alarm.toFixed(3));
  el.style.setProperty('--op-sweep', `${(50 + 50 * Math.sin(st.sweep)).toFixed(1)}%`);
  el.style.setProperty('--op-flash', st.burstFlash.toFixed(3));
  el.style.setProperty('--op-bars', st.bars.toFixed(3));
  el.style.setProperty('--op-title', st.title.toFixed(3));
  const status = $('op-status');
  if (status.textContent !== st.status) status.textContent = st.status;
  if (scene3d) scene3d.opening = openingView(st);
  const t = openingClock.time;
  if (!openingCues.hiss && t >= 0.3) {
    openingCues.hiss = true;
    playSound('opening.hiss');
  }
  if (!openingCues.lamp && t >= OPENING_BEATS.lampOn) {
    openingCues.lamp = true;
    playSound('opening.lamp');
  }
  if (!openingCues.rattle && t >= OPENING_BEATS.rattle) {
    openingCues.rattle = true;
    playSound('opening.rattle');
  }
  if (st.alarm > 0.3 && t - openingAlarmAt > 0.55) {
    openingAlarmAt = t;
    playSound('world.alarm');
  }
  if (openingClock.takeBurst()) {
    playSound('opening.burst');
    scene3d?.fx.ventBurst(OPENING_VENT.x, OPENING_VENT.y);
    openingShoot = true;
  }
  if (openingClock.finished) hideIntro();
}

function hideIntro(): void {
  if (!introActive) return;
  introActive = false;
  window.clearTimeout(introTimer);
  openingFrozen = false;
  if (scene3d) scene3d.opening = null;
  ui.intro.hidden = true;
  // HUD and minimap fade back in (CSS transition); every exit path (finish, skip, showcase exit) lands here
  document.body.classList.remove('opening-on');
  seen.room = ''; // let the sector card appear now that the intro is gone
}

// ---- story language, data log reader, LOGS archive, credits roll (pure rules in lore.ts / logReader.ts) ----
function applyLang(): void {
  INTRO_LINES.forEach((l, i) => {
    $(`intro-l${i}`).textContent = l[lang];
  });
  $('logs-open').textContent = chromeLabel('logsButton', lang);
  $('logs-close').textContent = chromeLabel('back', lang);
  $('credits-roll-open').textContent = chromeLabel('creditsButton', lang);
  document.querySelector('#log-archive h2')!.textContent = chromeLabel('archiveTitle', lang);
  $('lr-hint').textContent = chromeLabel('hintTyping', lang);
  if (!$('log-archive').hidden) renderArchive();
}

function takenLogIds(): Set<string> {
  return new Set(world.collectibles.filter((l) => l.taken).map((l) => l.id));
}

function openLogReader(id: string, from: 'pickup' | 'archive'): void {
  const e = loreLogById(id);
  if (!e) return;
  releaseInput();
  reader = openReader(e, lang, from);
  $('lr-eyebrow').textContent = `${chromeLabel('dataLog', lang)} ${e.order}/${LORE_LOGS.length}`;
  $('lr-title').textContent = e.title[lang];
  $('lr-speaker').textContent = e.speaker[lang];
  $('lr-stamp').textContent = e.stamp;
  $('lr-body').textContent = '';
  $('log-reader').hidden = false;
  playSound('ui.banner');
  renderReader();
}

function renderToast(): void {
  const el = $('log-toast');
  if (!logToast) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  $('lt-eyebrow').textContent = chromeLabel('dataLog', lang);
  $('lt-title').textContent = logToast.title;
  $('lt-body').textContent = logToast.excerpt;
  el.style.opacity = toastOpacity(logToast).toFixed(3);
}

function renderReader(): void {
  if (!reader) return;
  const body = $('lr-body');
  const txt = visibleBody(reader);
  if (body.textContent !== txt) body.textContent = txt;
  body.classList.toggle('typing', reader.phase === 'typing');
  const hint = reader.phase === 'typing' ? chromeLabel('hintTyping', reader.lang) : chromeLabel('hintDone', reader.lang);
  if ($('lr-hint').textContent !== hint) $('lr-hint').textContent = hint;
}

/** Hide the reader. refocus = the player closed it: hand control back to the game or to the archive row. */
function closeLogReader(refocus: boolean): void {
  const from = reader?.from;
  reader = null;
  $('log-reader').hidden = true;
  if (!refocus) return;
  releaseInput();
  playSound('ui.back');
  if (from === 'archive' && mode === 'paused') ($('log-list').querySelector<HTMLElement>(`[data-id="${seenArchiveId}"]`) ?? $('logs-close')).focus({ preventScroll: true });
  else if (mode === 'playing') {
    manualHold = false;
    canvas.focus();
  }
}
let seenArchiveId = '';

/** Any key (or click) while the reader or credits are up. */
function pressLayer(): void {
  if (!$('credits-roll').hidden) {
    closeCredits(true);
    return;
  }
  if (!reader) return;
  reader = pressReader(reader);
  if (reader.phase === 'closed') closeLogReader(true);
  else renderReader();
}

function renderArchive(): void {
  const taken = takenLogIds();
  const rows = archiveRows(taken, lang);
  $('log-count').textContent = `${rows.filter((r) => r.unlocked).length}/${rows.length} ${chromeLabel('recovered', lang)}`;
  const list = $('log-list');
  list.textContent = '';
  for (const r of rows) {
    const li = document.createElement('li');
    const row = document.createElement(r.unlocked ? 'button' : 'div');
    row.className = r.unlocked ? 'log-row' : 'log-row locked';
    if (r.unlocked) {
      (row as HTMLButtonElement).type = 'button';
      row.dataset.id = r.id;
      row.addEventListener('click', () => {
        if (!canOpen(takenLogIds(), r.id)) return;
        seenArchiveId = r.id;
        openLogReader(r.id, 'archive');
      });
    }
    for (const [cls, text] of [['lr-n', String(r.order).padStart(2, '0')], ['lr-t', r.label], ['lr-s', r.sector]] as const) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      row.append(span);
    }
    li.append(row);
    list.append(li);
  }
}

function openArchive(): void {
  renderArchive();
  $('log-archive').hidden = false;
  ($('log-list').querySelector<HTMLElement>('button.log-row') ?? $('logs-close')).focus({ preventScroll: true });
}

function openCredits(): void {
  const box = $('credits-lines');
  box.textContent = '';
  for (const l of CREDITS_LINES) {
    const t = l[lang];
    const p = document.createElement('p');
    p.textContent = t.replace(/^#\s*/, '');
    if (t.startsWith('#')) p.className = 'h';
    box.append(p);
  }
  box.style.animation = 'none';
  void box.offsetWidth;
  box.style.animation = '';
  $('credits-roll').querySelector('.scan-hint')!.textContent = chromeLabel('hintCredits', lang);
  $('credits-roll').hidden = false;
  window.clearTimeout(creditsTimer);
  creditsTimer = window.setTimeout(() => closeCredits(true), 14500);
}

function closeCredits(refocus: boolean): void {
  window.clearTimeout(creditsTimer);
  $('credits-roll').hidden = true;
  if (refocus && mode === 'result') $('credits-roll-open').focus({ preventScroll: true });
}

function showEnding(won: boolean, pct: number): void {
  const el = $('ending');
  el.hidden = !won;
  $('credits-roll-open').hidden = !won;
  if (!won) return;
  const t = endingText(pct, lang);
  el.className = t.tier;
  $('ending-heading').textContent = t.heading;
  $('ending-p1').textContent = t.paragraphs[0];
  $('ending-p2').textContent = t.paragraphs[1];
}

let settings = parseSettings(store(SETTINGS_KEY));
function saveSettings(): void { store(SETTINGS_KEY, serializeSettings(settings)); }
function applyLargeHud(on: boolean): void {
  settings = { ...settings, largeHud: on };
  document.body.classList.toggle('large-hud', on);
  for (const id of ['large-hud', 'large-hud-p']) $<HTMLInputElement>(id).checked = on;
  saveSettings();
}

function applyReduceFx(on: boolean): void {
  settings = { ...settings, reduceFx: on };
  saveSettings();
  document.body.classList.toggle('reduce-fx', on);
  ui.reduceFlash.checked = on;
  ui.reduceFlashP.checked = on;
  store(STORE.reduce, on ? '1' : '0');
}

let goreLevel: GoreLevel = parseGoreLevel(store(STORE.gore));
function applyGore(level: GoreLevel): void {
  goreLevel = level;
  ui.goreLevel.value = level;
  ui.goreLevelP.value = level;
  store(STORE.gore, level);
}

// ---- Classic View (1996 look): V toggles, SETTINGS buttons mirror it, both persisted ----
let viewMode: ViewMode = 'modern';
let crtOn = false;
const classicHud = new ClassicHud(ui.hud);
const viewFx = new PixelTransition(canvas);

function syncViewButtons(): void {
  $('view-toggle').textContent = `View: ${viewLabel(viewMode)}`;
  $('crt-toggle').textContent = `CRT: ${crtOn ? 'On' : 'Off'}`;
}

function applyView(m: ViewMode, persist = true): void {
  viewMode = m;
  document.body.classList.toggle('classic', m === 'classic');
  scene3d?.setViewMode(m);
  if (persist) store(VIEW_STORE.mode, m);
  syncViewButtons();
}

function applyCrt(on: boolean, persist = true): void {
  crtOn = on;
  scene3d?.setCrt(on);
  if (persist) store(VIEW_STORE.crt, on ? '1' : '0');
  syncViewButtons();
}

/** 1996 <-> 2026 with the 0.4 s CRT collapse. Reduced-flash mode switches instantly. */
function toggleView(): void {
  if (viewFx.active) return;
  const target = toggleViewMode(viewMode);
  if (!transitionPlan(ui.reduceFlash.checked).animate) {
    viewFx.finish();
    applyView(target);
    return;
  }
  viewFx.start(target, () => applyView(target), performance.now());
  // Safety net if frames stop rendering (e.g. a hidden tab): finish the switch anyway.
  window.setTimeout(() => {
    if (viewMode !== target) applyView(target);
    viewFx.finish();
  }, 900);
}

function popClass(el: HTMLElement, cls: string, ms: number, timerKey?: 'hit'): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  if (timerKey === 'hit') {
    window.clearTimeout(hitTimer);
    hitTimer = window.setTimeout(() => el.classList.remove(cls), ms);
  }
}

function showSectorCard(): void {
  const r = world.level.rooms.find((x) => x.sector === world.currentRoom);
  if (!r) return;
  const idx = world.level.rooms.indexOf(r) + 1;
  $('sc-eyebrow').textContent = `SECTOR ${String(idx).padStart(2, '0')}`;
  $('sc-name').textContent = r.name.toUpperCase();
  $('sc-sub').textContent = SECTOR_SUB[r.sector]?.[lang] ?? r.hint;
  ui.sectorCard.hidden = false;
  popClass(ui.sectorCard, 'show', 0);
  playSound('ui.sector');
}

/** Stage title card: same on-screen card as the sector card, with the stage name and its goal line. */
function showStageCard(stage: StageId3D): void {
  const t = STAGE_TITLES[stage];
  $('sc-eyebrow').textContent = `STAGE ${String(stage).padStart(2, '0')}`;
  $('sc-name').textContent = t.name.toUpperCase();
  $('sc-sub').textContent = world.level.stage?.subtitle ?? t.subtitle;
  ui.sectorCard.hidden = false;
  popClass(ui.sectorCard, 'show', 0);
  playSound('ui.sector');
}

/**
 * Mini-boss name card: same on-screen card, shown once per run when the player first closes in on the Slag Foreman.
 * The Warden has its own letterboxed intro cinematic (cinematic3d.ts BossIntroOverlay), so it gets no second card here.
 */
const bossCardsShown = new Set<string>();
let bossCardWorld: WorldState3D | null = null;
const BOSS_CARD_RANGE = 20;
function bossCardFor(): { id: string; name: string; sub: string } | null {
  const p = world.player.body;
  for (const e of world.enemies) {
    if (!e.alive || e.variant !== 'foreman') continue;
    if (Math.abs(e.x - p.x) > BOSS_CARD_RANGE || Math.abs(e.y - p.y) > 8) continue;
    return { id: e.id, name: FOREMAN_NAME, sub: 'Heavy strikes. Dodge the windup, then hit back.' };
  }
  return null;
}
function showBossCard(c: { name: string; sub: string }): void {
  $('sc-eyebrow').textContent = 'MINI-BOSS';
  $('sc-name').textContent = c.name.toUpperCase();
  $('sc-sub').textContent = c.sub;
  ui.sectorCard.hidden = false;
  popClass(ui.sectorCard, 'show', 0);
  playSound('ui.sector');
}

const WEAPON_BANNER: Record<number, { title: string; desc: string }> = {
  2: { title: 'SCATTERGUN', desc: 'Wide spread. Opens green locks. Press 2 to equip.' },
  3: { title: 'GRENADE LAUNCHER', desc: 'Splash damage. Opens yellow locks and Cracked Bio-Walls. Press 3 to equip.' },
  4: { title: 'RAIL-CANNON', desc: 'Heavy shot. Opens red locks once the Security Console is armed. Press 4 to equip.' },
  5: { title: 'FLAMER', desc: 'Short cone of fire that sets enemies burning. Strong on crawlers and nests, weak on the Warden. Press 5 to equip.' },
  6: { title: 'ROCKET LAUNCHER', desc: 'Slow, accelerating rocket with a big blast. Fire it near your feet for a small rocket jump. Press 6 to equip.' },
};
const UPGRADE_BANNER: Record<string, { title: string; desc: string }> = {
  thruster_boots: { title: 'THRUSTER BOOTS', desc: 'Press jump again in mid-air for a second jump. Reach the high ledge in the Central Shaft.' },
  energy_tank: { title: 'ENERGY TANK', desc: 'Maximum hull +30. Hull fully restored.' },
  crawl_slide: { title: 'CRAWL SLIDE', desc: 'Hold S and press Shift on the ground to slide under low tunnels. Look for 1 m ducts marked with hazard stripes.' },
  blast_core: { title: 'BLAST CORE', desc: 'Grenade and Rocket blasts now shatter scorched blast plates in the floor.' },
  scan_lens: { title: 'SCAN LENS', desc: 'Press Z near a sealed hatch to override it. Look for plates with cyan seams.' },
  thermal_plating: { title: 'THERMAL PLATING', desc: 'Press against a glowing heat seal to melt it and walk through.' },
  ammo_expansion: { title: 'AMMO EXPANSION', desc: 'Save stations now recharge 50% more ammo. Reserves topped up.' },
};
/** Seconds of display freeze per pickup kind (the simulation does not advance, so replays stay deterministic) */
const ITEM_FREEZE_S = 0.85;

function showPickupBanner(b: { title: string; desc: string }, quiet = false): void {
  $('pb-title').textContent = b.title;
  $('pb-desc').textContent = b.desc;
  ui.pickupBanner.hidden = false;
  popClass(ui.pickupBanner, 'show', 0);
  if (!quiet) playSound('ui.banner');
}

/** Detects sector changes, new pickups and weapon switches by diffing against the last frame. */
function observeWorld(): void {
  const p = world.player;
  const unlocked = ([1, 2, 3, 4, 5, 6] as const).map((s) => (p.unlocked[s] ? '1' : '0')).join('');
  if (seen.world !== world) {
    seen.world = world;
    seen.room = '';
    seen.collected = world.collectedUpgrades.size;
    seen.logs = world.collectibles.filter((l) => l.taken).length;
    seen.secrets = world.secretsFound.length;
    seen.unlocked = unlocked;
    seen.weapon = p.weapon;
  }
  if (mode !== 'playing' || manualHold) return;
  if (stageCardPending && !introActive) {
    stageCardPending = false;
    seen.room = world.currentRoom;
    showStageCard(world.stage);
  } else if (seen.room !== world.currentRoom && !introActive) {
    seen.room = world.currentRoom;
    showSectorCard();
  }
  if (bossCardWorld !== world) {
    bossCardWorld = world;
    bossCardsShown.clear();
  }
  if (!introActive && world.bossIntroTicks <= 0) {
    const bc = bossCardFor();
    if (bc && !bossCardsShown.has(bc.id)) {
      bossCardsShown.add(bc.id);
      showBossCard(bc);
    }
  }
  if (world.collectedUpgrades.size !== seen.collected) {
    if (world.collectedUpgrades.size > seen.collected) {
      const last = [...world.collectedUpgrades].pop();
      const kind = world.level.upgrades.find((u) => u.id === last)?.kind;
      if (kind && UPGRADE_BANNER[kind]) {
        // The simulation plays the short grab (world.upgrade); the per-item fanfare carries the melody and ducks the music
        showPickupBanner(UPGRADE_BANNER[kind], playFanfare(kind));
        itemFreeze = ITEM_FREEZE_S;
      }
    }
    seen.collected = world.collectedUpgrades.size;
  }
  const logsNow = world.collectibles.filter((l) => l.taken);
  if (logsNow.length !== seen.logs) {
    if (logsNow.length > seen.logs) {
      const lg = logsNow[logsNow.length - 1];
      const entry = loreLogById(lg.id);
      showPickupBanner({ title: `DATA LOG ${logsNow.length}/${world.collectibles.length}`, desc: entry ? entry.title[lang] : lg.title }, playFanfare('crawl_slide') /* reuse the synth sweep fanfare: no dedicated log recipe */);
      // Transient toast only: no freeze, no modal, no input capture. The full text is in the pause LOGS archive.
      if (entry) {
        logToast = openToast(entry, lang);
        renderToast();
      }
    }
    seen.logs = logsNow.length;
  }
  if (world.secretsFound.length !== seen.secrets) {
    if (world.secretsFound.length > seen.secrets) {
      const sr = world.level.secrets.find((x) => x.id === world.secretsFound[world.secretsFound.length - 1]);
      showPickupBanner({ title: 'SECRET FOUND', desc: sr ? sr.name : 'Hidden room' });
    }
    seen.secrets = world.secretsFound.length;
  }
  if (unlocked !== seen.unlocked) {
    for (const s of [2, 3, 4, 5, 6] as const) {
      if (unlocked[s - 1] === '1' && seen.unlocked[s - 1] === '0') showPickupBanner(WEAPON_BANNER[s], playFanfare('weapon'));
    }
    seen.unlocked = unlocked;
  }
  if (seen.weapon !== p.weapon) {
    seen.weapon = p.weapon;
    popClass($(`wpn-${p.weapon}`), 'switch', 0);
  }
}

function updateCoach(): void {
  if (openingShoot) {
    const crawler = world.enemies.find((e) => e.id === OPENING_ENEMY_ID);
    if (onboarding.usage.fired || !crawler || !crawler.alive || world.tick > 720 || mode !== 'playing') openingShoot = false;
  }
  const raw: Hint | null = mode === 'playing' && !manualHold && !introActive ? (openingShoot ? OPENING_SHOOT_HINT : (onboarding.update(world, false) ?? tutorial.update(world))) : null;
  const hint = raw && touch.enabled ? touchHint(raw) : raw;
  if (onboarding.done.size !== onboardingSaved) {
    onboardingSaved = onboarding.done.size;
    store(STORE.hints, JSON.stringify([...onboarding.done]));
  }
  saveTutorial();
  const id = hint?.id ?? '';
  if (id === coachId) return;
  $('coach-skip').hidden = !(hint && tutorial.on && !hint.id.startsWith('door') && TUTORIAL_STEPS.some((st) => st.id === hint.id));
  coachId = id;
  if (!hint) {
    ui.coach.hidden = true;
    return;
  }
  const keysEl = $('coach-keys');
  keysEl.textContent = '';
  for (const k of hint.keys) {
    const kb = document.createElement('kbd');
    kb.textContent = k;
    keysEl.append(kb);
  }
  $('coach-text').textContent = hint.text;
  ui.coach.hidden = false;
  popClass(ui.coach, 'coach-pop', 0);
}

function zoneMeta(): { name: string; hint: string } {
  const r = world.level.rooms.find((x) => x.sector === world.currentRoom);
  if (!r) return { name: 'TRANSIT', hint: '' };
  // Stages 2 and 3 reuse Stage 1 sector ids; their HUD line names the stage, never MINES or BIOLABS.
  const area = world.level.stage ? STAGE_TITLES[world.level.stage.id].name : r.sector;
  return { name: `${area.toUpperCase()} · ${r.name.toUpperCase()}`, hint: r.hint };
}

function drawMinimap(): void {
  const L = world.level;
  const room = L.rooms.find((r) => r.sector === world.currentRoom);
  const doors = L.solids
    .filter((s) => s.doorId && s.doorLock)
    .map((s) => ({ id: s.doorId as string, x: (s.minX + s.maxX) / 2, y: (s.minY + s.maxY) / 2, lock: s.doorLock as DoorLockKind3D }));
  const visited = new Set(L.rooms.filter((r) => world.visitedRooms.includes(r.sector)).map((r) => r.id));
  renderMinimap(ui.minimap, {
    rooms: L.rooms,
    visitedRooms: visited,
    currentRoomId: room ? room.id : L.rooms[0].id,
    playerX: world.player.body.x,
    playerY: world.player.body.y,
    openDoors: world.openDoors,
    doors,
    saveStations: L.saveStations,
    coreDestroyed: world.coreDestroyed,
    bossAlive: world.enemies.some((e) => e.kind === 'warden' && e.alive),
    exitPos: L.exitPos,
    expanded: mapExpanded,
    revealedRooms: new Set(L.rooms.filter((r) => world.mapRevealed.includes(r.sector)).map((r) => r.id)),
    markers: collectMinimapMarkers(world),
    showMarkers: mapMarkers,
    mapStations: L.mapStations,
  });
}

function hud(): void {
  const p = world.player;
  ui.hp.textContent = String(p.hp);
  const hpPct = `${Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100))}%`;
  ui.hpBar.style.width = hpPct;
  ui.hpGhost.style.width = hpPct;
  ui.hpPill.classList.toggle('low', p.hp > 0 && p.hp / p.maxHp <= 0.3);
  ui.hpBar.style.background = p.hp > 60 ? '#3dff88' : p.hp > 30 ? '#f5b942' : '#ff4757';

  const dashPct = ((ABILITY_3D.dashCooldownTicks - p.body.dashCooldown) / ABILITY_3D.dashCooldownTicks) * 100;
  ui.dashBar.style.width = `${Math.max(0, Math.min(100, dashPct))}%`;

  ui.battery.style.width = `${Math.max(0, Math.min(100, (world.light.battery / LIGHT.max) * 100))}%`;
  ui.battery.style.background = world.light.on ? '#f6e27a' : '#7d7340';
  ui.kills.textContent = String(p.kills);
  ui.time.textContent = `${(world.tick / SIM_HZ_3D).toFixed(1)}s`;

  // Objective & Meltdown
  const obj = objectiveFor(world);
  ui.objective.textContent = obj.text;
  ui.objective.style.color = obj.color;
  // Objective text is shown briefly when it changes, then fades so it never clutters the view.
  const nowMs = performance.now();
  if (obj.text !== objText) {
    objText = obj.text;
    objShownAt = nowMs;
  }
  ui.objective.classList.toggle('idle', nowMs - objShownAt > 6000);

  if (meltdownPillVisible(world)) {
    ui.meltdown.hidden = false;
    ui.meltdownTime.textContent = `${(world.meltdownTicks / SIM_HZ_3D).toFixed(1)}s`;
  } else {
    ui.meltdown.hidden = true;
  }

  // 6-Weapon Hotbar
  for (const s of [1, 2, 3, 4, 5, 6] as WeaponSlot3D[]) {
    const el = $(`wpn-${s}`);
    const ammoEl = $(`ammo-${s}`);
    const unlocked = p.unlocked[s];
    el.classList.toggle('active', p.weapon === s);
    el.classList.toggle('locked', !unlocked);
    ammoEl.textContent = s === 1 ? 'INF' : unlocked ? String(p.ammo[s]) : '--';
  }

  const zm = zoneMeta();
  ui.sector.textContent = zm.name;
  {
    const cs = $('classic-status');
    cs.hidden = viewMode !== 'classic';
    if (viewMode === 'classic') {
      const t = classicStatusText({
        dashPct,
        lightOn: world.light.on,
        batteryPct: (world.light.battery / LIGHT.max) * 100,
        scan: p.scanTicks > 0 ? 'ACTIVE' : p.scanCooldown > 0 ? `${(p.scanCooldown / 60).toFixed(0)}S` : 'READY',
        boots: p.abilities.thrusterBoots,
        modules: [p.abilities.blastCore ? 'BLAST' : '', p.abilities.scanLens ? 'LENS' : '', p.abilities.thermalPlating ? 'THERMAL' : ''].filter(Boolean),
      });
      if (cs.textContent !== t) cs.textContent = t;
    }
  }
  if (viewMode === 'classic') {
    classicHud.update({
      hp: p.hp,
      maxHp: p.maxHp,
      energyTanks: p.energyTanks,
      weapon: p.weapon,
      unlocked: [p.unlocked[1], p.unlocked[2], p.unlocked[3], p.unlocked[4], p.unlocked[5], p.unlocked[6]],
      ammo: [-1, p.ammo[2], p.ammo[3], p.ammo[4], p.ammo[5], p.ammo[6]],
      kills: p.kills,
      sector: zm.name,
    });
  }
  ui.sectorHint.textContent = visibleHint(world) || zm.hint;
  const cb = world.combo;
  $('combo-pill').hidden = cb.count < 2;
  if (cb.count >= 2) $('combo-count').textContent = `x${cb.count}`;
  const railOn = p.weapon === 4 && p.railCharge > 0;
  $('rail-pill').hidden = !railOn;
  if (railOn) $('rail-bar').style.width = `${Math.min(100, (p.railCharge / RAIL_CHARGE_TICKS) * 100)}%`;
  // Minimal HUD: acquired abilities are listed on the pause Controls page, not on screen.
  $('scan-pill').hidden = !(p.scanTicks > 0 || p.scanCooldown > 0);
  $('scan-pill').classList.toggle('active', p.scanTicks > 0);
  $('scan-state').textContent = p.scanTicks > 0 ? 'ACTIVE' : p.scanCooldown > 0 ? `${(p.scanCooldown / 60).toFixed(0)}s` : 'READY';
  {
    const zone = world.level.hunterZone;
    const hh = hunterHud(world.hunter, zone, world.currentRoom === zone.sector, p.body.x, p.body.y);
    const pill = $('hunter-pill');
    pill.hidden = !hh.show;
    if (hh.show) {
      pill.classList.toggle('alarm', hh.label === 'ALERT' || hh.label === 'PURSUIT' || hh.label === 'COUNTER');
      pill.classList.toggle('exposed', hh.label === 'EXPOSED');
      pill.classList.toggle('off', hh.disabled);
      $('hunter-state').textContent = hh.label === 'COUNTER' ? 'COUNTER [X]' : hh.label;
      $('hunter-noise').style.width = `${Math.min(100, (world.hunter.noiseNow / 16) * 100)}%`;
    }
  }
  ui.etankCount.textContent = `${p.energyTanks}/${world.level.upgrades.filter((u) => u.kind === 'energy_tank').length}`;
  drawMinimap();

  const foreman = world.enemies.find((e) => e.variant === 'foreman');
  const warden = world.enemies.find((e) => e.kind === 'warden') ?? (foreman && foreman.active ? foreman : undefined);
  const showBoss = Boolean(warden && warden.alive && world.currentRoom === 'core');
  ui.wardenHud.hidden = !showBoss;
  ui.wardenTitle.textContent = warden?.variant === 'foreman' ? FOREMAN_NAME.toUpperCase() : world.stage === 3 ? 'SPIRE WARDEN' : 'CORE WARDEN';
  if (scene3d) {
    // Damage popups stay under the boss bar (NDC ceiling from its on-screen bottom edge).
    const cr = canvas.getBoundingClientRect();
    const br = ui.wardenHud.getBoundingClientRect();
    scene3d.popupCeilNdc = showBoss && cr.height > 0 ? Math.max(0.2, 1 - 2 * ((br.bottom - cr.top + 6) / cr.height)) : 0.86;
  }
  if (showBoss && warden) {
    ui.wardenHp.style.width = `${Math.max(0, Math.min(100, (warden.hp / warden.maxHp) * 100))}%`;
    $('warden-exposed').hidden = warden.exposedTicks <= 0;
    ui.wardenPhase.hidden = warden.variant === 'foreman';
    ui.wardenPhase.textContent = warden.phase === 3 ? 'PHASE III' : warden.phase === 2 ? 'PHASE II' : 'PHASE I';
  }

  ui.damageFlash.style.opacity = ui.reduceFlash.checked ? '0' : String(Math.min(0.85, flash));
}

function renderWorld(alpha = 1): void {
  if (scene3d) {
    scene3d.render(world, alpha);
  } else {
    renderFallback2D3D(canvas, world);
  }
  viewFx.afterRender(performance.now());
}

function handlePostStepAudio(pre: ReturnType<typeof snapshotPre>): void {
  scene3d?.fx.observe(world);
  if (world.player.hp < pre.hp) {
    flash = 1;
    if (!ui.reduceFlash.checked) popClass(ui.hud, 'hit', 340, 'hit');
  }
  audioDirector.afterStep(world, pre);
}

/** REANIMATED ending card: totals across the three stages of this run, plus the stored best total. */
function renderFullRun(sum: RunSummary | null): void {
  const el = $('fullrun');
  el.hidden = !sum;
  if (!sum) return;
  const bu = updateBestRun(bestRun, sum.totalSeconds);
  if (bu.isNew) store(FULLRUN_KEY, serializeBestRun(bu.best));
  bestRun = bu.best;
  $('fullrun-total').textContent = `Total ${formatStageTime(sum.totalSeconds)} · Deaths ${sum.totalDeaths} · Kills ${sum.totalKills}`;
  const list = $('fullrun-stages');
  list.textContent = '';
  for (const p of sum.perStage) {
    const li = document.createElement('li');
    const best = records[p.stage].bestTime;
    li.textContent = `Stage ${p.stage} · ${STAGE_TITLES[p.stage].name}: ${formatStageTime(p.seconds)} · Deaths ${p.deaths} · Kills ${p.kills}${best !== null ? ` · Best ${formatStageTime(best)}` : ''}`;
    list.appendChild(li);
  }
  $('fullrun-best').textContent = `${bu.isNew ? 'NEW BEST RUN' : 'Best run'} ${formatStageTime(bestRun ?? sum.totalSeconds)}`;
}

function showResult(): void {
  const won = world.status === 'won';
  if (!won) {
    deaths++;
    sfx.lose();
  }
  const st = buildRunStats(world, deaths, SIM_HZ_3D);
  const canResume = !won && canResumeNow();
  const clear = clearFromWorld(world);
  const stageWin = won && world.stage > 1 && clear !== null;
  ui.resultTitle.textContent = stageWin ? `Stage ${world.stage} clear` : won ? 'Escaped with the core' : 'Signal lost';
  let bestLine = '';
  let bestNext: StageId3D | null = null;
  if (won) {
    const seconds = clear ? clear.timeSeconds : world.tick / SIM_HZ_3D;
    const rec = recordClear(progress, world.stage, seconds);
    progress = rec.progress;
    store(STAGE_PROGRESS_KEY, serializeProgress(progress));
    const ru = updateRecords(records, world.stage, { seconds, deaths: st.deaths, kills: clear ? clear.kills : st.kills });
    records = ru.records;
    store(RECORDS_KEY, serializeRecords(records));
    runLog = addToRun(runLog, world.stage, { seconds, deaths: st.deaths, kills: clear ? clear.kills : st.kills });
    const sum = recordSummary(records[world.stage]);
    bestLine = `${rec.newBest ? 'NEW BEST' : 'Best'} ${formatStageTime(progress.best[world.stage])}${sum ? ' · ' + sum : ''}`;
    bestNext = nextStage(world.stage);
  }
  const fullRun = won && world.stage === 3 ? summarizeRun(runLog) : null;
  renderFullRun(fullRun);
  $('rs-l-deaths').textContent = stageWin ? 'BEST' : 'DEATHS';
  $('rs-l-collect').textContent = stageWin ? 'COMPLETE' : 'COLLECTED';
  $('rs-l-time').textContent = 'TIME';
  $('rs-l-kills').textContent = 'KILLS';
  const cp = resultCheckpointLine({ won, lastSaveId: world.lastSaveId, nearRespawn: world.diff.nearRespawn });
  const cause = world.deathCause;
  const causeEl = $('result-cause');
  causeEl.hidden = won || !cause;
  causeEl.textContent = !won && cause ? cause.label : '';
  ui.resultDetail.textContent = `Weapon [${WEAPON_META[world.player.weapon].name}]${cp ? ' · ' + cp : ''}`;
  if (stageWin && clear) {
    $('rs-time').textContent = formatStageTime(clear.timeSeconds);
    $('rs-kills').textContent = `${clear.kills}/${clear.totalEnemies}`;
    $('rs-deaths').textContent = formatStageTime(progress.best[world.stage]);
    $('rs-collect').textContent = `${Math.round(clear.completionPercent)}%`;
    ui.resultDetail.textContent = `${STAGE_TITLES[world.stage].name} · ${bestLine}`;
  } else {
    $('rs-time').textContent = formatClock(st.seconds);
    $('rs-kills').textContent = String(st.kills);
    $('rs-deaths').textContent = String(st.deaths);
    $('rs-collect').textContent = `${st.collectionPct}%`;
    if (won) ui.resultDetail.textContent += ` · ${bestLine}`;
  }
  const ranked = won && !stageWin;
  $('next-stage').hidden = !(won && bestNext !== null);
  $('next-stage').textContent = bestNext ? `Next stage: ${STAGE_TITLES[bestNext].name}` : 'Next stage';
  $('stage-select-r').hidden = !won;
  $('title-r').hidden = !won;
  $('restart').textContent = stageWin ? 'Replay stage' : 'Play again';
  ui.rank.hidden = !ranked;
  ui.rank.textContent = st.rank;
  ui.rank.className = `rank r-${st.rank}`;
  if (ranked) setTimeout(() => playSound('ui.rank', { pitch: rankPitch(st.rank) }), 450);
  showEnding(ranked, st.collectionPct);
  $('result-tip').textContent = won ? '' : cause ? cause.tip : retryTip(deaths);
  $('result-tip').hidden = won;
  renderStageSelect();
  ui.result.classList.toggle('won', won);
  ui.result.classList.toggle('lost', !won);
  $('resume-save').hidden = !canResume;
  $('resume-save').textContent = resumeButtonLabel({ lastSaveId: world.lastSaveId, nearRespawn: world.diff.nearRespawn });
  show('result');
}

function frame(t: number): void {
  const t0 = performance.now();
  try {
    frameBody(t);
  } catch (err) {
    // One bad frame must not kill the loop: log the first error, count the rest, keep going.
    framePerf.errors++;
    framePerf.lastError = err instanceof Error ? err.message : String(err);
    if (!frameErrorLogged) {
      frameErrorLogged = true;
      console.error('[reanimator] frame error (loop continues):', err);
    }
  }
  if (framePerfOn) {
    const tot = performance.now() - t0;
    framePerf.totalMs = tot;
    framePerf.frames++;
    framePerf.avgTotalMs += (tot - framePerf.avgTotalMs) * 0.05;
    if (tot > framePerf.maxTotalMs) framePerf.maxTotalMs = tot;
    if (scene3d) {
      framePerf.fxMs = scene3d.frameMs.fx;
      framePerf.drawMs = scene3d.frameMs.draw;
    }
  }
  requestAnimationFrame(frame);
}

function frameBody(t: number): void {
  // The pad hides under the opening cinematic (a tap skips it) and returns when play starts.
  touch.setVisible(mode === 'playing' && !introActive);
  if (touch.enabled && mode === 'playing') touch.setContext(touchContext(world));
  const startNow = readPad().start;
  if (risingEdge(padStartPrev, startNow)) {
    if (mode === 'playing') {
      releaseInput();
      show('paused');
    } else if (mode === 'paused' && ui.controlsPanel.hidden && $('log-archive').hidden) {
      manualHold = false;
      show('playing');
    }
  }
  padStartPrev = startNow;
  const rawDt = Math.min(0.5, (t - last) / 1000 || 1 / 60);
  const dt = Math.min(0.1, rawDt);
  last = t;
  const fx = scene3d?.fx;
  let frozen = false;
  if (reader) {
    reader = tickReader(reader, dt);
    renderReader();
  }
  if (logToast) {
    logToast = tickToast(logToast, dt);
    renderToast();
  }
  if (introActive) tickOpening(openingFrozen ? 0 : dt);
  if (mode === 'playing' && !manualHold && !reader && !introActive) {
    // Hit-stop and kill slow-motion only retime the display clock. Every simulation tick still runs, in order.
    frozen = fx ? fx.hitstop.step() : false;
    if (itemFreeze > 0) {
      itemFreeze = Math.max(0, itemFreeze - dt);
      frozen = true;
    }
    const clock = fx ? fx.slowmo.step(dt) : 1;
    if (!frozen) acc += dt * clock * displayClock(assist.slow);
    const stepDt = 1 / SIM_HZ_3D;
    let steps = 0;
    const simT0 = performance.now();
    while (acc >= stepDt && steps < 4) {
      const pre = snapshotPre(world);
      world = stepWorld3D(world, buildInput());
      handlePostStepAudio(pre);
      acc -= stepDt;
      steps++;
      if (world.status !== 'playing') {
        showResult();
        break;
      }
    }
    framePerf.simMs = performance.now() - simT0;
    if (!frozen) flash = Math.max(0, flash - dt * 3.2);
  }
  if (scene3d) {
    scene3d.reduceMotion = ui.reduceFlash.checked;
    scene3d.fx.gore.level = goreLevel;
    scene3d.fxTimeScale = frozen ? 0 : fx ? fx.slowmo.scale : 1;
  }
  if (reelPlayer.active && mode !== 'showcase') reelPlayer.stop(); // left the showcase from outside (debug hook, menu): never run on frozen
  if (mode === 'showcase' && reelPlayer.active) {
    // Trailer Reel (src/ui/reelPlayer.ts): scripted private world, normal gameplay camera, never touches `world`.
    // The reel clock follows real time (rawDt, up to 0.5 s) so cuts keep their designed length on a slow frame rate.
    reelPlayer.frame(rawDt);
    if (reelPlayer.active) {
      scene3d?.setAttractCamera(null);
      if (scene3d) scene3d.render(reelPlayer.world, reelPlayer.alpha);
      else renderFallback2D3D(canvas, reelPlayer.world);
      viewFx.afterRender(performance.now());
    }
  } else if (mode === 'title' || mode === 'showcase') {
    // Attract mode: a bot plays a private world behind the title. Never touches `world` or human input.
    // The captioned showcase uses the same path with its own reel.
    const reel = mode === 'showcase' && showcase ? showcase : attract;
    if (reel.advance(dt)) {
      scene3d?.fx.reset();
      if (reel === showcase) onShowcaseCut();
    }
    scene3d?.setAttractCamera(reel.time, reel.shot);
    canvas.style.opacity = String(1 - reel.fade * 0.96);
    if (scene3d) scene3d.render(reel.world, reel.alpha);
    else renderFallback2D3D(canvas, reel.world);
    viewFx.afterRender(performance.now());
    if (reel === showcase) {
      $('showcase-caption').style.opacity = String(showcase.captionAlpha);
      if (showcase.done) exitShowcase();
    }
  } else {
    scene3d?.setAttractCamera(null);
    if (canvas.style.opacity) canvas.style.opacity = '';
    renderWorld(mode === 'playing' && !manualHold ? Math.min(1, acc * SIM_HZ_3D) : 1);
    hud();
    observeWorld();
    updateCoach();
  }
}

// ---- EXTRAS > WATCH SHOWCASE: one-minute captioned autoplay, any key exits ----
function onShowcaseCut(): void {
  if (!showcase) return;
  const c = showcase.cut;
  $('showcase-title').textContent = c.caption;
  $('showcase-sub').textContent = c.sub;
  if (c.view && c.view !== viewMode) applyView(c.view, false);
}

function startShowcase(): void {
  showcase = new Showcase();
  showcaseView = viewMode;
  demoStop = null;
  releaseInput();
  scene3d?.fx.reset();
  show('showcase');
  $('showcase-caption').hidden = false;
  $('showcase-caption').style.opacity = '0';
  if (viewMode !== 'modern') applyView('modern', false);
  onShowcaseCut();
}

let reelLaunched = false;
const reelPlayer = new ReelPlayer(createReelHost({
  canvas,
  reduce: () => ui.reduceFlash.checked,
  view: () => viewMode,
  setView: (v, crt) => {
    if (v === viewMode) return;
    if (crt) viewFx.start(v, () => applyView(v, false), performance.now());
    else applyView(v, false);
  },
  opening: (on) => {
    if (on) {
      const seen = store(STORE.intro); // the reel must not consume the first-run intro
      showIntro();
      if (seen !== '1') store(STORE.intro, '0');
    } else if (introActive) hideIntro();
  },
  observe: (w) => scene3d?.fx.observe(w),
  resetFx: () => scene3d?.fx.reset(),
  finish: () => exitShowcase(),
  openLab: () => labCtl.open(),
  closeLab: () => labCtl.close(),
  labOpen: () => !$('lab').hidden,
}));

/** EXTRAS > Trailer Reel, `?reel` and `__reanimatorReel()`: ~90 s scripted cuts with lower-third captions. */
function startReel(): void {
  exitShowcase();
  hideIntro();
  dismissLoading();
  demoStop = null;
  releaseInput();
  reelLaunched = true;
  show('showcase');
  reelPlayer.start();
}

function exitShowcase(): void {
  reelPlayer.stop();
  if (mode !== 'showcase') return;
  viewFx.finish();
  showcase = null;
  if (showcaseView && showcaseView !== viewMode) applyView(showcaseView, false);
  showcaseView = null;
  scene3d?.fx.reset();
  show('title');
  openPanelFor('extras', reelLaunched ? 'reel-open' : 'showcase-open');
}

/** Restart whatever is being played: the demo checkpoint if there is one, else a normal run. */
/** Stage Select rows: name, best time, lock state. Locked stages are disabled until the previous stage is cleared. */
function renderStageSelect(): void {
  for (const id of STAGE_IDS_3D) {
    const b = $<HTMLButtonElement>(`stage-${id}`);
    const open = isStageUnlocked(progress, id);
    b.disabled = !open;
    b.title = open ? '' : `Clear stage ${id - 1} to unlock`;
    const t = STAGE_TITLES[id];
    const note = !open ? 'LOCKED' : progress.best[id] !== null ? `BEST ${formatStageTime(progress.best[id])}${records[id].fewestDeaths !== null ? ` · ${records[id].fewestDeaths} deaths` : ''}` : progress.cleared[id] ? 'CLEARED' : 'NEW';
    $(`stage-${id}-text`).textContent = `Stage ${id} · ${t.name}`;
    $(`stage-${id}-note`).textContent = note;
  }
}

/** Back to the title with a fresh attract world (used by the stage clear screen). */
function goTitle(): void {
  world = freshWorld({ difficulty, assist });
  worldSerial++;
  demoStop = null;
  seen.world = null;
  bot = null;
  scene3d?.fx.reset();
  audioDirector.reset();
  releaseInput();
  show('title');
}

function restartCurrent(): void {
  start(false, demoStop, demoStop ? 1 : world.stage);
}

/** Story respawns near where you fell, so a defeat is always resumable. Other difficulties need a Save station. */
function canResumeNow(): boolean {
  return true; // R12: with no Save station yet, resume restarts from the spawn with the run kept
}

function resumeAtSave(): boolean {
  if (mode !== 'result' || world.status !== 'lost' || !canResumeNow()) return false;
  respawnPlayer3D(world);
  scene3d?.fx.reset();
  audioDirector.reset();
  releaseInput();
  show('playing');
  return true;
}

// ---- Input Listeners ----
canvas.tabIndex = 0;
const NON_START_KEYS = new Set(['Tab', 'Escape', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock']);

/** Topmost visible menu container, used for keyboard focus navigation. */
function activeMenu(): HTMLElement {
  for (const el of [$('log-reader'), $('credits-roll'), $('log-archive'), $('lab'), ui.revived, ui.controlsPanel]) if (!el.hidden) return el;
  if (mode === 'title') return openTitlePanel() ?? ui.title;
  return mode === 'paused' ? ui.pause : ui.result;
}

function closeSubPanels(): boolean {
  const tp = openTitlePanel();
  if (!$('lab').hidden) $('lab').hidden = true;
  else if (!ui.revived.hidden) ui.revived.hidden = true;
  else if (!ui.controlsPanel.hidden) ui.controlsPanel.hidden = true;
  else if (!$('log-archive').hidden) {
    $('log-archive').hidden = true;
    $('logs-open').focus({ preventScroll: true });
    return true;
  } else if (tp) {
    // Controls opens from Extras, so it goes back there; everything else returns to the main menu.
    if (tp.id === PANEL_IDS.controls) return openPanelFor('extras', 'title-controls-open'), true;
    if (tp.id === PANEL_IDS.credits) return openPanelFor('extras', 'credits-open'), true;
    if (tp.id === PANEL_IDS.demo) return openPanelFor('extras', 'demo-open'), true;
    closeTitlePanel(tp.id === PANEL_IDS.extras ? 'extras-open' : tp.id === PANEL_IDS.stages ? 'stages-open' : 'settings-open');
    return true;
  } else return false;
  if (tp) return $(tp.id === PANEL_IDS.extras ? 'lab-open' : 'play').focus({ preventScroll: true }), true;
  focusDefault();
  return true;
}

function menuNavigate(e: KeyboardEvent): boolean {
  const act = menuKeyAction(e.code);
  if (act !== 'next' && act !== 'prev') return false;
  const cur = document.activeElement as HTMLElement | null;
  if (cur && /^(SELECT|TEXTAREA)$/.test(cur.tagName)) return false;
  // Sliders keep Left/Right for their value, so Up/Down may leave them.
  const items = [...activeMenu().querySelectorAll<HTMLElement>('button, input[type="checkbox"], input[type="range"]')].filter((el) => el.offsetParent !== null);
  if (items.length === 0) return false;
  const i = cur ? items.indexOf(cur) : -1;
  const next = items[stepIndex(i, act === 'next' ? 1 : -1, items.length)];
  next.focus();
  e.preventDefault();
  return true;
}

window.addEventListener('keydown', (e) => {
  if (mode === 'showcase') {
    if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !/^F\d+$/.test(e.code)) exitShowcase();
    e.preventDefault();
    return;
  }
  if (reader || !$('credits-roll').hidden) {
    // Reader and credits own the keyboard: any key advances or closes them (modifier-only presses are ignored).
    e.preventDefault();
    if (!e.repeat && !/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code)) pressLayer();
    return;
  }
  if (e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && $('loading').hidden) {
    toggleView();
    e.preventDefault();
    return;
  }
  // Escape (or P) on the pause screen: a sub-panel (Controls, Logs) goes back one level, the root menu resumes.
  // Handled before the opening skip so a paused opening cannot swallow the press.
  if (mode === 'paused' && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
    if (pauseEscapeAction(!ui.controlsPanel.hidden, !$('log-archive').hidden) === 'back') closeSubPanels();
    else {
      manualHold = false;
      show('playing');
    }
    e.preventDefault();
    return;
  }
  if (introActive) {
    hideIntro();
    if (mode === 'title') {
      e.preventDefault();
      return;
    }
    if (e.code === 'Escape') return;
  }
  if (mode === 'title') {
    if (e.code === 'Escape' && closeSubPanels()) {
      e.preventDefault();
      return;
    }
    if (menuNavigate(e)) return;
    const t = e.target as HTMLElement | null;
    const interactive = !!t && /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
    const panelOpen = !$('lab').hidden || !ui.revived.hidden || !!openTitlePanel();
    if (!interactive && !panelOpen && $('loading').hidden && !NON_START_KEYS.has(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && !/^F\d+$/.test(e.code)) {
      e.preventDefault();
      start();
    }
    return;
  }
  if (mode !== 'playing' && menuNavigate(e)) return;
  if (mode === 'result' && e.code === 'KeyR') {
    restartCurrent();
    e.preventDefault();
    return;
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'playing') {
      releaseInput();
      show('paused');
    }
    e.preventDefault();
    return;
  }
  if (mode === 'result' && e.code === 'KeyC' && resumeAtSave()) {
    e.preventDefault();
    return;
  }
  if (mode !== 'playing') return;
  manualHold = false;
  if (e.code === 'KeyE' && !e.repeat) lightQueued = true;
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) dashQueued = true;
  if (e.code === 'KeyF' && !e.repeat) interactQueued = true;
  if ((e.code === 'KeyX' || e.code === 'KeyC') && !e.repeat) counterQueued = true;
  if (e.code === 'KeyZ' && !e.repeat) scanQueued = true;
  if (e.code === 'KeyT' && !e.repeat && tutorial.on) {
    tutorial.skip();
    saveTutorial();
    syncTutorialButton();
  }
  if (e.code === 'Digit1' && !e.repeat) weaponQueue = 1;
  if (e.code === 'Digit2' && !e.repeat) weaponQueue = 2;
  if (e.code === 'Digit3' && !e.repeat) weaponQueue = 3;
  if (e.code === 'Digit4' && !e.repeat) weaponQueue = 4;
  if (e.code === 'Digit5' && !e.repeat) weaponQueue = 5;
  if (e.code === 'Digit6' && !e.repeat) weaponQueue = 6;
  if (e.code === 'KeyQ' && !e.repeat) cycleWeapon(1);
  if (e.code === 'KeyR' && !e.repeat) restartCurrent();
  if (e.code === 'KeyM' && !e.repeat) mapMarkers = !mapMarkers;
  if (e.code === 'Tab') {
    if (!e.repeat) mapExpanded = !mapExpanded;
    e.preventDefault();
    return;
  }
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
if (touchMode) {
  touch = createTouchControls($('stage'), {
    onScan: () => { if (mode === 'playing') scanQueued = true; },
    onLight: () => { if (mode === 'playing') lightQueued = true; },
    onTouch: () => {},
  });
  $('coach-skip').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!tutorial.on) return;
    tutorial.skip();
    saveTutorial();
    syncTutorialButton();
  });
  // Title chrome names the input you actually have.
  const hl = document.querySelector('#title .hint-line');
  if (hl) hl.textContent = 'Tap to choose · touch controls or a gamepad';
  const cb = document.querySelector('#title .credit-badge');
  if (cb) cb.textContent = 'WEBGL2 · TOUCH / GAMEPAD';
  $('intro-skip').textContent = 'Tap to skip intro';
  // Weapons and the headlamp are tapped on the HUD itself, so the pad only needs JUMP and DASH plus contextual buttons.
  for (let n = 1; n <= 6; n++) {
    $(`wpn-${n}`).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (mode === 'playing') weaponQueue = n as WeaponSlot3D;
    });
  }
  $('battery').closest('.pill')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode === 'playing') lightQueued = true;
  });
  const hint = document.createElement('div');
  hint.id = 'rotate-hint';
  hint.innerHTML = '<b>Rotate your device</b><span>REANIMATOR plays in landscape.</span>';
  document.body.append(hint);
  // Turning the phone to portrait covers the game with the rotate hint, so pause instead of playing on blind.
  matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
    if (e.matches && mode === 'playing') {
      releaseInput();
      show('paused');
    }
  });
}
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.normX = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  mouse.normY = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  mouse.ndcX = mouse.normX * 2 - 1;
  mouse.ndcY = -(mouse.normY * 2 - 1);
});
canvas.addEventListener('mousedown', (e) => {
  if (mode === 'playing') manualHold = false;
  if (e.button === 0) {
    mouse.leftDown = true;
    if (assist.autoFire) fireLatched = stepAutoFire(fireLatched, true, false).latched;
  }
  if (e.button === 2) {
    mouse.rightDown = true;
    dashQueued = true;
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.leftDown = false;
  if (e.button === 2) mouse.rightDown = false;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    if (mode !== 'playing') return;
    e.preventDefault();
    cycleWeapon(e.deltaY > 0 ? 1 : -1);
  },
  { passive: false },
);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('blur', () => {
  releaseInput();
  if (mode === 'playing') show('paused');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'playing') {
    releaseInput();
    show('paused');
  }
});

// Menu sounds: focus moves tick, buttons confirm, back/close/resume buttons use the back tone
document.addEventListener('focusin', (e) => {
  if (mode !== 'playing' && (e.target as HTMLElement | null)?.closest?.('button')) playSound('ui.move');
});
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement | null)?.closest?.('button');
  if (!b || mode === 'playing') return;
  playSound(/close|resume$|^resume$/.test(b.id) ? 'ui.back' : 'ui.select');
});
$('play').addEventListener('click', () => start());
$('stages-open').addEventListener('click', () => {
  renderStageSelect();
  openPanelFor('stages', 'stage-1');
});
$('stages-close').addEventListener('click', () => closeTitlePanel('stages-open'));
for (const id of STAGE_IDS_3D) $(`stage-${id}`).addEventListener('click', () => {
  if (isStageUnlocked(progress, id)) start(false, null, id);
});
$('next-stage').addEventListener('click', () => {
  const n = nextStage(world.stage);
  if (n && isStageUnlocked(progress, n)) start(false, null, n);
});
$('stage-select-r').addEventListener('click', () => {
  goTitle();
  renderStageSelect();
  openPanelFor('stages', 'stage-1');
});
$('title-r').addEventListener('click', goTitle);
for (const id of ['tutorial-toggle', 'tutorial-toggle-p']) {
  $(id).addEventListener('click', () => {
    if (tutorial.on) tutorial.skip();
    else tutorial.replay();
    saveTutorial();
    syncTutorialButton();
  });
}
syncTutorialButton();
$('intro-skip').addEventListener('click', hideIntro);
window.addEventListener('pointerdown', () => {
  hideIntro();
  exitShowcase();
});
$('intro-open').addEventListener('click', () => start(true));
$('settings-open').addEventListener('click', () => openPanelFor('settings', 'reduce-flash'));
$('settings-close').addEventListener('click', () => closeTitlePanel('settings-open'));
$('extras-open').addEventListener('click', () => openPanelFor('extras', 'demo-open'));
$('extras-close').addEventListener('click', () => closeTitlePanel('extras-open'));
$('title-controls-open').addEventListener('click', () => openPanelFor('controls', 'title-controls-close'));
$('title-controls-close').addEventListener('click', () => openPanelFor('extras', 'title-controls-open'));
$('demo-open').addEventListener('click', () => openPanelFor('demo', `demo-${DEMO_STOPS[0].id}`));
$('demo-close').addEventListener('click', () => openPanelFor('extras', 'demo-open'));
$('showcase-open').addEventListener('click', startShowcase);
$('reel-open').addEventListener('click', startReel);
// Demo tour list: one button per checkpoint, each enters the normal play loop with that checkpoint's setup.
for (const stop of DEMO_STOPS) {
  const b = document.createElement('button');
  b.id = `demo-${stop.id}`;
  b.className = 'mi';
  b.setAttribute('role', 'menuitem');
  b.innerHTML = '<span class="mi-mark" aria-hidden="true"></span>';
  b.append(stop.label);
  b.addEventListener('click', () => start(false, stop));
  b.addEventListener('mouseenter', () => b.focus({ preventScroll: true }));
  $('demo-list').append(b);
}
$('credits-open').addEventListener('click', () => openPanelFor('credits', 'credits-close'));
$('credits-close').addEventListener('click', () => openPanelFor('extras', 'credits-open'));
$('continue').addEventListener('click', () => {
  if (!world.lastSaveId) return;
  demoStop = null;
  $('demo-badge').hidden = true;
  respawnPlayer3D(world);
  scene3d?.fx.reset();
  audioDirector.reset();
  releaseInput();
  show('playing');
});
// Mouse hover moves the menu selection, same as the keyboard.
for (const b of document.querySelectorAll<HTMLElement>('#title button.mi')) b.addEventListener('mouseenter', () => b.focus({ preventScroll: true }));
$('controls-open').addEventListener('click', () => {
  const ab = world.player.abilities;
  const got = [ab.thrusterBoots && 'Thruster Boots (double jump)', ab.crawlSlide && 'Crawl Slide', ab.blastCore && 'Blast Core (blast plates)', ab.scanLens && 'Scan Lens (scan hatches)', ab.thermalPlating && 'Thermal Plating (heat seals)'].filter(Boolean);
  $('pause-abilities').textContent = got.length ? `ABILITIES: ${got.join(' · ')}` : 'ABILITIES: none yet';
  ui.controlsPanel.hidden = false;
  $('controls-close').focus();
});
$('controls-close').addEventListener('click', () => {
  ui.controlsPanel.hidden = true;
  $('controls-open').focus();
});
$('logs-open').addEventListener('click', openArchive);
$('logs-close').addEventListener('click', () => {
  $('log-archive').hidden = true;
  $('logs-open').focus();
});
$('credits-roll-open').addEventListener('click', openCredits);
$('log-reader').addEventListener('click', pressLayer);
$('credits-roll').addEventListener('click', pressLayer);
applyLang();
$('view-toggle').addEventListener('click', toggleView);
$('crt-toggle').addEventListener('click', () => applyCrt(!crtOn));
applyView(parseViewMode(store(VIEW_STORE.mode)), false);
applyCrt(parseCrt(store(VIEW_STORE.crt)), false);
for (const el of [ui.reduceFlash, ui.reduceFlashP]) el.addEventListener('change', () => applyReduceFx(el.checked));
for (const id of ['large-hud', 'large-hud-p']) $<HTMLInputElement>(id).addEventListener('change', (e) => applyLargeHud((e.target as HTMLInputElement).checked));
applyLargeHud(settings.largeHud);
for (const el of [ui.goreLevel, ui.goreLevelP]) el.addEventListener('change', () => applyGore(parseGoreLevel(el.value)));
applyGore(goreLevel);
// Difficulty and assist: persisted, mirrored between the title and pause panels. Difficulty is read when a run starts.
const ASSIST_IDS: Record<keyof AssistOptions3D, string> = { aim: 'assist-aim', autoFire: 'assist-autofire', slow: 'assist-slow', hazardWarn: 'assist-hazard' };
function applyDifficulty(d: Difficulty3D): void {
  difficulty = d;
  $<HTMLSelectElement>('difficulty').value = d;
  $('difficulty-note').textContent = difficultyNote(d);
  store(STORE.difficulty, d);
}
function applyAssist(next: Partial<AssistOptions3D>): void {
  assist = { ...assist, ...next };
  setAssist3D(world, assist);
  for (const [k, id] of Object.entries(ASSIST_IDS) as [keyof AssistOptions3D, string][]) {
    $<HTMLInputElement>(id).checked = assist[k];
    $<HTMLInputElement>(`${id}-p`).checked = assist[k];
  }
  store(STORE.assist, JSON.stringify(assist));
}
$<HTMLSelectElement>('difficulty').addEventListener('change', (e) => applyDifficulty(parseDifficulty((e.target as HTMLSelectElement).value)));
for (const [k, id] of Object.entries(ASSIST_IDS) as [keyof AssistOptions3D, string][]) {
  for (const el of [$<HTMLInputElement>(id), $<HTMLInputElement>(`${id}-p`)]) el.addEventListener('change', () => applyAssist({ [k]: el.checked }));
}
applyDifficulty(difficulty);
applyAssist(assist);
applyReduceFx(settings.reduceFx || store(STORE.reduce) === '1' || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
for (const id of ['volume', 'volume-p']) {
  const el = $<HTMLInputElement>(id);
  el.addEventListener('input', () => {
    setVolume(Number(el.value) / 100);
    store(STORE.volume, el.value);
    for (const other of ['volume', 'volume-p']) $<HTMLInputElement>(other).value = el.value;
  });
}
{
  const saved = store(STORE.volume);
  if (saved !== null && Number.isFinite(Number(saved))) {
    for (const id of ['volume', 'volume-p']) $<HTMLInputElement>(id).value = saved;
    setVolume(Number(saved) / 100);
  }
}
$<HTMLInputElement>('volume-bgm').addEventListener('input', (e) => setBgmVolume(Number((e.target as HTMLInputElement).value) / 100));
$<HTMLInputElement>('volume-sfx').addEventListener('input', (e) => setSfxVolume(Number((e.target as HTMLInputElement).value) / 100));
$('restart').addEventListener('click', () => restartCurrent());
$('resume-save').addEventListener('click', () => { resumeAtSave(); });
$('restart-p').addEventListener('click', () => restartCurrent());
$('resume').addEventListener('click', () => {
  manualHold = false;
  show('playing');
});
$('revived-open').addEventListener('click', () => {
  ui.revived.hidden = false;
});
$('revived-close').addEventListener('click', () => {
  ui.revived.hidden = true;
});

// ---- Restoration Lab (Preserved 15 Hz DOS Engine Proof): view in src/ui/labView.ts, pure model in labModel.ts ----
const labCtl = initLab();
$('lab-open').addEventListener('click', () => labCtl.open());

/** True when the element is really painted (not just missing the hidden attribute): computed display, visibility, opacity and size. */
function onScreen(el: HTMLElement): boolean {
  if (el.hidden || !el.isConnected) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.02) return false;
  return el.offsetWidth > 0 && el.offsetHeight > 0;
}

function buildSnapshot() {
  const warden = world.enemies.find((e) => e.kind === 'warden');
  const tel = scene3d
    ? scene3d.getTelemetry()
    : { modelsLoaded: false, loadedModels: [], failedModels: [], riggedCount: 0, activeAnimations: {}, fx: null, player: null, enemyRender: {} as Record<string, { yaw: number; clip: string; timeScale: number; x: number; y: number; z: number }> };
  const b = world.player.body;
  return {
    lab: ((l) => (l ? { id: l.scenario.id, status: l.status, mutation: l.mutation } : null))(labCtl.current()),
    mode,
    difficulty: world.difficulty,
    assist: { ...world.assist },
    deathCause: world.deathCause ? world.deathCause.key : null,
    intro: introActive,
    combo: { ...world.combo },
    run: { ...world.run },
    completion: getRunSummary3D(world).completionPercent,
    status: world.status,
    phase: world.phase,
    tick: world.tick,
    x: b.x,
    y: b.y,
    z: b.z,
    vx: b.vx,
    vy: b.vy,
    grounded: b.grounded,
    jumpsUsed: b.jumpsUsed,
    bodyState: b.state,
    facing: world.player.facing,
    pose: getPlayerPose3D(world),
    hp: world.player.hp,
    maxHp: world.player.maxHp,
    energyTanks: world.player.energyTanks,
    abilities: { ...world.player.abilities },
    sliding: b.sliding,
    mapRevealed: [...world.mapRevealed],
    ammoExpansions: world.player.ammoExpansions,
    currentRoom: world.currentRoom,
    visitedRooms: [...world.visitedRooms],
    collectedUpgrades: [...world.collectedUpgrades],
    lastSaveId: world.lastSaveId,
    consoleUnlocked: world.consoleUnlocked,
    weapon: world.player.weapon,
    unlocked: { ...world.player.unlocked },
    ammo: { ...world.player.ammo },
    kills: world.player.kills,
    dashCooldown: b.dashCooldown,
    bossHp: warden ? warden.hp : 0,
    bossMaxHp: warden ? warden.maxHp : 0,
    bossPhase: warden ? warden.phase : 1,
    coreHp: world.coreHp,
    coreDestroyed: world.coreDestroyed,
    meltdownTicks: world.meltdownTicks,
    openDoors: [...world.openDoors],
    light: world.light,
    startX: world.level.spawn.x,
    startY: world.level.spawn.y,
    rendererMode,
    viewMode,
    layers: readLayers({ mode, titleHidden: !onScreen(ui.title), loadingHidden: !onScreen($('loading')), introHidden: !onScreen(ui.intro) }),
    worldSerial,
    crt: crtOn,
    frame: framePerfOn ? { ...framePerf } : null,
    // Sim-side enemy x (m, 3 decimals) next to telemetry enemyRender: tools/smoke/enemy-live.ts compares the two
    enemySim: Object.fromEntries(world.enemies.map((e) => [e.id, { x: Math.round(e.x * 1000) / 1000, kind: e.kind, surface: e.surface, state: e.alive ? e.state : 'dead' }])),
    ...tel,
  };
}

export type { DebugSetup3D };

type DebugRunSnapshot = ReturnType<typeof buildSnapshot> & {
  debug: { world: 'fresh' | 'continued'; worldSerial: number; ticksRun: number; stoppedOn: 'inputs' | 'status'; layers: ReturnType<typeof readLayers> };
};

function debugRun(kind: 'fresh' | 'continued', ticksRun: number, _requested: number): DebugRunSnapshot {
  const snap = buildSnapshot();
  return { ...snap, debug: { world: kind, worldSerial, ticksRun, stoppedOn: world.status !== 'playing' ? 'status' : 'inputs', layers: snap.layers } };
}

// Read-only test & showcase inspection hooks. Players never get them: a shipped (production) build compiles them out of reach.
// They exist in dev builds, or in a build made with VITE_DEBUG_HOOKS=1 (make smoke-build) when the page is opened with ?debug=1.
const DEBUG_HOOKS = import.meta.env.DEV || (import.meta.env.VITE_DEBUG_HOOKS === '1' && /[?&]debug\b/.test(location.search));
if (DEBUG_HOOKS) document.querySelectorAll<HTMLElement>('[data-debug]').forEach((el) => { el.hidden = false; });
const wAny = (DEBUG_HOOKS ? window : {}) as unknown as {
  __reanimator: () => ReturnType<typeof buildSnapshot>;
  __reanimatorAdvance: (inputs: Partial<InputState3D>[], setup?: DebugSetup3D, opts?: { continue?: boolean; stage?: StageId3D }) => DebugRunSnapshot;
  __reanimatorStep: (inputs: Partial<InputState3D>[], alpha?: number) => DebugRunSnapshot;
  __reanimatorRunBot: (maxTicks: number, untilStep?: string, showResultOnEnd?: boolean) => ReturnType<typeof buildSnapshot>;
  __reanimatorSetView: (m: ViewMode) => ReturnType<typeof buildSnapshot>;
  __reanimatorAudio: typeof getAudioDebug;
  __reanimatorShowResult: (kind: 'won' | 'lost') => ReturnType<typeof buildSnapshot>;
  __reanimatorShowEnding: () => ReturnType<typeof buildSnapshot>;
  __reanimatorShowBanner: (kind: 'sector' | 'weapon' | 'boots' | 'etank' | 'coach') => ReturnType<typeof buildSnapshot>;
  __reanimatorPick: (px: number, py: number, includePoints?: boolean) => Array<Record<string, unknown>>;
  __reanimatorReel: () => ReturnType<typeof buildSnapshot>;
  __reanimatorShowcase: (name: string) => Promise<ReturnType<typeof buildSnapshot> & { superseded?: true }>;
  __reanimatorDemo: (id: string) => ReturnType<typeof buildSnapshot>;
  __reanimatorSoak: (n?: number, opts?: SoakOptions) => Promise<SoakReport>;
  __reanimatorUiAudit: () => Promise<UiAuditReport | (ReturnType<typeof buildSnapshot> & { superseded: true })>;
  __reanimatorShowLog: (id: string, view?: 'reader' | 'archive' | 'credits' | 'ending' | 'toast') => ReturnType<typeof buildSnapshot>;
};

/**
 * Single teardown for every debug entry that enters play: end a held showcase and the opening, drop the loading logo
 * screen unconditionally (it reads as the title), clear the attract camera, then show 'playing'.
 */
function enterManual(): void {
  exitShowcase();
  hideIntro();
  dismissLoading();
  // A stale attract camera makes the next render skip the Warden intro (debug entry points).
  scene3d?.setAttractCamera(null);
  manualHold = true;
  acc = 0;
  flash = 0;
  releaseInput();
  show('playing');
}

wAny.__reanimator = buildSnapshot;
/** Debug: audio graph state, current theme, voice counters and the last 48 sound ids (see docs). */
wAny.__reanimatorAudio = getAudioDebug;
/** Debug only: switch view immediately, without the mosaic transition. */
wAny.__reanimatorSetView = (m) => {
  applyView(m === 'classic' ? 'classic' : 'modern');
  return buildSnapshot();
};
/**
 * Fresh world (default) or the current one (`opts.continue`), optional setup, then run the given input frames.
 * Returns the snapshot plus `debug` (world fresh/continued, worldSerial, ticksRun, stoppedOn, layers).
 */
wAny.__reanimatorAdvance = (inputs, setup, opts) => {
  debugEpoch++;
  const cont = opts?.continue === true;
  // A held showcase (frozen opening overlay, letterbox) or a running opening must not stay over the debug world.
  exitShowcase();
  if (setup?.skipIntro || openingFrozen || introActive) hideIntro();
  dismissLoading();
  if (!cont) {
    world = newWorld3D(opts?.stage ? { stage: opts.stage } : {});
    worldSerial++;
    bot = null;
    scene3d?.fx.reset();
  }
  if (setup) applyDebugSetup(world, setup);
  enterManual();
  let ran = 0;
  for (const inp of inputs) {
    world = stepWorld3D(world, { ...emptyInput3D(), aimX: world.player.body.x + world.player.facing * 8, aimY: world.player.body.y + 1.12, ...inp });
    ran++;
    if (world.status !== 'playing') break;
  }
  scene3d?.fx.observe(world, true);
  renderWorld();
  hud();
  return debugRun(cont ? 'continued' : 'fresh', ran, inputs.length);
};
/** Continue the current world with more input frames (no reset). */
wAny.__reanimatorStep = (inputs, alpha = 1) => {
  debugEpoch++;
  enterManual();
  let ran = 0;
  for (const inp of inputs) {
    world = stepWorld3D(world, { ...emptyInput3D(), aimX: world.player.body.x + world.player.facing * 8, aimY: world.player.body.y + 1.12, ...inp });
    ran++;
    scene3d?.fx.observe(world);
    if (world.status !== 'playing') break;
  }
  renderWorld(alpha);
  hud();
  return debugRun('continued', ran, inputs.length);
};
/** Let the deterministic bot play the current world forward (optionally until a named step is reached). */
wAny.__reanimatorRunBot = (maxTicks, untilStep, showResultOnEnd = false) => {
  debugEpoch++;
  enterManual();
  if (!bot) bot = createBot3D(world);
  for (let i = 0; i < maxTicks && world.status === 'playing'; i++) {
    if (untilStep && bot.stepLabel === untilStep) break;
    world = stepWorld3D(world, bot.next(world));
  }
  scene3d?.fx.observe(world, true);
  renderWorld();
  hud();
  if (showResultOnEnd && world.status !== 'playing') showResult();
  return buildSnapshot();
};

/**
 * Debug only: force the result screen. 'won' / 'lost' mark the current world finished (status only, nothing else
 * is changed) and run the same showResult() path as real play.
 */
function debugShowResult(kind: 'won' | 'lost'): void {
  enterManual();
  world.status = kind;
  if (kind === 'won') world.phase = 'won';
  hud();
  showResult();
}
/** Debug only: show the Stage 3 clear screen with the REANIMATED run summary built from sample data (records untouched). */
wAny.__reanimatorShowEnding = () => {
  debugEpoch++;
  const saved = { runLog, bestRun, records, progress };
  const sample = [{ s: 214.2, d: 1, k: 18 }, { s: 305.7, d: 0, k: 24 }, { s: 388.1, d: 2, k: 21 }];
  runLog = {};
  sample.forEach((r, i) => { runLog = addToRun(runLog, (i + 1) as StageId3D, { seconds: r.s, deaths: r.d, kills: r.k }); });
  bestRun = null;
  const keys = [FULLRUN_KEY, RECORDS_KEY, STAGE_PROGRESS_KEY];
  const kept = keys.map((k) => store(k));
  world = newWorld3D({ stage: 3 });
  debugShowResult('won');
  renderFullRun(summarizeRun(runLog));
  try {
    keys.forEach((k, i) => { const v = kept[i]; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); });
  } catch { /* storage unavailable */ }
  ({ bestRun, records, progress } = { bestRun: saved.bestRun, records: saved.records, progress: saved.progress });
  return buildSnapshot();
};
wAny.__reanimatorShowResult = (kind) => {
  debugEpoch++;
  debugShowResult(kind);
  return buildSnapshot();
};

/** Debug only: pop a HUD banner or card deterministically ('sector', 'weapon', 'boots', 'etank', 'coach'). */
wAny.__reanimatorShowBanner = (kind) => {
  debugEpoch++;
  enterManual();
  hud();
  if (kind === 'sector') showSectorCard();
  else if (kind === 'weapon') showPickupBanner(WEAPON_BANNER[2]);
  else if (kind === 'boots') showPickupBanner(UPGRADE_BANNER.thruster_boots);
  else if (kind === 'etank') showPickupBanner(UPGRADE_BANNER.energy_tank);
  else {
    const c = $('coach');
    c.hidden = false;
    c.classList.add('show');
    c.textContent = 'RUN  [A] [D]';
  }
  return buildSnapshot();
};

/**
 * Debug only: `__reanimatorShowLog('log_core')` opens the scan reader for any log id (taken or not) over the frozen game with the
 * text fully typed. view 'archive' opens the pause LOGS list (ids ignored), 'credits' rolls the credits, 'ending' shows a won result.
 */
wAny.__reanimatorShowLog = (id, view = 'reader') => {
  debugEpoch++;
  if (view === 'archive') {
    enterManual();
    show('paused');
    openArchive();
  } else if (view === 'toast') {
    // R16: the transient pickup toast over the live game (no freeze, no modal).
    const e = loreLogById(id);
    if (e) {
      logToast = openToast(e, lang);
      renderToast();
    }
  } else if (view === 'credits' || view === 'ending') {
    debugShowResult('won');
    if (view === 'credits') openCredits();
  } else {
    enterManual();
    hud();
    openLogReader(id, 'pickup');
    if (reader) {
      reader = { ...reader, phase: 'done', shown: reader.total, elapsed: 5 };
      renderReader();
    }
  }
  return buildSnapshot();
};

/** Debug only: list meshes under a CSS-pixel viewport point, nearest first. */
wAny.__reanimatorPick = (px, py, includePoints = false) => scene3d?.pickAt(px, py, includePoints) ?? [];

function settleFrames(n: number): Promise<void> {
  return new Promise((res) => {
    let i = 0;
    const tick = (): void => {
      if (++i >= n) res();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * Showcase scenes for README captures: `await __reanimatorShowcase(name)`. Names: title, classic, combat, boss, mines, opening, opening-wake, opening-alarm,
 * biolabs, security, slide, escape, bestiary, lab. Each call builds the scene from a fresh deterministic world, renders it, and
 * resolves with the snapshot once the renderer has had a few real frames to settle (particles, bloom, camera).
 */
wAny.__reanimatorReel = () => {
  startReel();
  return buildSnapshot();
};

wAny.__reanimatorShowcase = async (name) => {
  const sc = SHOWCASE_SCENES[name];
  if (!sc) throw new Error(`unknown showcase scene "${name}"; known: ${SHOWCASE_NAMES.join(', ')}`);
  const epoch = ++debugEpoch;
  const superseded = (): ReturnType<typeof buildSnapshot> & { superseded: true } => ({ ...buildSnapshot(), superseded: true });
  // Models stream in after first paint; give them a bounded wait so captures never show placeholder meshes.
  for (let i = 0; i < 100 && scene3d && !scene3d.getTelemetry().modelsLoaded; i++) {
    await settleFrames(3);
    if (epoch !== debugEpoch) return superseded();
  }
  // The loading screen fades out on its own timer after the models land; a capture right after the first call
  // must not show the logo screen (it reads as "the title is still up").
  dismissLoading();
  exitShowcase();
  demoStop = null;
  hideIntro();
  scene3d?.fx.reset();
  if (sc.kind === 'world') {
    applyView(sc.view ?? 'modern', false);
    world = freshWorld();
    worldSerial++;
    bot = null;
    applyDebugSetup(world, sc.setup ?? {});
    enterManual();
    if (sc.openingAt !== undefined) {
      showIntro();
      openingFrozen = true;
      openingClock.time = sc.openingAt;
      // The eyelids and caption lines are CSS animations on wall time: seek them to the held moment so they are not still closed.
      for (const el of ui.intro.querySelectorAll<HTMLElement>('.lid, p')) {
        el.style.animationDelay = el.tagName === 'P' ? `calc(var(--d) - ${sc.openingAt}s)` : `-${sc.openingAt}s`;
      }
      openingCues.hiss = openingCues.lamp = openingCues.rattle = true;
      if (sc.openingAt >= OPENING_BEATS.burst) {
        openingClock.takeBurst();
        openingShoot = false;
        scene3d?.fx.ventBurst(OPENING_VENT.x, OPENING_VENT.y);
      }
      tickOpening(0);
    }
    for (const inp of sc.inputs ?? []) {
      world = stepWorld3D(world, { ...emptyInput3D(), aimX: world.player.body.x + world.player.facing * 8, aimY: world.player.body.y + 1.12, ...inp });
      scene3d?.fx.observe(world);
      if (world.status !== 'playing') break;
    }
    renderWorld();
    hud();
  } else {
    applyView('modern', false);
    show('title');
    if (sc.kind === 'title') {
      // Mid-cut of the Acid Mines shot, wide framing, no fade.
      attract.reset();
      attract.advance(REEL_SEGMENT_SECONDS + 2);
    } else {
      $('lab-open').click();
    }
  }
  await settleFrames(sc.settleFrames);
  if (epoch !== debugEpoch) return superseded();
  return buildSnapshot();
};

/** Enter a DEMO TOUR checkpoint by id without touching the menu (same path as the menu button). */
wAny.__reanimatorDemo = (id) => {
  const stop = DEMO_STOPS.find((d) => d.id === id);
  if (!stop) throw new Error(`unknown demo stop "${id}"; known: ${DEMO_STOPS.map((d) => d.id).join(', ')}`);
  debugEpoch++;
  exitShowcase();
  start(false, stop);
  return buildSnapshot();
};

interface SoakOptions {
  /** Skip the 10 showcase scenes (they wait on real frames and make the run slow). */
  showcase?: boolean;
  /** Simulation ticks advanced after every state change. Default 60. */
  stepTicks?: number;
  /** Record renderer.info.memory deltas (geometries, textures) per stage so the stage that grows can be named. */
  trace?: boolean;
}
/** One stage of a soak iteration and how much it changed renderer.info.memory. Only the non-zero stages matter. */
interface SoakTraceRow {
  iter: number;
  stage: string;
  geometries: number;
  textures: number;
  dGeometries: number;
  dTextures: number;
}
interface SoakSample {
  iter: number;
  geometries: number;
  textures: number;
  programs: number;
  drawCalls: number;
  sceneChildren: number;
  sceneObjects: number;
  particles: number;
  smoke: number;
  goreChunks: number;
  goreDecals: number;
  popups: number;
  audioTracked: number;
  audioActive: number;
  audioLoops: number;
  jsHeapMB: number | null;
  frameErrors: number;
}
interface SoakReport {
  iterations: number;
  samples: SoakSample[];
  /** Metrics that kept rising after the warm-up iteration (a leak candidate). Empty means stable. */
  leaks: Array<{ metric: string; baseline: number; last: number }>;
  /** Present with {trace:true}: every stage of every iteration with its geometry/texture delta. */
  trace?: SoakTraceRow[];
  /** Present with {trace:true}: per stage, the sum of deltas over iterations 1..n-1 (iteration 0 is warm-up). Non-zero = leak. */
  traceSteady?: Array<{ stage: string; dGeometries: number; dTextures: number }>;
  /** Bounded pools: reported for inspection, never flagged. */
  pooled: string[];
  ok: boolean;
  steps: number;
  ms: number;
}

/** Metrics that must be flat once the first iteration has compiled shaders and loaded models. */
const SOAK_STABLE: ReadonlyArray<keyof SoakSample> = ['geometries', 'textures', 'programs', 'sceneChildren', 'sceneObjects', 'audioTracked', 'audioLoops', 'frameErrors'];
const SOAK_POOLED: ReadonlyArray<keyof SoakSample> = ['drawCalls', 'particles', 'smoke', 'goreChunks', 'goreDecals', 'popups', 'audioActive', 'jsHeapMB'];

function soakSample(iter: number): SoakSample {
  const snap = buildSnapshot();
  const perf = (snap as { perf?: { geometries: number; textures: number; programs: number; drawCalls: number; sceneChildren: number; sceneObjects: number } }).perf;
  const fx = (snap as { fx?: { activeParticles: number; smoke: number; goreChunks: number; goreDecals: number; popups: number } | null }).fx;
  const a = getAudioDebug();
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return {
    iter,
    geometries: perf?.geometries ?? 0,
    textures: perf?.textures ?? 0,
    programs: perf?.programs ?? 0,
    drawCalls: perf?.drawCalls ?? 0,
    sceneChildren: perf?.sceneChildren ?? 0,
    sceneObjects: perf?.sceneObjects ?? 0,
    particles: fx?.activeParticles ?? 0,
    smoke: fx?.smoke ?? 0,
    goreChunks: fx?.goreChunks ?? 0,
    goreDecals: fx?.goreDecals ?? 0,
    popups: fx?.popups ?? 0,
    audioTracked: a.trackedVoices,
    audioActive: a.activeVoices,
    audioLoops: a.loops.length,
    jsHeapMB: mem ? Math.round((mem.usedJSHeapSize / 1048576) * 10) / 10 : null,
    frameErrors: framePerf.errors,
  };
}

/**
 * Leak harness. Each iteration visits all DEMO checkpoints, all showcase scenes, a Classic toggle and a restart,
 * advancing `stepTicks` simulation ticks after each, then samples renderer, fx and audio counters in an identical end
 * state (modern view, fresh run, +stepTicks). Iteration 0 is warm-up (shader compile, model load); a stable metric
 * that is higher at the end than at iteration 1 is reported in `leaks`.
 */
wAny.__reanimatorSoak = async (n = 3, opts = {}) => {
  const t0 = performance.now();
  const stepTicks = opts.stepTicks ?? 60;
  const withShowcase = opts.showcase !== false;
  const idle = Array.from({ length: stepTicks }, () => ({}) as Partial<InputState3D>);
  let steps = 0;
  const step = (): void => {
    wAny.__reanimatorStep(idle);
    steps++;
  };
  const samples: SoakSample[] = [];
  const trace: SoakTraceRow[] = [];
  const mem = (): { g: number; t: number } => {
    const m = (buildSnapshot() as { perf?: { geometries: number; textures: number } }).perf;
    return { g: m?.geometries ?? 0, t: m?.textures ?? 0 };
  };
  let prev = opts.trace ? mem() : { g: 0, t: 0 };
  let iterNow = 0;
  const mark = (stage: string): void => {
    if (!opts.trace) return;
    const cur = mem();
    trace.push({ iter: iterNow, stage, geometries: cur.g, textures: cur.t, dGeometries: cur.g - prev.g, dTextures: cur.t - prev.t });
    prev = cur;
  };
  for (let iter = 0; iter < n; iter++) {
    iterNow = iter;
    // A debug world builds its own Level3D object: forces the renderer to tear down and rebuild the static level.
    wAny.__reanimatorAdvance(idle);
    steps++;
    mark('advance');
    for (const stop of DEMO_STOPS) {
      wAny.__reanimatorDemo(stop.id);
      step();
      mark(`demo:${stop.id}`);
    }
    if (withShowcase) {
      for (const name of SHOWCASE_NAMES) {
        await wAny.__reanimatorShowcase(name);
        if (SHOWCASE_SCENES[name].kind === 'world') step();
        mark(`showcase:${name}`);
      }
    }
    applyView('classic', false);
    step();
    mark('classic-on');
    applyView('modern', false);
    step();
    mark('classic-off');
    exitShowcase();
    start(false);
    enterManual();
    step();
    await settleFrames(2);
    mark('restart');
    samples.push(soakSample(iter));
  }
  const base = samples[Math.min(1, samples.length - 1)];
  const last = samples[samples.length - 1];
  const leaks: SoakReport['leaks'] = [];
  if (samples.length > 1) {
    for (const k of SOAK_STABLE) {
      const b = base[k] as number;
      const l = last[k] as number;
      if (l > b) leaks.push({ metric: k, baseline: b, last: l });
    }
  }
  let traceSteady: SoakReport['traceSteady'];
  if (opts.trace) {
    const acc = new Map<string, { dGeometries: number; dTextures: number }>();
    for (const r of trace) {
      if (r.iter === 0) continue;
      const a = acc.get(r.stage) ?? { dGeometries: 0, dTextures: 0 };
      a.dGeometries += r.dGeometries;
      a.dTextures += r.dTextures;
      acc.set(r.stage, a);
    }
    traceSteady = [...acc].map(([stage, v]) => ({ stage, ...v })).filter((r) => r.dGeometries !== 0 || r.dTextures !== 0);
  }
  return { iterations: n, samples, leaks, ...(opts.trace ? { trace, traceSteady } : {}), pooled: SOAK_POOLED.map(String), ok: leaks.length === 0, steps, ms: Math.round(performance.now() - t0) };
};

/**
 * Debug only: `await __reanimatorUiAudit()`. Opens every panel through its real buttons (title, settings, extras, demo,
 * controls, revived, lab, credits, pause, pause controls, logs, result) and checks, per control, that elementFromPoint at its
 * center is the control itself, that it is opaque, and that the title logo and menu are hidden under any open panel.
 * Resets to a fresh title screen afterwards (the current run is discarded). Returns { ok, scenarios[] }.
 */
wAny.__reanimatorUiAudit = async () => {
  const epoch = ++debugEpoch;
  const stale = (): boolean => epoch !== debugEpoch;
  const superseded = (): ReturnType<typeof buildSnapshot> & { superseded: true } => ({ ...buildSnapshot(), superseded: true });
  // An opening or showcase in progress covers the title and menus; end it and let the UI settle so the audit measures the real UI.
  exitShowcase();
  hideIntro();
  document.body.classList.add('opening-snap');
  show('title');
  await settleFrames(6);
  if (stale()) {
    document.body.classList.remove('opening-snap');
    return superseded();
  }
  // The title menu fades in on wall time (2.9 s delay) whenever it is shown again; hold it opaque while measuring.
  const menu = $('title-menu');
  menu.style.animation = 'none';
  return runUiAudit({
    toTitle: () => {
      if (stale()) return;
      exitShowcase();
      hideIntro();
      show('title');
    },
    toPaused: () => {
      if (!stale()) show('paused');
    },
    toResult: () => {
      if (!stale()) debugShowResult('lost');
    },
    frames: settleFrames,
    isStale: stale,
  }).then((r) => {
    menu.style.animation = '';
    document.body.classList.remove('opening-snap');
    if (stale()) return superseded();
    world = freshWorld();
    worldSerial++;
    show('title');
    return r;
  });
};

for (const id of ['app-version', 'app-version-credits']) {
  const el = document.getElementById(id);
  if (el) el.textContent = `v${__APP_VERSION__}`;
}
renderStageSelect();
show('title');
requestAnimationFrame(frame);
if (DEBUG_HOOKS && /[?&]reel\b/.test(location.search)) {
  // Wait (bounded) for the models, then play the Trailer Reel over the loading screen's place.
  const t0 = performance.now();
  const go = (): void => (scene3d && !scene3d.getTelemetry().modelsLoaded && performance.now() - t0 < 12000 ? void window.setTimeout(go, 100) : startReel());
  go();
}

