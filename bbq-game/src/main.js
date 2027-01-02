import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld } from './world.js';
import { buildGrill, slotPos } from './grill.js';
import { L, SPOTS, BOARD, COUNTER, setLayout, shelves, tallCamera } from './layout.js';
import { buildFx } from './fx.js';
import { makeDog, makePerson } from './people.js';
import { makeMeat, makeSide, makeDish, makeTop, makeTray, makeSideStand, makeTopStand } from './meat.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { MEATS, SIDES, TOPS, DISHES, accepts, clamp } from './rules.js';
import { NIGHTS, ENDLESS, UPGRADES } from './levels.js';
import { audio } from './audio.js';
import { rbox } from './kit.js';
import { oak } from './textures.js';

const $ = (id) => document.getElementById(id), KEY = 'bbq-game-v1';
const fresh = () => ({ unlocked: 0, stars: [], cash: 0, best: 0, up: {}, taughtPita: false, muted: false, quality: 'auto' });
let save = fresh();
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private mode: play without saving */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* same */ } };

async function boot() {
  await Promise.all(['700 40px Rubik', '500 16px Rubik', '700 60px Karantina'].map((f) => document.fonts.load(f, 'קבב Kebab'))).catch(() => {});
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }); }
  catch { $('loading').textContent = 'This game needs WebGL. Turn on hardware acceleration in your browser and reload.'; return; }
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const reflect = () => { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); }; reflect(); scene.environmentIntensity = 0.2;
  // A phone may take the graphics away while the game is in the background. Three rebuilds all but the reflections.
  $('view').addEventListener('webglcontextrestored', () => setTimeout(reflect));
  const icons = iconMaker();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  const world = buildWorld(scene), grill = buildGrill(scene), fx = buildFx(scene), dog = makeDog(); scene.add(dog.g);

  // serving board
  const boardM = new THREE.MeshStandardMaterial({ map: oak(2, 1, [28, 48, 38]), roughness: 0.6 });
  const boardMesh = rbox(scene, BOARD.x1 - BOARD.x0 + 0.1, 0.03, 0.36, 0.012, boardM, (BOARD.x0 + BOARD.x1) / 2, BOARD.y, BOARD.z);

  // trays and sides on the counter, rebuilt for each night's menu
  const stock = new THREE.Group(); scene.add(stock); let hits = [];
  const hit = (kind, i, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); m.updateMatrixWorld(); m.userData = { kind, i }; return m; };
  let fixed = [], menuNow = null; const fixHits = () => (fixed = [
    ...Array.from({ length: 12 }, (_, i) => { const p = slotPos(i); return hit('slot', i, p.x, p.y + 0.03, p.z, 0.28, 0.1, 0.38); }),
    ...[0, 1, 2].map((k) => hit('knob', k, L.grillX + (k - 1) * 0.57, 0.93, L.grillZ + 0.29, 0.5, 0.2, 0.12)),
    ...SPOTS.map((p, i) => hit('guest', i, p.x, 1.05, p.z, 0.62, 1.7, 0.4)),
  ]);
  const dogHit = hit('dog', 0, 0, 0, 0, 0.55, 1.1, 0.75);
  function layStock(n) {
    menuNow = n; stock.clear(); hits = [];
    if (L.tall) {
      const make = (t) => (MEATS[t] ? [makeTray(t, true), 'tray', 0.43] : TOPS[t] ? [makeTopStand(t, true), 'top', 0.38] : [makeSideStand(t, true), 'side', 0.42]);
      for (const [t, x, z, w, d] of shelves(n.meats, [...n.sides, ...n.tops])) { const [g, kind, own] = make(t); g.scale.setScalar(Math.min(1, (w / own) * 0.97, kind === 'tray' ? 0.92 : 0.86)); g.position.set(x, COUNTER.y, z); stock.add(g); hits.push(hit(kind, t, x, COUNTER.y + 0.06, z, w, 0.14, d)); }
      return;
    }
    const w = 0.47, m = n.meats.length, x0 = -0.85 - ((m - 1) * w) / 2;
    n.meats.forEach((t, i) => { const g = makeTray(t); g.position.set(x0 + i * w, 0.91, 0.79); stock.add(g); hits.push(hit('tray', t, x0 + i * w, 0.97, 0.79, w, 0.14, 0.44)); });
    // The pita basket, then the fillings and the sodas in two rows. The back row stands on a shelf.
    const put = (g, x, y, z) => { g.position.set(x, y, z); stock.add(g); };
    const two = n.sides.includes('plate'), pita = makeSideStand('pita'), py = two ? 1.02 : 0.91, pz = two ? 0.57 : 0.79; if (two) pita.scale.setScalar(0.8);
    put(pita, 0.8, py, pz); hits.push(hit('side', 'pita', 0.8, py + 0.09, pz, 0.4, 0.2, two ? 0.28 : 0.42));
    if (two) { const g = makeSideStand('plate'); g.scale.setScalar(0.85); put(g, 0.82, 0.91, 0.82); hits.push(hit('side', 'plate', 0.82, 0.97, 0.82, 0.38, 0.16, 0.28)); }
    if (n.sides.includes('drink')) { rbox(stock, 1.5, 0.11, 0.27, 0.012, boardM, 1.38, 0.965, 0.57); const g = makeSideStand('drink'); g.scale.setScalar(0.8); put(g, 1.96, 1.02, 0.57); hits.push(hit('side', 'drink', 1.96, 1.12, 0.57, 0.35, 0.28, 0.28)); }
    n.tops.forEach((t) => { const [x, back] = { tahini: [1.24], salad: [1.6], pickles: [1.96], onion: [1.24, 1], matbucha: [1.6, 1] }[t], y = back ? 1.02 : 0.91, z = back ? 0.57 : 0.83; put(makeTopStand(t), x, y, z); hits.push(hit('top', t, x, y + 0.06, z, 0.35, 0.16, 0.28)); });
  }
  const boardHits = () => game.board.map((_, i) => { const p = game.boardPos(i); return hit('board', i, p.x, p.y + 0.02, p.z, (BOARD.x1 - BOARD.x0) / game.boardSize, 0.1, 0.36); });

  const v = new THREE.Vector3();
  const project = (p) => { v.copy(p).project(camera); return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H }; };
  let W = 1, H = 1;
  const ui = new UI({ project, icons, save, store });
  const game = new Game({ scene, grill, fx, dog, ui, save });
  world.apply(save.up); layStock(NIGHTS[Math.min(save.unlocked, 5)]);

  // ---- rendering ----
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.5, 1.15);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  // Sharpness, edge smoothing, bloom, and how many frames share one shadow. A phone starts one step down.
  const touch = matchMedia('(pointer:coarse)').matches, TIERS = [[2, 4, true, 1], [1.5, 4, true, 1], [1.25, 2, false, 2], [1, 2, false, 3]], LOW = TIERS.length - 1, FIRST = touch ? 1 : 0;
  if (touch) world.lamp.shadow.mapSize.set(1024, 1024);
  let tier = save.quality === 'low' ? LOW : FIRST, tickets = 0;
  function arrange(tall) {
    for (const d of drags.values()) letGo(d); drags.clear(); cursor = hover = null;
    setLayout(tall); document.body.classList.toggle('tall', tall); grill.arrange(); world.arrange(tall); boardMesh.position.x = (BOARD.x0 + BOARD.x1) / 2; fixHits(); layStock(menuNow); game.relayout();
  }
  function size() {
    W = view.clientWidth || innerWidth; H = view.clientHeight || innerHeight; const [sharp, ms, glow] = TIERS[tier], dpr = Math.min(devicePixelRatio || 1, sharp);
    if (!fixed.length || W / H < 0.85 !== L.tall) arrange(W / H < 0.85);
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== ms) { rt.samples = ms; rt.dispose(); }
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); composer.setPixelRatio(dpr); composer.setSize(W, H); bloom.enabled = glow;
    renderer.shadowMap.needsUpdate = true; camera.aspect = W / H;
    ui.resize(W, H, Math.min(devicePixelRatio || 1, 2)); ui.top = $('bar').offsetHeight + (L.tall ? 2 : 8);
    let fov;
    if (L.tall) {
      const c = tallCamera(camera.aspect, (ui.top + Math.min(128, H * 0.17)) / H, 1 - (14 + safe()) / H); fov = c.fov; home.set(L.cx, c.y, c.z); aim.set(L.cx, c.y + c.dy * 3, c.z + c.dz * 3);
    } else {
      // Keep the grill and all four guests in view on every shape of window: widen, then step back.
      const need = 2.5, a = camera.aspect, low = clamp((480 - H) / 90), half = (f) => Math.tan(f / 114.6) * a; fov = clamp(2 * Math.atan(0.926 / a) * 57.3, 53 + low * 3, 62); const back = Math.max(0, need / half(fov) - 2.7);
      home.set(0.02, 3.08 + back * 0.42, 2.72 + back * 0.9); aim.set(0.05, 1.17 - low * 0.1 + Math.min(back * 0.2, 1.7), -1.4);
    }
    camera.fov = fov; camera.updateProjectionMatrix(); fx.resize((H * dpr) / (2 * Math.tan(fov / 114.6)));
  }
  const safe = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe')) || 0;
  const home = new THREE.Vector3(), aim = new THREE.Vector3(), eye = new THREE.Vector3(3.4, 2.2, 1.6), look = new THREE.Vector3(-1.5, 1.0, -0.8), par = new THREE.Vector2(), ptr = new THREE.Vector2();
  const view = $('view'), drags = new Map(); let cursor = null, hover = null;
  addEventListener('resize', size); size();

  // ---- input ----
  // Every finger has its own drag, so two thumbs can work at once.
  const LIFT = 44; // a dragged piece floats this far above the finger, in pixels, so the finger does not hide it
  const isTouch = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.22), P = new THREE.Vector3();
  const aimRay = (x, y) => { ptr.set((x / W) * 2 - 1, -(y / H) * 2 + 1); ray.setFromCamera(ptr, camera); };
  const pickAt = (x, y) => { aimRay(x, y); dogHit.position.copy(dog.g.position).y = 0.55; dogHit.updateMatrixWorld(); return ray.intersectObjects([...fixed, ...hits, ...boardHits(), dogHit], false)[0]?.object.userData || null; };
  /** A finger is wide: if it lands on nothing useful, take the nearest thing within reach. */
  const touchAt = (x, y) => {
    const h = pickAt(x, y); if (h && (live[h.kind]?.(h.i) ?? true)) return h;
    const gap = (a) => Math.hypot(Math.max(a.l - x, 0, x - a.l - a.w), Math.max(a.t - y, 0, y - a.t - a.h)), near = targets().filter((a) => gap(a) < 20).sort((a, b) => gap(a) - gap(b))[0];
    return near || h;
  };
  view.addEventListener('pointerdown', (e) => {
    cursor = null; if (game.phase !== 'play' || paused || e.button) return; audio.start(); const t = isTouch(e), h = (t ? touchAt : pickAt)(e.clientX, e.clientY); if (!h) return; try { view.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    drags.set(e.pointerId, { h, x: e.clientX, y: e.clientY, moved: false, up: t ? LIFT : 0, v0: h.kind === 'knob' ? game.levels[h.i] : 0 }); if (t) hover = h;
  });
  view.addEventListener('pointermove', (e) => {
    const drag = drags.get(e.pointerId), t = isTouch(e); if (!t) par.set((e.clientX / W) * 2 - 1, (e.clientY / H) * 2 - 1);
    if (game.phase !== 'play' || paused) return;
    if (!t) { hover = pickAt(e.clientX, e.clientY); view.style.cursor = hover && (hover.kind !== 'slot' || game.slots[hover.i] || game.flares[hover.i]) && (hover.kind !== 'board' || game.board[hover.i]) ? 'pointer' : 'default'; }
    if (!drag) return; const d = Math.hypot(e.clientX - drag.x, e.clientY - drag.y), far = t ? 16 : 12;
    if (drag.h.kind === 'knob') { const n = drag.v0 + Math.round((e.clientX - drag.x - (e.clientY - drag.y)) / 26); if (d > far) { drag.moved = true; game.setKnob(drag.h.i, n); } return; }
    if (!drag.moved && d > far) { drag.moved = true; lift(drag); }
    if (drag.mesh) { if (t) hover = pickAt(e.clientX, e.clientY - drag.up); aimRay(e.clientX, e.clientY - drag.up); if (ray.ray.intersectPlane(plane, P)) drag.mesh.position.lerp(P, 0.6); }
  });
  function lift(drag) {
    const { kind, i } = drag.h;
    if (kind === 'tray' || kind === 'side' || kind === 'top') { drag.mesh = kind === 'tray' ? makeMeat(i) : kind === 'top' ? makeTop(i) : DISHES[i] ? makeDish(i) : makeSide(i); drag.temp = true; scene.add(drag.mesh); drag.mesh.position.copy(trayPos(i)).y = 1.2; }
    else if (kind === 'slot' && game.slots[i] && !game.slots[i].busy) { drag.it = game.slots[i]; drag.it.busy = true; drag.mesh = drag.it.mesh; }
    else if (kind === 'board' && game.board[i] && !game.board[i].busy && !game.board[i].meats?.some((m) => m.busy)) { drag.it = game.board[i]; drag.it.busy = true; drag.mesh = drag.it.mesh; }
  }
  /** A drag that cannot finish: what came from the counter disappears, the rest goes back. */
  function letGo(d) { if (d.temp) scene.remove(d.mesh); else if (d.it) d.it.busy = false; }
  const tap = ({ kind, i }) => {
    if (kind === 'tray') game.place(i, undefined, trayPos(i)); else if (kind === 'side') game.addSide(i, trayPos(i)); else if (kind === 'top') game.addTop(i, trayPos(i)); else if (kind === 'slot') game.tapSlot(i); else if (kind === 'board') game.tapBoard(i);
    else if (kind === 'knob') game.setKnob(i, game.levels[i] % 5 + 1); else if (kind === 'guest') game.serve(game.guests.find((g) => g.i === i)); else if (kind === 'dog') game.shoo();
  };
  const up = (e) => {
    const d = drags.get(e.pointerId); drags.delete(e.pointerId); if (d && d.up) hover = null; if (!d) return;
    if (d.moved && d.mesh) return drop(d, (d.up && pickAt(e.clientX, e.clientY - d.up)) || pickAt(e.clientX, e.clientY)); if (d.moved || game.phase !== 'play') return;
    tap(d.h);
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', (e) => { const d = drags.get(e.pointerId); drags.delete(e.pointerId); if (d?.up) hover = null; if (d?.mesh) drop(d, null); });
  const trayPos = (t) => { const h = hits.find((x) => x.userData.i === t); return h ? h.position.clone() : new THREE.Vector3(0, 1, 0.8); };
  function drop(d, to) {
    const { kind, i } = d.h, k = to?.kind;
    if (d.temp) { const p = d.mesh.position.clone(); scene.remove(d.mesh); const b = k === 'board' ? game.board[to.i] : null;
      if (kind === 'side') { if (i === 'drink') { const g = k === 'guest' && game.guests.find((q) => q.i === to.i); if (g) game.pour(p, g); } else if (k === 'board') game.addSide(i, p); return; }
      if (kind === 'top') { if (k === 'board') game.addTop(i, p, b?.meats ? b : undefined); return; }
      if (k === 'slot') game.place(i, game.slots[to.i] ? undefined : to.i, p); return; }
    const it = d.it, list = kind === 'slot' ? game.slots : game.board; it.busy = false; if (list[i] !== it) return;
    if (game.phase !== 'play') return;
    if (kind === 'slot') {
      if (k === 'slot' && !game.slots[to.i]) { game.slots[i] = null; game.slots[to.i] = it; it.busy = true; game.fly(it.mesh, game.meatPos(to.i, it), { dur: 0.15, arc: 0.03, done: () => { it.busy = false; audio.play('place'); } }); return; }
      if (k === 'board' && game.take(i, to.i)) return;
      if (k === 'dog') return game.toss(i);
      if (k === 'guest') { const b = game.board.indexOf(null), g = game.guests.find((q) => q.i === to.i); if (b >= 0 && g) { game.slots[i] = null; game.board[b] = it; game.serve(g, b); if (game.board[b] === it) { game.board[b] = null; game.slots[i] = it; } else return; } }
      it.busy = true; game.fly(it.mesh, game.meatPos(i, it), { dur: 0.2, arc: 0.05, done: () => (it.busy = false) }); return;
    }
    if (k === 'guest') { const g = game.guests.find((q) => q.i === to.i); if (g) game.serve(g, i); if (game.board[i] !== it) return; }
    if (k === 'board' && to.i !== i) { const p = game.board[to.i]; if (MEATS[it.type] && accepts(p, it.type)) { game.board[i] = null; return game.stuff(p, it); } }
    if (k === 'dog') return game.toss(i, true);
    if (it.side && k !== 'board' && !it.meats?.length && !it.fill?.length) { game.active = it; return game.tapBoard(i); }
    if (k === 'slot' && !it.side && !game.slots[to.i]) { game.board[i] = null; game.slots[to.i] = it; it.age = 0; it.busy = true; game.fly(it.mesh, game.meatPos(to.i, it), { dur: 0.2, arc: 0.05, scale: 1.12, done: () => { it.busy = false; audio.play('place'); } }); return; }
    game.toBoard(it, i);
  }
  // ---- arrow keys ----
  // The highlight moves over everything a tap would do something with. Rows from the guests down to the counter.
  const box = new THREE.Box3(), corner = new THREE.Vector3();
  const live = { slot: (i) => game.slots[i] || game.flares[i] > 0, board: (i) => game.board[i], guest: (i) => game.guests.some((g) => g.i === i && g.state === 'wait'), dog: () => game.dogState.s === 'beg' || game.dogState.s === 'come' };
  const rowOf = ({ kind, i }, z) => (L.tall ? { guest: 0, dog: 0, board: 1, slot: i < 6 ? 2 : 3, knob: 4 }[kind] ?? (z < 1.4 ? 5 : z < 1.75 ? 6 : 7) : kind === 'guest' || kind === 'dog' ? 0 : kind === 'slot' && i < 6 ? 1 : kind === 'slot' || kind === 'board' ? 2 : kind === 'knob' || z < 0.7 ? 3 : 4);
  function targets() {
    dogHit.position.copy(dog.g.position).y = 0.55; dogHit.updateMatrixWorld();
    return [...fixed, ...hits, ...boardHits(), dogHit].filter((m) => live[m.userData.kind]?.(m.userData.i) ?? true).map((m) => {
      box.setFromObject(m); let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      for (let c = 0; c < 8; c++) { const p = project(corner.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z)); l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); }
      return { kind: m.userData.kind, i: m.userData.i, row: rowOf(m.userData, m.position.z), x: (l + r) / 2, y: (t + b) / 2, l, t, w: r - l, h: b - t };
    });
  }
  const target = (all = targets()) => cursor && all.find((a) => a.kind === cursor.kind && a.i === cursor.i);
  function move(dx, dy) {
    document.activeElement?.blur(); const all = targets(), at = target(all) || cursor;
    if (!at) { cursor = all.find((a) => a.kind === 'tray'); return; }
    const u = W / 1440, rest = all.filter((a) => a.kind !== at.kind || a.i !== at.i);
    const best = (list, cost) => list.reduce((m, a) => (!m || cost(a) < cost(m) ? a : m), null), ahead = rest.filter((a) => (a.x - at.x) * dx > 2);
    const to = dx ? best(ahead.filter((a) => a.row === at.row), (a) => Math.abs(a.x - at.x)) || best(ahead, (a) => Math.abs(a.x - at.x) + Math.abs(a.row - at.row) * 150 * u)
      : best(rest.filter((a) => (a.row - at.row) * dy > 0), (a) => Math.abs(a.x - at.x) + Math.abs(a.row - at.row) * 150 * u);
    if (to) cursor = to;
  }
  // The same keys walk over the buttons of a menu.
  function moveFocus(dx, dy) {
    const list = [...document.querySelectorAll('.screen:not([hidden]) button:not(:disabled)')].map((e) => { const r = e.getBoundingClientRect(); return { e, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }), at = list.find((a) => a.e === document.activeElement);
    if (!at) { list[0]?.e.focus(); return; }
    const cost = (a) => { const f = (a.x - at.x) * dx + (a.y - at.y) * dy, s = Math.abs((a.x - at.x) * dy) + Math.abs((a.y - at.y) * dx); return f > 4 ? f + s * 0.6 : Infinity; };
    const to = list.reduce((m, a) => (cost(a) < cost(m) ? a : m), at); if (cost(to) < Infinity) to.e.focus();
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) return; const k = e.key.toLowerCase(), dir = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (dir) { e.preventDefault(); return game.phase === 'play' && !paused ? move(...dir) : moveFocus(...dir); }
    if (e.repeat) return;
    if (k === 'enter' && game.phase === 'play' && !paused && cursor) { e.preventDefault(); if (target()) tap(cursor); return; }
    if (k === 'm') return mute(); if (k === 'n') return tune(); if ((k === 'escape' || k === 'p') && game.phase === 'play') return pause(!paused); if (game.phase !== 'play' || paused) return;
    const m = Object.keys(MEATS).find((t) => MEATS[t].key === k), s = Object.keys(SIDES).find((t) => SIDES[t].key === k), o = Object.keys(TOPS).find((t) => TOPS[t].key === k), g = 'zxcv'.indexOf(k);
    if (m && game.night.meats.includes(m)) game.place(m, undefined, trayPos(m)); else if (s && game.night.sides.includes(s)) game.addSide(s, trayPos(s)); else if (o && game.night.tops.includes(o)) game.addTop(o, trayPos(o)); else if (g >= 0) game.serve(game.guests.find((q) => q.i === g));
    else if (k === ' ') { e.preventDefault(); const f = game.flares.findIndex((x) => x > 0); if (f >= 0) game.douse(f); else if (game.dogState.s === 'beg' || game.dogState.s === 'come') game.shoo(); }
  });

  // A long press or a pinch is never meant for the browser here.
  for (const n of ['contextmenu', 'gesturestart', 'dragstart']) document.addEventListener(n, (e) => e.preventDefault());

  // ---- screens ----
  let paused = false;
  const pause = (on) => { paused = on; if (on) { ui.show('pause'); document.body.dataset.phase = 'pause'; audio.setSizzle(0, 0); audio.setMusic(0.4); $('resume').focus(); } else { ui.show(''); document.body.dataset.phase = 'play'; audio.setMusic(1); } };
  const switches = () => { for (const [cls, name, on] of [['music', 'Music', save.music], ['sound', 'Sound', !save.muted]]) document.querySelectorAll(`.${cls}`).forEach((b) => { if (!b.firstElementChild) b.textContent = `${name} ${on ? 'on' : 'off'}`; b.setAttribute('aria-pressed', on); }); };
  const mute = () => { save.muted = !save.muted; audio.setMuted(save.muted); store(); switches(); }, tune = () => { save.music = !save.music; audio.start(); audio.setMusicOn(save.music); store(); switches(); };
  // Someone who had switched everything off before there were two switches gets no music either.
  save.music ??= !save.muted; audio.muted = save.muted; audio.musicOn = save.music; switches();
  function begin(i) { audio.start(); audio.play('click'); audio.setMusic(1); paused = false; const n = i >= NIGHTS.length ? ENDLESS : NIGHTS[i]; game.nightIndex = i; cursor = null; audio.song(i); layStock(n); ui.show(''); game.start(n); size(); ui.toast(n.title); }
  function toMenu() { game.clear(); game.phase = 'menu'; paused = false; ui.menu(); crowd(); }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.id) { const u = UPGRADES.find((x) => x.id === b.dataset.id); if (save.cash >= u.cost && !save.up[u.id]) { save.cash -= u.cost; save.up[u.id] = true; store(); audio.start(); audio.play('serve'); world.apply(save.up); ui.menu(); } return; }
    if (b.classList.contains('music')) { if (b.classList.contains('icon')) b.blur(); return tune(); } if (b.classList.contains('sound')) return mute();
    if (b.dataset.i) return begin(+b.dataset.i);
    ({ full: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => ($('full').hidden = true)), resume: () => pause(false), stop: () => pause(true), quit: toMenu, home: toMenu, restart: () => begin(game.nightIndex), quality: () => { tier = tier === LOW ? FIRST : LOW; save.quality = tier === LOW ? 'low' : 'auto'; store(); size(); label(); } })[b.id]?.();
  });
  const label = () => ($('quality').textContent = tier === LOW ? 'Graphics: fast' : 'Graphics: full'); label();
  $('full').hidden = !(touch && document.fullscreenEnabled); document.addEventListener('fullscreenchange', () => ($('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.phase === 'play' && !paused) pause(true); });
  // A few friends hang out on the balcony behind the menu.
  function crowd() {
    [[0.85, -2.3, 0.35], [2.4, -3.0, -0.7], [0.25, -2.9, 0.7]].forEach(([x, z, r], i) => { const p = makePerson(['friend', 'savta', 'hungry'][i]); p.g.position.set(x, 0, z); p.g.rotation.y = r; p.setMood('happy'); p.setPose('dance'); p.plate.visible = i !== 2; scene.add(p.g); game.party.push({ p, path: [], pi: i }); });
    ['picanha', 'chorizo', 'newyork', 'kebab', 'pargit'].forEach((t, i) => { const s = [8, 9, 7, 2, 10][i], mesh = makeMeat(t); mesh.userData.sear.set(0.9, 0.95); const it = { type: t, sear: [0.9, 0.95], down: 0, cold: 0, mesh, busy: true }; mesh.position.copy(game.meatPos(s, it)); scene.add(mesh); game.slots[s] = it; });
    game.heats = [1, 1.1, 1];
  }
  ui.menu(); crowd();

  // ---- loop ----
  let then = performance.now(); let t = 0, slow = 0, frames = 0, smokeT = 0;
  function frame() {
    const now = performance.now(), raw = (now - then) / 1000; then = now; const dt = Math.min(raw, 0.05); if (!paused) t += dt;
    if (!paused) { game.update(dt); if (fx.update(dt, t, game.phase !== 'end' ? game.phase === 'play' && game.night.fireworks : game.night.fireworks)) audio.play('boom'); }
    if (game.phase === 'menu' && (smokeT -= dt) < 0) { smokeT = 0.16; const s = game.slots.filter(Boolean); if (s.length) { const m = s[(Math.random() * s.length) | 0]; fx.puff(m.mesh.position, 0, 1); if (Math.random() < 0.4) fx.sparks(m.mesh.position, 3, undefined, 0.6); } }
    world.update(t); grill.update(t, game.heats, game.levels, dt);
    const menu = game.phase === 'menu', portrait = L.tall; if (renderer.shadowMap.autoUpdate = TIERS[tier][3] === 1) tickets = 0; else if (++tickets % TIERS[tier][3] === 0) renderer.shadowMap.needsUpdate = true;
    if (menu) { const a = t * 0.09; P.set((portrait ? 0.6 : 0.95) + Math.sin(a) * 0.4, 2.1 + Math.sin(a * 0.7) * 0.12, portrait ? 3.6 : 2.5); v.set(portrait ? 0 : 0.62 - Math.sin(a) * 0.2, portrait ? 0.8 : 1.3, -1.6); } else { P.copy(home); P.x += par.x * 0.09; P.y -= par.y * 0.05; v.copy(aim); }
    const k = 1 - Math.exp(-dt * (menu ? 1.6 : 3.4)); eye.lerp(P, k); look.lerp(v, k); camera.position.copy(eye); camera.lookAt(look);
    if (game.lastStrike && game.t - game.lastStrike < 0.35) camera.position.x += Math.sin(game.t * 70) * 0.012;
    camera.updateMatrixWorld();
    if (!paused) { ui.frame(game, dt, hover); if (cursor && game.phase === 'play') { const c = target(); if (c) { cursor = c; ui.cursor(c, t); } } }
    composer.render();
    // Step the quality down when the device cannot hold 45 frames a second. The first second does not count, it is spent on loading.
    if (save.quality === 'auto' && !document.hidden && tier < LOW && t > 1 && raw < 0.5) { frames++; slow += raw; if (slow > 1.5) { if (slow / frames > 1 / 45) { tier++; size(); label(); } frames = slow = 0; } }
  }
  renderer.setAnimationLoop(frame);
  $('loading').remove(); document.body.classList.add('loaded');
  const spot = (kind, i) => project(fixed.find((m) => m.userData.kind === kind && m.userData.i === i).position);
  window.bbq = { game, save, ui, begin, toMenu, frame, renderer, camera, project, targets, spot, get tier() { return tier; }, get cursor() { return cursor; } };
}

/** Photographs order lines for the slips, each different dish once. A small renderer of its own does it, so a new dish can be drawn mid-game. */
function iconMaker() {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), cache = {}; r.setPixelRatio(1); r.setSize(160, 160, false); r.setClearColor(0, 0); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene(); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.7;
  const l = new THREE.DirectionalLight('#ffe6c2', 2.3); l.position.set(-1, 3, 2); s.add(l, new THREE.HemisphereLight('#fff', '#7a5a40', 0.9));
  const c = new THREE.PerspectiveCamera(22, 1, 0.1, 10);
  const cooked = (t, d) => { const m = makeMeat(t), s = { rare: 0.72, well: 1.2 }[d] || 0.95; m.userData.sear.set(s, s - 0.08); m.rotation.y = 0.5; return m; };
  return (line) => {
    const key = [line.type, ...(line.meats || []).map((m) => m.type + m.doneness), ...[...(line.fill || [])].sort()].join(); if (cache[key]) return cache[key];
    let g, up = 1, zoom = 4.6;
    if (DISHES[line.type]) { g = makeDish(line.type); line.meats.forEach((m) => g.userData.put(cooked(m.type, m.doneness), m.type)); line.fill.forEach((t) => g.userData.top(t)); zoom = 3.5; up = line.type === 'pita' ? 1.25 : 1.6; }
    else { g = makeSide(line.type); up = 0.6; }
    const b = new THREE.Box3().setFromObject(g).getBoundingSphere(new THREE.Sphere()); s.add(g); c.position.copy(b.center).add(new THREE.Vector3(0, up, 0.8).normalize().multiplyScalar(b.radius * zoom)); c.lookAt(b.center);
    r.render(s, c); s.remove(g); return (cache[key] = r.domElement.toDataURL('image/png'));
  };
}
boot();
