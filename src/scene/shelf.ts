import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {Book} from '../types';
import {state} from '../state';
import {matches} from '../search';
import {LIGHTS} from '../presets';
import {createFrameTimer, geometryTotals, measureRafRate} from '../dev/stats';
import {createRoom} from './room';
import {LEVELS, createGovernor} from './quality';
import {describePlace, neighbour, type NavKey} from './nav';
import {SHADOW_SIZES, shadowHalfWidth, shadowTierFor, applyFrustum, fitShadowFrustum, resizeShadowMap} from './shadow';
import {createWood} from './wood';
import {DEPTH, PLINTH_H, createWallBuilder, innerWidthFor, widthBucket} from './wallBuild';
import {createPicking} from './picking';
import {stepBook, type MotionContext, type MotionResult} from './bookMotion';
import {createBookTextures} from './bookTextures';
import type {Entry} from './entry';
import {aimCamera, createRig, frameFor, frameSpace, isMobile, placeRig, selectionTarget, stepRig} from './camera';
import {SETTLE_EPS, approach, createFrameLoop, createRedraw, needsAnotherFrame, wakeOn} from './loop';
import {caseX, clampCase, fasciaText, firstMatchCase, layoutWall, nearestCase, type SectionInfo, type Wall} from './wall';

export interface ShelfHooks {
  /** Book id picked by a click, or null for a click on empty space. */
  onPick(id: string | null): void;
  onHover(title: string | null, x: number, y: number): void;
  /** A touch held on a book for about half a second. */
  onLongPress(id: string): void;
  /** The bookcase the camera is heading for changed, or the wall itself did. */
  onView(view: WallView): void;
}

export interface WallView {
  caseIndex: number;
  caseCount: number;
  /** Jump list: genres when grouped, otherwise one entry per bookcase. */
  sections: SectionInfo[];
  /** What the current bookcase holds, worded like its fascia. */
  current: string;
  /** Jump-list entries that have books on the current bookcase. */
  here: string[];
}

export interface Shelf {
  /** Re-read wood and lighting presets from state.settings. */
  applySettings(): void;
  /** Rebuild geometry from state.books (add, edit, delete). */
  rebuild(): void;
  /** Pan to the bookcase holding this book. */
  focusBook(id: string): void;
  /** Pan to the bookcase of the first book matching the current search and filter, if any. */
  revealMatch(): void;
  /** The book's stored tone changed: recolour its spine and rebuild its textures, without rebuilding the shelf. */
  retone(b: Book): void;
  /** Pan to a bookcase by index. */
  focusCase(index: number): void;
  /** The book a keyboard move leads to from the open book (or from the bookcase in view when none is open), or null at an edge. */
  neighbour(id: string | null, key: NavKey): string | null;
  /** Where a book stands, in words, for an announcement. */
  place(id: string): string;
  /** Puts the camera on a bookcase at once, without the pan. For restoring where the person left off. */
  restoreCase(index: number): void;
  /** Starts the frame loop if it is asleep. Call after changing state the shelf reads (selection, search, filter, picks). */
  wake(): void;
  setVisible(on: boolean): void;
}

/** How far behind the back board and in front of the cornice the shadow box reaches: the wall behind the shelf takes shadows, the floor in front barely does. */
const SHADOW_BACK = 0.6;
const SHADOW_FRONT = 0.5;
// Lights lost an implicit factor of pi when three dropped "legacy" units; this keeps the prototype's look.
const LIGHT_UNIT = Math.PI;

export function createShelf(canvas: HTMLCanvasElement, hooks: ShelfHooks): Shelf | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
  } catch (err) {
    console.warn('WebGL unavailable', err);
    return null;
  }
  // Phones have the densest screens and the weakest GPUs; 1.5 is sharp enough for a shelf.
  const basePixelRatio = Math.min(window.devicePixelRatio || 1, isMobile() ? 1.5 : 2);
  renderer.setPixelRatio(basePixelRatio);
  const shadowSize: number = SHADOW_SIZES[shadowTierFor(isMobile())];
  // Filmic tone mapping that keeps hues: lamp light rolls off into highlights instead of clipping flat.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  // Books rarely move, and the shadow pass redraws every book, so it only runs when something changed.
  renderer.shadowMap.autoUpdate = false;

  // The loop sleeps when the picture is final and wakes on input or any change; see tick().
  const frameTimer = createFrameTimer();
  /** One tick, timed. Only ticks that drew count: the last one before sleep draws nothing and would pull the average down. */
  function timedTick(): boolean {
    const t0 = performance.now();
    const drawn = renderer.info.render.frame;
    const more = tick();
    if (renderer.info.render.frame !== drawn) {
      frameTimer.add(performance.now() - t0);
      // The interval between drawn frames is what the eye sees; tick time alone misses GPU work still queued.
      const level = governor.frame(t0 - lastDrawAt, t0);
      lastDrawAt = t0;
      if (level !== null) applyLevel(level);
    }
    return more;
  }
  let lastDrawAt = 0;
  const governor = createGovernor(LEVELS.length);
  /** Applies a quality level: pixel ratio and shadow map size. Ends with a redraw, so the new size shows at once. */
  function applyLevel(level: number): void {
    const l = LEVELS[level] ?? LEVELS[0];
    if (!l) return;
    renderer.setPixelRatio(Math.min(basePixelRatio, Math.max(1, basePixelRatio * l.pixelScale)));
    renderer.setSize(innerWidth, innerHeight, false);
    resizeShadowMap(key.shadow, Math.round(shadowSize * l.shadowScale));
    renderer.shadowMap.needsUpdate = true;
    dirty();
  }
  const loop = createFrameLoop(timedTick);
  const redraw = createRedraw(loop);
  const {wake, dirty} = redraw;
  let filterKey = '';
  let shadowDirty = false;
  let prevSel: Entry | undefined;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rig = createRig(camera, reducedMotion.matches);
  // The preference can change while the page is open; the camera follows it from the next frame.
  reducedMotion.addEventListener('change', (ev) => {
    rig.reducedMotion = ev.matches;
    wake();
  });

  const hemi = new THREE.HemisphereLight(0xfff0dc, 0x2b1e14, 0.9 * LIGHT_UNIT);
  const key = new THREE.DirectionalLight(0xffe3bd, 0.85 * LIGHT_UNIT);
  key.position.set(-5, 9, 13);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const fillL = new THREE.DirectionalLight(0x9fb4ff, 0.16 * LIGHT_UNIT);
  fillL.position.set(7, 3, 8);
  scene.add(hemi, key, key.target, fillL);
  // A faint image-based light gives covers and wood a soft sheen the three lamps alone cannot.
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();

  const wood = createWood(maxAniso, () => applySettings());

  function applySettings(): void {
    dirty();
    const {wood: woodId, light: lightId} = state.settings;
    wood.apply(woodId);
    const L = LIGHTS[lightId];
    hemi.color.setHex(L.hemiSky);
    hemi.groundColor.setHex(L.hemiGround);
    hemi.intensity = L.hemi * LIGHT_UNIT;
    key.color.setHex(L.keyColor);
    key.intensity = L.key * LIGHT_UNIT;
    fillL.color.setHex(L.fillColor);
    fillL.intensity = L.fill * LIGHT_UNIT;
    room.setProps(!!state.settings.props);
  }
  const room = createRoom(scene, maxAniso);
  applySettings();

  const frame = new THREE.Group();
  const bookRoot = new THREE.Group();
  /** Shelf objects: copies of shared models, so clearing them frees nothing. */
  const decorRoot = new THREE.Group();
  scene.add(frame, bookRoot, decorRoot);

  let bucket = -1;
  let Hs = 0;
  let Wtot = 0;
  let caseView: {cy: number; h: number}[] = [];
  let pitch = 5;
  let wall: Wall = layoutWall([], 4.2, false);
  let shadowCase = -1;
  /** World box the shadow map must cover; x follows the camera, y is the wall's height. */
  const shadowBox = new THREE.Box3(new THREE.Vector3(0, 0, -DEPTH / 2 - SHADOW_BACK), new THREE.Vector3(0, 0, DEPTH / 2 + SHADOW_FRONT));
  let viewKey = '';
  /** What the jump list shows, rebuilt with the wall, so a frame only compares two strings. */
  let sectionsKey = '';
  let visible = true;
  const entries = new Map<string, Entry>();
  const pickables: THREE.Mesh[] = [];
  const pointer = {x: 0, y: 0, sx: 0, sy: 0};
  const textures = createBookTextures({maxAniso, entries, dirty});
  const builder = createWallBuilder({frame, bookRoot, decorRoot, entries, pickables, wood, maxAniso, dirty});


  function buildShelf(): void {
    dirty();
    filterKey = '';
    renderer.shadowMap.needsUpdate = true;
    textures.prune(state.books);
    const keepCase = nearestCase(rig.panTarget, pitch, wall.cases.length);
    const oldPitch = pitch;
    const built = builder.build(state.books, !!state.settings.groupByGenre, innerWidthFor(bucket));
    ({wall, Hs, Wtot, pitch, caseView, sectionsKey} = built);
    if (pitch !== oldPitch) rig.panTarget = rig.panCur = caseX(keepCase, pitch);
    room.layout({pitch, count: wall.cases.length, floorY: built.baseY - PLINTH_H - 0.01, tops: built.tops, depth: DEPTH});
    viewKey = '';
    shadowCase = -1;
    shadowBox.min.y = built.baseY - PLINTH_H - 0.01;
    shadowBox.max.y = Math.max(...built.tops);
    placeCamera(built.first);
    // Straight away, not on the next frame: a genre edit must show in the jump list at once.
    emitView();
  }

  /** Camera distance and height that frame the given bookcase so it fills the viewport. */
  const framing = (index: number): {dist: number; cy: number} =>
    frameFor(caseView[clampCase(index, caseView.length)] ?? {cy: 0, h: Hs}, frameSpace(Wtot, DEPTH), rig.fovT);

  /** Re-aims the camera framing; it eases there unless this is the first frame or motion is reduced. */
  function placeCamera(initial: boolean): void {
    placeRig(rig, initial, wall.cases.length, pitch, framing);
    dirty();
  }

  /** Tells the page what the wall holds and where the camera is heading; only when that changed. */
  function emitView(): void {
    const target = nearestCase(rig.panTarget, pitch, wall.cases.length);
    const vk = `${target}|${sectionsKey}`;
    if (vk === viewKey) return;
    viewKey = vk;
    const parts = wall.cases[target]?.sections ?? [];
    const name = parts.length ? fasciaText(parts) : `Bookcase ${target + 1}`;
    hooks.onView({caseIndex: target, caseCount: wall.cases.length, sections: wall.sections, current: name, here: parts.length ? parts.map((p) => p.name) : [name]});
  }

  function onResize(): void {
    if (!visible) return;
    dirty();
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const a = w / h;
    const nb = widthBucket(a);
    // A new aspect changes how much of the wall the camera sees, so the shadow box is fitted again.
    shadowCase = -1;
    if (nb !== bucket) {
      bucket = nb;
      buildShelf();
    } else placeCamera(false);
  }

  const picking = createPicking({
    canvas,
    camera,
    rig,
    pointer,
    pickables,
    bookOf: (id) => entries.get(id)?.b,
    wall: () => ({pitch, caseCount: wall.cases.length}),
    selected: () => !!state.sel,
    hooks,
    wake,
  });

  /* ---------- loop ---------- */
  /** Reused every frame: what stepping the books found. */
  const motion: MotionResult = {moved: 0, shadow: false};
  // Reused every frame. `picked` is the state's Set itself, captured here, so the Set must only ever be mutated (add, delete, clear), never replaced.
  const ctx: MotionContext = {dt: 0, sel: undefined, target: null, filtering: false, hover: null, pointerX: 0, pointerY: 0, picked: state.picked};
  const stepEach = (e: Entry): void => stepBook(e, ctx, motion);
  /** One frame. Returns whether another is needed: false puts the loop to sleep until something wakes it. */
  function tick(): boolean {
    if (!visible) return false;
    const now = performance.now();
    const dt = redraw.lap(now);
    let moved = 0;
    const px = pointer.sx;
    const py = pointer.sy;
    pointer.sx = approach(pointer.sx, pointer.x, 4, dt, SETTLE_EPS);
    pointer.sy = approach(pointer.sy, pointer.y, 4, dt, SETTLE_EPS);
    moved += Math.abs(pointer.sx - px) + Math.abs(pointer.sy - py) + stepRig(rig, dt, wall.cases.length, pitch, framing);
    aimCamera(rig, pointer.sx, pointer.sy);
    const sel = state.sel ? entries.get(state.sel) : undefined;
    if (prevSel && prevSel !== sel) textures.cancelCover(prevSel);
    prevSel = sel;
    const st = sel ? selectionTarget(rig, sel.b.h, sel.b.d) : null;
    textures.update(sel, rig.dist, rig.fovT, camera.aspect, pitch, rig.panCur);
    const near = nearestCase(rig.panCur, pitch, wall.cases.length);
    if (near !== shadowCase) {
      shadowCase = near;
      const cx = caseX(near, pitch);
      key.position.set(cx - 5, 9, 13);
      key.target.position.set(cx, 0, 0);
      key.target.updateMatrixWorld();
      // The map covers what the camera can see around this case, not a fixed five cases: more texels where shadows show.
      const half = shadowHalfWidth(framing(near).dist, rig.fovT, camera.aspect, pitch, DEPTH);
      shadowBox.min.x = cx - half;
      shadowBox.max.x = cx + half;
      applyFrustum(key.shadow, fitShadowFrustum(key.position, key.target.position, shadowBox));
      shadowDirty = true;
      dirty();
    }
    emitView();
    const filtering = !!(state.q || state.status || state.section);
    const fk = `${state.q}|${state.status}|${state.section?.name ?? ''}`;
    if (fk !== filterKey) {
      filterKey = fk;
      entries.forEach((e) => (e.match = matches(e.b, state.q, state.status, state.section?.genres ?? null)));
    }
    motion.moved = 0;
    motion.shadow = false;
    ctx.dt = dt;
    ctx.sel = sel;
    ctx.target = st;
    ctx.filtering = filtering;
    ctx.hover = picking.hover();
    ctx.pointerX = pointer.sx;
    ctx.pointerY = pointer.sy;
    entries.forEach(stepEach);
    moved += motion.moved;
    if (motion.shadow) shadowDirty = true;
    const fading = textures.stepFades(dt);
    moved += fading;
    // An idle shelf costs nothing: draw only while something is still easing or was just changed, then sleep.
    if (!needsAnotherFrame({moved, forced: redraw.forced(), fades: fading})) {
      // About to sleep: no frame will run the timed sweep, so free the spines the camera left behind now.
      textures.release(sel, rig.dist, rig.fovT, camera.aspect, pitch, rig.panCur);
      return false;
    }
    redraw.clearForced();
    if (shadowDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    renderer.render(scene, camera);
    return true;
  }

  if (import.meta.env.DEV) {
    // Lets the screenshot harness click a book without guessing pixel positions.
    // Dev only: `window` has no __verso in its type, and nothing else reads it.
    (window as unknown as {__verso: unknown}).__verso = {
      /** Renders once and returns the canvas as a data URL, so tests can read real pixels. */
      snapshot: () => {
        renderer.render(scene, camera);
        return canvas.toDataURL('image/png');
      },
      project(x: number, y: number, z: number) {
        const v = new THREE.Vector3(x, y, z).project(camera);
        return {x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight};
      },
      selectedFace() {
        const e = state.sel ? entries.get(state.sel) : undefined;
        if (!e) return null;
        const p = e.grp.position;
        const sc = e.grp.scale.x;
        const signs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        const corners = signs.map(([a, b]) => {
          const w = new THREE.Vector3(e.b.w / 2, b * e.b.h / 2, a * e.b.d / 2).applyEuler(e.grp.rotation).multiplyScalar(sc).add(p);
          const v = w.project(camera);
          return {x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight};
        });
        return corners;
      },
      stats: () => ({
        ...renderer.info.render,
        textures: renderer.info.memory.textures,
        ...geometryTotals(scene),
        /** Smoothed CPU ms of a drawing tick (tick plus render call); GPU time is not included. */
        frameMs: frameTimer.ms(),
      }),
      /** Mean ms of `n` back-to-back renders without a shadow refresh, each followed by gl.finish() so GPU (or software) time counts. Steady-state frame cost, for same-state comparisons only. */
      benchMs: (n = 20, withShadow = false) => {
        const gl = renderer.getContext();
        gl.finish();
        const t0 = performance.now();
        for (let i = 0; i < n; i++) {
          if (withShadow) renderer.shadowMap.needsUpdate = true;
          renderer.render(scene, camera);
          gl.finish();
        }
        return (performance.now() - t0) / n;
      },
      /** The shadow camera's bounds and the world box it was fitted to, to check coverage against the view. */
      shadowInfo: () => ({
        frustum: {left: key.shadow.camera.left, right: key.shadow.camera.right, top: key.shadow.camera.top, bottom: key.shadow.camera.bottom, near: key.shadow.camera.near, far: key.shadow.camera.far},
        box: {min: shadowBox.min.toArray(), max: shadowBox.max.toArray()},
        mapSize: key.shadow.mapSize.x,
        pitch,
        dist: rig.dist,
        fovT: rig.fovT,
        aspect: camera.aspect,
        panCur: rig.panCur,
      }),
      /** Geometry count and bytes per part of the scene, to see where sharing could pay. */
      geometryBreakdown: () => ({books: geometryTotals(bookRoot), bookcases: geometryTotals(frame), decor: geometryTotals(decorRoot)}),
      /** Loses and restores the WebGL context. Resolves with how many frames the loop drew by itself after the restore, and whether a fresh render matches the picture from before the loss. */
      contextCycle: async () => {
        const lose = renderer.getContext().getExtension('WEBGL_lose_context');
        if (!lose) return null;
        const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
        const before = (() => {
          renderer.render(scene, camera);
          return canvas.toDataURL('image/png');
        })();
        lose.loseContext();
        await wait(200);
        const framesAtRestore = frameTimer.frames();
        lose.restoreContext();
        await wait(1000);
        const drawnByLoop = frameTimer.frames() - framesAtRestore;
        renderer.render(scene, camera);
        return {drawnByLoop, same: canvas.toDataURL('image/png') === before};
      },
      /** Forces a quality level (0 is full) to measure it; the governor may move it again while the shelf is animating. */
      setLevel: (level: number) => applyLevel(level),
      /** requestAnimationFrame callbacks per second over `ms` (default 3000). Idle must read 0. */
      idleRafPerSec: (ms = 3000) => measureRafRate(ms, window),
      /** Runs up to n frames of 16 ms each, synchronously, until the shelf is at rest. Returns how many ran. The pane throttles requestAnimationFrame, so measurements drive the loop by hand. */
      frames: (n: number) => {
        let ran = 0;
        while (ran < n) {
          redraw.setClock(performance.now() - 16);
          ran++;
          if (!timedTick()) break;
        }
        return ran;
      },
      /** True when no frame is scheduled: the shelf is at rest. */
      idle: () => !loop.running(),
      bookScreenPos(i: number) {
        const e = [...entries.values()][i];
        if (!e) return null;
        const v = e.grp.position.clone().project(camera);
        return {x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight};
      },
    };
  }

  addEventListener('resize', onResize);
  // Every state change the page makes (select, search, filter, pick, import) starts with input, so any input wakes the loop.
  wakeOn(window, ['pointerdown', 'keydown', 'input', 'change', 'click'], wake);
  // three re-creates its GL state on restore, but nothing draws until a frame runs: without this the canvas stays blank until the next input.
  wakeOn(canvas, ['webglcontextrestored'], dirty);
  onResize();

  return {
    rebuild: buildShelf,
    applySettings,
    focusBook(id) {
      const c = wall.caseOf.get(id);
      if (c !== undefined) rig.panTarget = caseX(c, pitch);
      wake();
    },
    retone(b) {
      const e = entries.get(b.id);
      if (e) textures.retone(e);
    },
    neighbour: (id, key) => neighbour(wall, id, key, nearestCase(rig.panTarget, pitch, wall.cases.length)),
    place: (id) => describePlace(wall, id),
    restoreCase(index) {
      rig.panTarget = rig.panCur = caseX(clampCase(index, wall.cases.length), pitch);
      placeCamera(false);
      rig.dist = rig.distT;
      rig.cy = rig.cyT;
    },
    focusCase(index) {
      rig.panTarget = caseX(clampCase(index, wall.cases.length), pitch);
      wake();
    },
    revealMatch() {
      if (!state.q && !state.status && !state.section) return;
      const c = firstMatchCase(wall, (b) => matches(b, state.q, state.status, state.section?.genres ?? null));
      if (c !== null) rig.panTarget = caseX(c, pitch);
      wake();
    },
    wake,
    setVisible(on) {
      visible = on;
      dirty();
      canvas.classList.toggle('hidden', !on);
      if (on) {
        redraw.setClock(performance.now());
        onResize();
      }
    },
  };
}
