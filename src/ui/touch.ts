// Touch controls for phones and tablets: an on-screen twin-stick pad that produces the same PadIntent as a gamepad.
// Input layer only: nothing here reads or writes the simulation. The pure half (stick maths, intent, hint wording)
// has no DOM access so node tests can cover it; createTouchControls() is the browser half.
//
// Layout (landscape): left thumb is a floating move stick (push up = jump, down = drop through a grate); right thumb
// is a floating aim stick that fires once pushed past FIRE_MAG. Only JUMP and DASH are always on screen; USE, CTR and
// SCAN appear when there is something to use, counter or scan (touchContext). Weapons and the headlamp are tapped
// on the HUD itself. Pause sits top left.

import { emptyPadIntent, type PadIntent } from '../game3d/gamepad.ts';
import type { WorldState3D } from '../game3d/world3d.ts';
import type { Hint } from './flow.ts';

export const STICK_DEADZONE = 0.22;
/** Move stick pushed this far up (unit radius) holds jump. */
export const STICK_JUMP_Y = 0.55;
/** Move stick pushed this far down holds drop-through. */
export const STICK_DROP_Y = 0.6;
/** Aim stick pushed this far also fires. */
export const FIRE_MAG = 0.45;
/** Move stick reaches full run speed at this deflection. */
export const STICK_FULL = 0.7;

export type TouchButton = 'jump' | 'dash' | 'counter' | 'interact' | 'weapon' | 'scan' | 'light' | 'pause';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TouchState {
  /** Unit-radius move stick deflection, y up, or null when no thumb is on it. */
  move: Vec2 | null;
  /** Unit-radius aim stick deflection, y up, or null. */
  aim: Vec2 | null;
  buttons: ReadonlySet<TouchButton>;
}

/** Screen-space drag (y down, pixels) to a unit-radius stick vector with y up, clamped to the rim. */
export function stickVector(dx: number, dy: number, radius: number): Vec2 {
  if (!(radius > 0)) return { x: 0, y: 0 };
  let x = dx / radius;
  let y = -dy / radius;
  const m = Math.hypot(x, y);
  if (m > 1) {
    x /= m;
    y /= m;
  }
  return { x, y };
}

/** Horizontal run input from the move stick: dead zone, then linear up to full speed at STICK_FULL. */
export function stickMoveX(v: Vec2 | null): number {
  if (!v) return 0;
  const a = Math.abs(v.x);
  if (a < STICK_DEADZONE) return 0;
  return Math.sign(v.x) * Math.min(1, (a - STICK_DEADZONE) / (STICK_FULL - STICK_DEADZONE));
}

/**
 * Touch state to gamepad-style intent. `lastAim` is the direction to keep aiming at when the aim stick is idle
 * (the caller updates it from aimDirection()); null leaves aim to the mouse path.
 */
export function touchIntent(s: TouchState, lastAim: Vec2 | null): PadIntent {
  const p = emptyPadIntent();
  p.moveX = stickMoveX(s.move);
  p.jump = s.buttons.has('jump') || (!!s.move && s.move.y > STICK_JUMP_Y);
  p.dropDown = !!s.move && s.move.y < -STICK_DROP_Y;
  const aimMag = s.aim ? Math.hypot(s.aim.x, s.aim.y) : 0;
  p.fire = aimMag > FIRE_MAG;
  p.aim = s.aim && aimMag > STICK_DEADZONE ? { x: s.aim.x / aimMag, y: s.aim.y / aimMag } : lastAim;
  p.dash = s.buttons.has('dash');
  p.counter = s.buttons.has('counter');
  p.interact = s.buttons.has('interact');
  p.weaponNext = s.buttons.has('weapon');
  p.start = s.buttons.has('pause');
  return p;
}

/** Direction to hold when the aim stick is released: the last stick direction, else the way the player last ran. */
export function aimDirection(s: TouchState, prev: Vec2 | null): Vec2 | null {
  if (s.aim) {
    const m = Math.hypot(s.aim.x, s.aim.y);
    if (m > STICK_DEADZONE) return { x: s.aim.x / m, y: s.aim.y / m };
  }
  // Running the other way turns the idle aim to face the run direction; an aim that already faces it is kept.
  const mx = stickMoveX(s.move);
  if (mx !== 0 && (!prev || Math.sign(prev.x) !== Math.sign(mx))) return { x: Math.sign(mx), y: 0 };
  return prev;
}

/** Gamepad and touch together: either source can press, the first non-zero axis wins. */
export function mergePad(a: PadIntent, b: PadIntent): PadIntent {
  return {
    moveX: a.moveX !== 0 ? a.moveX : b.moveX,
    jump: a.jump || b.jump,
    fire: a.fire || b.fire,
    dropDown: a.dropDown || b.dropDown,
    dash: a.dash || b.dash,
    interact: a.interact || b.interact,
    counter: a.counter || b.counter,
    weaponPrev: a.weaponPrev || b.weaponPrev,
    weaponNext: a.weaponNext || b.weaponNext,
    start: a.start || b.start,
    aim: a.aim ?? b.aim,
  };
}

const TOUCH_KEYS: Record<string, string> = {
  A: 'L-STICK', D: 'L-STICK', SPACE: 'L-STICK ↑', MOUSE: 'R-STICK', LMB: 'R-STICK', SHIFT: 'DASH', X: 'CTR', Z: 'SCAN',
  F: 'USE', S: 'L-STICK ↓', E: 'TAP LIGHT', Q: 'TAP WEAPON', '1': 'TAP WEAPON', '2': 'TAP WEAPON', '3': 'TAP WEAPON', '4': 'TAP WEAPON', '5': 'TAP WEAPON', '6': 'TAP WEAPON',
};

const TOUCH_TEXT: [RegExp, string][] = [
  [/^JUMP$/, 'JUMP: push the left stick up, or tap JUMP'],
  [/^RUN$/, 'RUN: drag the left stick'],
  [/^SWITCH WEAPON$/, 'SWITCH WEAPON: tap a weapon at the top'],
  [/^TOGGLE HEADLAMP$/, 'HEADLAMP: tap LIGHT at the top'],
  [/AIM WITH THE MOUSE, FIRE WITH LMB/, 'AIM AND FIRE: push the right stick'],
  [/hold S and press Shift on the ground/, 'hold the left stick down and tap DASH on the ground'],
  [/press X/g, 'tap CTR'],
  [/X to COUNTER, or SHIFT to DASH/, 'CTR to COUNTER, or DASH'],
];

/** The same hint with keyboard keys and wording replaced by the touch controls (duplicates removed). */
export function touchHint(h: Hint): Hint {
  const keys: string[] = [];
  for (const k of h.keys) {
    const t = TOUCH_KEYS[k.toUpperCase()] ?? k;
    if (!keys.includes(t)) keys.push(t);
  }
  let text = h.text;
  for (const [re, to] of TOUCH_TEXT) text = text.replace(re, to);
  return { ...h, keys, text };
}

/** True on phones and tablets (coarse primary pointer with touch), or when forced with ?touch=1. */
export function wantsTouch(search: string, coarse: boolean, maxTouchPoints: number): boolean {
  const q = new URLSearchParams(search).get('touch');
  if (q === '0') return false;
  if (q !== null) return true;
  return coarse && maxTouchPoints > 0;
}

// ---------- browser half ----------

function capture(el: Element, id: number): void {
  try {
    el.setPointerCapture(id);
  } catch {
    /* pointer already gone (or synthetic): the element still gets its own up/cancel events */
  }
}

export interface TouchContext {
  /** Something to press USE on: save station, unread map terminal, locked console, unflipped switch, stage exit. */
  use: boolean;
  /** A foe (or the Warden) is winding up close enough to counter. */
  counter: boolean;
  /** An unbroken breakable or sealed hatch is nearby, so a scan pulse is worth it. */
  scan: boolean;
}

/** Read-only look at the world to decide which contextual buttons to show. Never writes to `w`. */
export function touchContext(w: WorldState3D): TouchContext {
  const p = w.player.body;
  const near = (x: number, y: number, r: number): boolean => Math.hypot(p.x - x, p.y - y) <= r;
  let use = w.level.saveStations.some((st) => near(st.x, st.y, st.radius + 0.6));
  use ||= w.level.mapStations.some((ms) => !w.mapRevealed.includes(ms.sector) && near(ms.x, ms.y, ms.radius + 0.6));
  use ||= !w.consoleUnlocked && near(w.level.consolePos.x, w.level.consolePos.y, w.level.consolePos.radius + 0.6);
  use ||= w.level.switches.some((sp) => !w.switches.find((x) => x.id === sp.id)?.on && Math.hypot(p.x - sp.x, p.y + 0.9 - sp.y) <= 2.2);
  use ||= !!w.level.stage && near(w.level.exitPos.x, w.level.exitPos.y, w.level.exitPos.radius + 0.6);
  const counter = w.enemies.some(
    (e) => e.alive && e.state === 'windup' && (e.kind === 'warden' ? Math.abs(e.x - p.x) < 14 : Math.abs(e.x - p.x) < 6 && Math.abs(e.y - p.y) < 2.5),
  );
  const scan = w.level.solids.some(
    (sd) => !!sd.breakId && !w.openDoors.has(sd.breakId) && Math.max(sd.minX - p.x, 0, p.x - sd.maxX) < 7 && Math.max(sd.minY - p.y, 0, p.y - sd.maxY) < 4,
  );
  return { use, counter, scan };
}

/** Stage aspect for a phone: the screen's landscape ratio, kept between the desktop 16:10 and 2.2:1. */
export function stageAspect(w: number, h: number): number {
  const a = Math.max(w, h) / Math.max(1, Math.min(w, h));
  return Math.min(2.2, Math.max(1.6, a));
}

export interface TouchControls {
  readonly enabled: boolean;
  /** Show only the contextual buttons that apply right now. */
  setContext(c: TouchContext): void;
  /** Current intent (an empty intent while hidden). */
  read(): PadIntent;
  setVisible(on: boolean): void;
  /** Lift every thumb (pause, blur, new run). */
  reset(): void;
}

interface StickEl {
  zone: HTMLElement;
  base: HTMLElement;
  knob: HTMLElement;
  id: number | null;
  ox: number;
  oy: number;
  v: Vec2 | null;
}

const BUTTONS: { b: TouchButton; label: string; cls: string; ctx?: keyof TouchContext }[] = [
  { b: 'jump', label: 'JUMP', cls: 'tb-jump' },
  { b: 'dash', label: 'DASH', cls: 'tb-dash' },
  { b: 'interact', label: 'USE', cls: 'tb-use', ctx: 'use' },
  { b: 'counter', label: 'CTR', cls: 'tb-ctr', ctx: 'counter' },
  { b: 'scan', label: 'SCAN', cls: 'tb-scan', ctx: 'scan' },
];

export function createTouchControls(stage: HTMLElement, hooks: { onScan(): void; onLight(): void; onTouch(): void }): TouchControls {
  const root = document.createElement('div');
  root.id = 'touch';
  root.hidden = true;
  root.setAttribute('aria-hidden', 'true');
  const buttons = new Set<TouchButton>();
  let visible = false;
  let lastAim: Vec2 | null = null;

  function makeStick(cls: string): StickEl {
    const zone = document.createElement('div');
    zone.className = `tz ${cls}`;
    const base = document.createElement('div');
    base.className = 'tstick';
    const knob = document.createElement('i');
    base.append(knob);
    zone.append(base);
    root.append(zone);
    return { zone, base, knob, id: null, ox: 0, oy: 0, v: null };
  }
  const move = makeStick('tz-move');
  const aim = makeStick('tz-aim');

  const radius = (): number => Math.max(24, stage.getBoundingClientRect().height * 0.12);

  function place(s: StickEl, x: number, y: number): void {
    const zr = s.zone.getBoundingClientRect();
    s.base.style.left = `${x - zr.left}px`;
    s.base.style.top = `${y - zr.top}px`;
  }
  function knob(s: StickEl): void {
    const r = radius();
    const v = s.v ?? { x: 0, y: 0 };
    s.knob.style.transform = `translate(calc(-50% + ${v.x * r}px), calc(-50% + ${-v.y * r}px))`;
  }
  function bindStick(s: StickEl): void {
    s.zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (s.id !== null) return;
      hooks.onTouch();
      s.id = e.pointerId;
      capture(s.zone, e.pointerId);
      s.ox = e.clientX;
      s.oy = e.clientY;
      s.v = { x: 0, y: 0 };
      place(s, e.clientX, e.clientY);
      s.zone.classList.add('on');
      knob(s);
    });
    s.zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return;
      e.preventDefault();
      s.v = stickVector(e.clientX - s.ox, e.clientY - s.oy, radius());
      knob(s);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== s.id) return;
      liftStick(s);
    };
    s.zone.addEventListener('pointerup', end);
    s.zone.addEventListener('pointercancel', end);
    s.zone.addEventListener('lostpointercapture', end);
  }
  function liftStick(s: StickEl): void {
    s.id = null;
    s.v = null;
    s.zone.classList.remove('on');
    s.base.style.left = '';
    s.base.style.top = '';
    knob(s);
  }
  bindStick(move);
  bindStick(aim);

  const pad = document.createElement('div');
  pad.className = 'tbtns';
  root.append(pad);
  function bindButton(el: HTMLElement, b: TouchButton): void {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hooks.onTouch();
      capture(el, e.pointerId);
      buttons.add(b);
      el.classList.add('on');
      if (b === 'scan') hooks.onScan();
      if (b === 'light') hooks.onLight();
    });
    const up = (): void => {
      buttons.delete(b);
      el.classList.remove('on');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const ctxButtons: { el: HTMLElement; b: TouchButton; ctx: keyof TouchContext }[] = [];
  for (const { b, label, cls, ctx } of BUTTONS) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `tb ${cls}`;
    el.textContent = label;
    el.tabIndex = -1;
    if (ctx) {
      el.hidden = true;
      ctxButtons.push({ el, b, ctx });
    }
    pad.append(el);
    bindButton(el, b);
  }
  const pause = document.createElement('button');
  pause.type = 'button';
  pause.className = 'tb tb-pause';
  pause.textContent = 'II';
  pause.tabIndex = -1;
  pause.setAttribute('aria-label', 'Pause');
  root.append(pause);
  bindButton(pause, 'pause');

  // Fixed to the viewport, not the 16:10 stage, so the thumbs can rest on the letterbox bars of a wide phone.
  document.body.append(root);

  function reset(): void {
    liftStick(move);
    liftStick(aim);
    buttons.clear();
    for (const el of root.querySelectorAll('.tb.on')) el.classList.remove('on');
  }

  return {
    enabled: true,
    setContext(c: TouchContext): void {
      for (const cb of ctxButtons) {
        const on = c[cb.ctx];
        if (on === !cb.el.hidden) continue;
        cb.el.hidden = !on;
        if (!on) {
          buttons.delete(cb.b);
          cb.el.classList.remove('on');
        }
      }
    },
    read(): PadIntent {
      if (!visible) return emptyPadIntent();
      const s: TouchState = { move: move.v, aim: aim.v, buttons };
      lastAim = aimDirection(s, lastAim);
      return touchIntent(s, lastAim);
    },
    setVisible(on: boolean): void {
      if (on === visible) return;
      visible = on;
      root.hidden = !on;
      if (!on) reset();
    },
    reset,
  };
}

/** No-op controls for desktop. */
export const NO_TOUCH: TouchControls = {
  enabled: false,
  setContext() {},
  read: emptyPadIntent,
  setVisible() {},
  reset() {},
};

/**
 * Best effort landscape on a phone browser: fullscreen, then lock the orientation. Android Chrome allows both from a
 * tap; iOS Safari allows neither, so the CSS rotate hint covers portrait there. Native WebView builds lock natively.
 */
export function requestLandscape(): void {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const lock = (): void => {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    o?.lock?.('landscape').catch(() => {});
  };
  try {
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
    else lock();
  } catch {
    /* fullscreen not allowed here */
  }
}
