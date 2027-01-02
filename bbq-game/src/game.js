// The night itself: guests, cooking, serving, the dog and flare-ups.
import * as THREE from 'three';
import * as R from './rules.js';
import { GUESTS } from './levels.js';
import { makeMeat, makeSide, makeDish, makeTop } from './meat.js';
import { makePerson } from './people.js';
import { slotPos, zoneOf, GRATE_Y } from './grill.js';
import { audio } from './audio.js';
import { L, SPOTS, BOARD } from './layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PARTY = [[0.75, -3.3], [1.45, -3.65], [2.15, -3.3], [2.75, -3.6], [1.1, -2.85], [1.8, -2.75], [2.55, -2.8], [0.2, -2.9]].map(([x, z]) => V(x, 0, z));
const DOOR = V(4.0, 0, -2.0), INSIDE = V(5.6, 0, -2.0);
const isReady = (b) => !!b && !b.busy && !b.meats?.some((m) => m.busy);
const rand = (a, b) => a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];

export class Game {
  constructor({ scene, grill, fx, dog, ui, save }) {
    Object.assign(this, { scene, grill, fx, dog, ui, save });
    this.phase = 'menu'; this.levels = [3, 3, 3]; this.heats = [0.5, 0.5, 0.5]; this.tweens = []; this.t = 0;
    this.slots = Array(12).fill(null); this.flares = Array(12).fill(0); this.board = []; this.guests = []; this.party = [];
    this.dogState = { s: 'idle', t: 5, target: null }; dog.g.position.set(3.1, 0, -1.9);
  }

  get window() { return this.save.up.thermo ? 0.187 : 0.14; }
  get boardSize() { return this.save.up.board ? 8 : 6; }
  boardPos(i) { const n = this.boardSize; return V(BOARD.x0 + ((BOARD.x1 - BOARD.x0) * (i + 0.5)) / n, BOARD.y + 0.03, BOARD.z); }

  start(night) {
    this.clear();
    Object.assign(this, { night, time: 0, money: 0, strikes: 0, combo: 0, bestCombo: 0, meats: 0, perfects: 0, happy: 0, ratings: [], nextGuest: 1.2, phase: 'play', closing: false, arrived: 0 });
    this.levels = [3, 3, 3]; this.heats = [0.7, 0.7, 0.7]; this.board = Array(this.boardSize).fill(null);
    this.steal = rand(20, 30); this.dogState = { s: 'idle', t: 4 };
    this.ui.nightStart(this);
  }

  clear() {
    for (const it of [...this.slots, ...this.board]) if (it) { this.scene.remove(it.mesh); it.meats?.forEach((m) => this.scene.remove(m.mesh)); }
    this.active = null;
    for (const g of [...this.guests, ...this.party]) this.removeGuest(g);
    for (const w of this.tweens) if (w.kill) this.scene.remove(w.o);
    if (this.dog.carry) { this.scene.remove(this.dog.carry); this.dog.carry = null; }
    this.tweens = []; this.slots.fill(null); this.flares.fill(0); this.board = []; this.guests = []; this.party = []; this.dog.beg = 0;
  }
  removeGuest(g) { this.scene.remove(g.p.g); this.ui.dropGuest(g); }

  /** The phone was turned: finish every move at once and put everything in its new place. */
  relayout() {
    for (let n = 0; n < 9 && this.tweens.length; n++) this.stepTweens(9);
    this.slots.forEach((it, i) => it && it.mesh.position.copy(this.meatPos(i, it)));
    this.board.forEach((it, i) => { if (it) { it.mesh.position.copy(this.boardPos(i)); it.mesh.position.y += it.mesh.userData.h || 0.01; } });
    for (const g of this.guests) { if (g.state === 'wait' || g.state === 'pay') g.p.g.position.copy(g.spot); else if (g.state === 'enter') g.path = [V(g.spot.x, 0, -2.0), g.spot.clone()]; }
    if (this.dogState.s === 'beg') this.dog.g.position.set(L.beg[0], 0, L.beg[1]);
  }

  // ---- moving things ----
  fly(o, to, { dur = 0.35, arc = 0.35, spin = 0, done, kill, scale } = {}) {
    this.tweens = this.tweens.filter((w) => w.o !== o || w.kill);
    this.tweens.push({ o, a: o.position.clone(), b: to.clone(), t: 0, dur, arc, spin, r0: o.rotation.z, done, kill, s0: o.scale.x, s1: scale ?? o.scale.x });
  }
  stepTweens(dt) {
    const run = this.tweens; this.tweens = []; const keep = [];
    for (const w of run) {
      w.t += dt / w.dur; const k = Math.min(1, w.t), e = k * k * (3 - 2 * k);
      w.o.position.lerpVectors(w.a, w.b, e); w.o.position.y += Math.sin(Math.PI * k) * w.arc;
      w.o.rotation.z = w.r0 + w.spin * e; w.o.scale.setScalar(w.s0 + (w.s1 - w.s0) * e);
      if (k < 1) keep.push(w); else { if (w.kill) this.scene.remove(w.o); w.done?.(); }
    }
    this.tweens = [...keep, ...this.tweens];
  }

  // ---- player actions ----
  freeSlot() {
    // Middle columns first, so a tap never puts meat on the coldest burner by surprise.
    return [8, 9, 7, 10, 6, 11, 2, 3, 1, 4, 0, 5].find((i) => !this.slots[i]) ?? -1;
  }
  place(type, slot = this.freeSlot(), from) {
    if (this.phase !== 'play' || !this.night.meats.includes(type)) return false;
    if (slot < 0 || this.slots[slot]) { this.no('The grill is full'); return false; }
    const mesh = makeMeat(type); mesh.scale.setScalar(1.12); const it = { type, sear: [0, 0], down: 0, cold: 0, mesh, busy: true, rung: [false, false] };
    mesh.position.copy(from || V(-1, 1.3, 0.7)); mesh.rotation.y = rand(-0.12, 0.12); this.scene.add(mesh); this.slots[slot] = it;
    this.fly(mesh, this.meatPos(slot, it), { done: () => { it.busy = false; audio.play('place'); this.fx.puff(mesh.position, 0, 4); this.fx.sparks(mesh.position, 5); } });
    this.ui.event('place');
    return true;
  }
  meatPos(slot, it) { const p = slotPos(slot); p.y = GRATE_Y - 0.032 + it.mesh.userData.h; return p; }

  tapSlot(i) {
    if (this.flares[i] > 0) return this.douse(i);
    const it = this.slots[i]; if (!it || it.busy) return;
    const act = R.tapAction(it);
    if (act === 'flip') this.flip(i); else if (act === 'take') this.take(i); else if (act === 'toss') this.toss(i);
    else { this.no(); this.ui.pop('Not yet', it.mesh.position, 'meh'); }
  }
  flip(i) {
    const it = this.slots[i]; it.busy = true;
    const q = R.grade(R.sideQuality(it.sear[it.down], 1, this.window));
    if (it.sear[it.down] > 0.3) this.ui.pop(q.id === 'bad' ? (it.sear[it.down] > 1 ? 'Too dark' : 'Too early') : q.label, it.mesh.position, q.id);
    it.down = 1 - it.down; audio.play('flip');
    this.fly(it.mesh, this.meatPos(i, it), { dur: 0.42, arc: 0.42, spin: Math.PI, done: () => { it.busy = false; this.fx.puff(it.mesh.position, 0, 4); this.fx.sparks(it.mesh.position, 6); } });
    this.ui.event('flip');
  }
  /** The pita or plate the next filling goes to: the chosen one, or the last one still on the board. */
  get dish() { return this.board.includes(this.active) ? this.active : this.board.findLast((b) => R.DISHES[b?.type]) || null; }
  /** Take a piece off the grill: into the dish at `to`, or the chosen one when no place is given. What does not fit there waits on the board. */
  take(i, to) {
    const it = this.slots[i], p = to === undefined ? this.dish : this.board[to];
    if (R.accepts(p, it.type)) { this.slots[i] = null; this.stuff(p, it); this.ui.event('take'); return true; }
    if (to === undefined || this.board[to]) to = this.board.indexOf(null);
    if (to < 0) { this.no('The board is full'); return false; }
    this.slots[i] = null; this.toBoard(it, to); audio.play('take'); this.ui.event('take'); return true;
  }
  toBoard(it, i) {
    this.board[i] = it; it.busy = true; const p = this.boardPos(i); p.y += it.mesh.userData.h || 0.01;
    this.fly(it.mesh, p, { dur: 0.4, arc: 0.45, scale: (this.boardSize > 6 ? 0.82 : 0.95) * (it.type === 'pita' ? 1.13 : 1), done: () => (it.busy = false) });
  }
  /** Put a piece of meat into a pita or onto a plate. */
  stuff(p, it) {
    p.meats.push(it); it.busy = true; this.active = p; audio.play('take');
    const to = this.boardPos(this.board.indexOf(p)); to.y += 0.1;
    this.fly(it.mesh, to, { dur: 0.36, arc: 0.4, scale: 0.7, done: () => { it.busy = false; p.mesh.userData.put(it.mesh, it.type); this.fx.puff(to, 0, 3); this.ui.event('stuffed'); } });
  }
  /** Take the last piece out of a dish again. It waits on the board, as hot and as cooked as it was. */
  unstuff(p) {
    const to = this.board.indexOf(null); if (to < 0) return this.no('The board is full');
    const it = p.meats.pop(); p.mesh.userData.take(this.scene); this.toBoard(it, to); audio.play('take');
  }
  /** Add a filling to the chosen dish, or take it out again if it is already there. */
  addTop(type, from, p = this.dish) {
    if (this.phase !== 'play' || !this.night.tops.includes(type)) return;
    if (!p) return this.no(this.night.sides.includes('plate') ? 'Take a pita or a plate first' : 'Take a pita first');
    this.active = p; audio.play('side'); const D = p.mesh.userData;
    if (p.fill.includes(type)) { p.fill.splice(p.fill.indexOf(type), 1); D.drop(type); this.ui.pop(`No ${R.TOPS[type].ask}`, p.mesh.position, 'meh'); return; }
    p.fill.push(type); const m = makeTop(type), to = this.boardPos(this.board.indexOf(p)); m.position.copy(from); to.y += 0.07; this.scene.add(m);
    this.fly(m, to, { dur: 0.26, arc: 0.3, kill: true, done: () => { if (p.fill.includes(type)) D.top(type); } }); this.ui.event('top');
  }
  /** A soda goes straight to the guest who asked for it, the most impatient one first. */
  pour(from, only) {
    const open = (g) => g.lines.find((l) => l.type === 'drink' && !l.done), g = this.guests.filter((q) => q.state === 'wait' && open(q) && (!only || q === only)).sort((a, b) => a.patience - b.patience)[0];
    if (!g) return this.no(only ? 'This guest did not ask for a soda' : 'Nobody is waiting for a soda');
    const l = open(g), mesh = makeSide('drink'); l.done = true; l.quality = 1; this.soothe(g); mesh.position.copy(from); this.scene.add(mesh);
    this.fly(mesh, g.p.g.position.clone().add(V(0, 1.05, 0.25)), { dur: 0.45, arc: 0.5, kill: true, scale: 0.7 }); audio.play('side'); this.ui.refresh(g);
    if (g.lines.every((x) => x.done)) this.finish(g);
  }
  soothe(g) { g.patience = Math.min(1, g.patience + (this.save.up.speaker ? 0.17 : 0.1)); }
  addSide(type, from) {
    if (this.phase !== 'play' || !this.night.sides.includes(type)) return;
    if (type === 'drink') return this.pour(from);
    const i = this.board.indexOf(null); if (i < 0) return this.no('The board is full');
    const it = { type, mesh: makeDish(type), side: true, meats: [], fill: [] }; it.mesh.position.copy(from); this.scene.add(it.mesh); this.toBoard(it, i); audio.play('side'); this.active = it; this.ui.event(type);
  }
  tapBoard(i) {
    // A dish: the first tap chooses it, the next one takes the last piece of meat out, and an empty dish goes back.
    // Loose meat goes into the chosen dish.
    const it = this.board[i]; if (!isReady(it)) return;
    if (R.MEATS[it.type]) {
      const p = this.dish; if (R.accepts(p, it.type)) { this.board[i] = null; return this.stuff(p, it); }
      return this.no(!p ? (this.night.sides.includes('plate') ? 'Take a pita or a plate first' : 'Take a pita first') : p.meats.length >= R.DISHES[p.type] ? `The chosen ${p.type} is full` : 'Steak needs a plate');
    }
    if (it !== this.dish) { this.active = it; audio.play('side'); return; }
    if (it.meats.length) return this.unstuff(it);
    if (it.fill.length) return this.ui.pop('Tap a filling again to take it out', it.mesh.position, 'good');
    this.board[i] = null; this.fly(it.mesh, V(...L.home), { kill: true, scale: 0.4 }); audio.play('side');
  }
  toss(i, fromBoard = false) {
    const list = fromBoard ? this.board : this.slots, it = list[i]; if (!it) return;
    list[i] = null; const p = this.dog.head.getWorldPosition(V(0, 0, 0)); p.y += 0.1;
    this.fly(it.mesh, p, { dur: 0.7, arc: 0.9, spin: 7, kill: true, scale: 0.6, done: () => { audio.play('bark'); this.fx.sparks(p, 8, [1.6, 0.5, 0.7], 0.6); } });
    this.dogState = { s: 'fed', t: 22 }; this.dog.beg = 0; this.dog.wag = 1.6; this.ui.pop('For the dog!', it.mesh.position, 'meh'); this.combo = 0;
  }
  douse(i) { this.flares[i] = 0; const p = slotPos(i); this.fx.splash(p); this.heats[zoneOf(i)] *= 0.72; audio.play('douse'); this.ui.event('douse'); }
  setKnob(k, v) { v = R.clamp(v, 1, 5); if (v === this.levels[k]) return; this.levels[k] = v; audio.play('knob'); this.ui.event('knob'); }
  no(msg) { audio.play('no'); if (msg) this.ui.toast(msg); }
  shoo() {
    const d = this.dogState; if (d.s !== 'beg' && d.s !== 'come') { this.fx.sparks(this.dog.head.getWorldPosition(V(0, 0, 0)), 10, [2, 0.5, 0.9], 0.5); audio.play('bark'); return; }
    this.dog.beg = 0; this.dogState = { s: 'go', to: V(3.2, 0, -2.3) }; this.steal = this.stealGap(); audio.play('bark'); this.ui.pop('Good dog', this.dog.g.position.clone().setY(1), 'good');
  }
  stealGap() { return rand(20, 34) * (this.save.up.bowl ? 2.4 : 1); }

  serve(g, only) {
    if (!g || g.state !== 'wait') return;
    const pairs = R.matchOrder(g.lines, this.board.map((b, i) => (isReady(b) && (only === undefined || only === i) ? b : null)), this.window);
    if (!pairs.length) { this.no(); this.ui.nudge(g); const h = R.hint(g.lines, only === undefined ? this.board : [this.board[only]]); if (h) this.ui.say(g, h); return; }
    let refused = false;
    pairs.forEach(({ line, index }, n) => {
      const it = this.board[index], l = g.lines[line]; this.board[index] = null;
      const qs = l.meats ? R.dishQuality(l, it, this.window) : [1], q = qs.reduce((a, b) => a + b, 0) / qs.length, worst = qs.indexOf(Math.min(...qs));
      const limit = GUESTS[g.kind].picky ? 0.65 : 0.35;
      const at = g.p.g.position.clone().add(V(0, 1.05, 0.25));
      if (qs[worst] < limit) {
        refused = true; g.patience -= 0.2; this.combo = 0;
        this.fly(it.mesh, at, { dur: 0.3 + n * 0.08, arc: 0.25, done: () => { this.ui.say(g, R.complaint(it.meats.find((m) => m.type === l.meats[worst].type && Math.abs(R.meatQuality(m, l.meats[worst], this.window) - qs[worst]) < 1e-6), l.meats[worst])); const p = this.dog.g.position.clone().setY(0.5); this.fly(it.mesh, p, { kill: true, dur: 0.6, arc: 0.7, spin: 6 }); } });
        return;
      }
      l.done = true; l.quality = q;
      if (l.meats) { this.meats += qs.length; this.perfects += qs.filter((x) => x >= 0.9).length; }
      this.soothe(g);
      this.fly(it.mesh, at, { dur: 0.3 + n * 0.08, arc: 0.25, kill: true, scale: 0.55 });
    });
    this.ui.refresh(g); this.ui.event('serve');
    if (refused) { audio.play('angry'); g.p.setMood('angry'); g.sulk = 1.4; }
    else audio.play('serve', Math.min(this.combo, 6));
    if (g.lines.every((l) => l.done)) this.finish(g);
  }

  finish(g) {
    const meats = g.lines.filter((l) => l.meats), avg = meats.reduce((s, l) => s + l.quality, 0) / meats.length;
    const stars = R.guestRating(avg, g.patience); this.ratings.push(stars);
    if (stars <= 2) { this.ui.say(g, 'I expected better'); return this.lose(g, true); }
    this.combo = stars === 5 ? this.combo + 1 : 0; this.bestCombo = Math.max(this.bestCombo, this.combo); this.happy++;
    const pay = Math.round(R.payment(g.lines, g.patience * GUESTS[g.kind].tip, this.combo)); this.money += pay;
    this.ui.pop(`+₪${pay}`, g.p.g.position.clone().setY(2), 'money'); this.ui.stars(g, stars);
    g.p.setMood('happy'); g.p.cheer(1.3); g.p.plate.visible = false; g.state = 'pay'; g.t = 1.3; this.fx.sparks(g.p.g.position.clone().setY(1.6), 18, [2.6, 1.9, 0.5], 1.1);
    if (stars === 5) audio.play('perfect', Math.min(this.combo, 6));
    this.ui.dropGuest(g, 1200); this.ui.hud(this);
  }
  lose(g, fed) {
    g.state = 'leave'; g.path = [V(g.spot.x, 0, -2.0), DOOR.clone(), INSIDE.clone()]; g.p.setMood('angry'); this.strikes++; this.combo = 0; this.lastStrike = this.t;
    audio.play('angry'); this.fx.steam(g.p.worldHead(V(0, 0, 0)));
    if (!fed) { this.ui.say(g, pick(['I am ordering pizza', 'I am going home', 'Forget it!', 'Still nothing?!'])); this.ratings.push(1); }
    this.ui.dropGuest(g, 1500); this.ui.strike(this);
  }

  // ---- guests ----
  makeOrder(kind) {
    // One dish for each guest: a pita with one kind of meat, or a plate with meat and salad. Maybe a soda.
    const n = this.night, G = GUESTS[kind], can = (x) => !G.only || G.only.includes(x), first = this.arrived < 1 && this.nightIndex === 0, own = n.meats.filter(can);
    const meats = own.length ? own : n.meats, bread = meats.filter((m) => R.MEATS[m].pita), tops = n.tops.filter(can), fill = [];
    const type = !n.sides.includes('plate') || (bread.length && Math.random() < G.pita) ? 'pita' : 'plate';
    const count = type === 'pita' || (this.arrived < 1 && !n.endless) ? 1 : Math.round(rand(...G.size));
    const one = (t) => ({ type: t, doneness: R.MEATS[t].beef ? G.doneness || (n.doneness ? pick(['rare', 'medium', 'medium', 'well']) : 'medium') : 'medium' });
    const pieces = Array.from({ length: count }, () => one(first ? n.meats[0] : pick(type === 'pita' ? bread : meats)));
    let k = first ? 1 : 1 + ((Math.random() * Math.min(n.fill, kind === 'kid' ? 1 : 3)) | 0);
    while (k-- > 0 && tops.length) fill.push(tops.splice(first ? 0 : (Math.random() * tops.length) | 0, 1)[0]);
    const lines = [{ type, meats: pieces, fill }];
    if (n.sides.includes('drink') && can('drink') && Math.random() < 0.45) lines.push({ type: 'drink' });
    return lines;
  }
  spawn() {
    const free = SPOTS.map((_, i) => i).filter((i) => !this.guests.some((g) => g.i === i)); if (!free.length) return false;
    const n = this.night, bag = Object.entries(n.types).flatMap(([k, w]) => Array(w).fill(k)), kind = this.arrived === 0 ? 'friend' : pick(bag), i = pick(free);
    const p = makePerson(kind); p.g.position.copy(INSIDE); this.scene.add(p.g);
    const busy = this.guests.map((g) => g.name), names = GUESTS[kind].names.filter((x) => !busy.includes(x));
    const g = { kind, i, spot: SPOTS[i], p, name: pick(names.length ? names : GUESTS[kind].names), lines: this.makeOrder(kind), patience: 1, state: 'enter', path: [DOOR.clone(), V(SPOTS[i].x, 0, -2.0), SPOTS[i].clone()], sulk: 0 };
    g.max = n.patience * GUESTS[kind].patience * (1 + 0.2 * (g.lines[0].meats.length - 1)) * (n.endless ? Math.max(0.34, 1 - this.time / 520) : 1);
    this.guests.push(g); this.arrived++; return true;
  }
  walk(g, dt, speed = 1.9) {
    const p = g.p; if (!g.path?.length) { p.speed = 0; return true; }
    const to = g.path[0], d = to.clone().sub(p.g.position).setY(0), L = d.length();
    if (L < speed * dt + 0.01) { p.g.position.copy(to); g.path.shift(); } else { p.g.position.addScaledVector(d, (speed * dt) / L); this.turn(p.g, Math.atan2(d.x, d.z), dt); }
    p.speed = speed; return false;
  }
  turn(o, a, dt) { let d = (a - o.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; o.rotation.y += d * Math.min(1, dt * 10); }

  stepGuests(dt) {
    const calm = (this.save.up.lights ? 0.88 : 1);
    for (const g of [...this.guests]) {
      if (g.state === 'enter') { if (this.walk(g, dt, 2.4)) { g.state = 'wait'; audio.play('bell'); this.ui.addGuest(g); this.ui.event('guest'); if (g.lines[0].type === 'plate') this.ui.event('plate-order'); else if (g.lines[1]) this.ui.event('drink'); } }
      else if (g.state === 'wait') {
        this.turn(g.p.g, L.tall ? Math.atan2(L.cx - g.spot.x, 5) : Math.atan2(-0.9 - g.spot.x * 0.6, 5), dt);
        g.patience -= (dt / g.max) * calm; g.sulk -= dt;
        if (g.sulk <= 0) g.p.setMood(g.patience > 0.62 ? 'happy' : g.patience > 0.38 ? 'ok' : g.patience > 0.17 ? 'bored' : 'angry');
        if (g.patience < 0.17 && Math.random() < dt * 1.4) this.fx.steam(g.p.worldHead(V(0, 0, 0)));
        if (g.patience <= 0) this.lose(g);
      } else if (g.state === 'pay') {
        this.turn(g.p.g, 0, dt); if ((g.t -= dt) <= 0) {
          this.guests.splice(this.guests.indexOf(g), 1); g.p.plate.visible = true;
          const used = this.party.map((q) => q.pi); let pi = PARTY.findIndex((_, i) => !used.includes(i));
          if (pi < 0) { const old = this.party.shift(); pi = old.pi; old.path = [DOOR.clone(), INSIDE.clone()]; old.gone = true; this.party.push(old); old.pi = -1; }
          g.pi = pi; g.path = [V(g.spot.x + 0.32, 0, -2.0), PARTY[pi].clone()]; this.party.push(g);
        }
      } else if (g.state === 'leave' && this.walk(g, dt, 2.3)) { this.guests.splice(this.guests.indexOf(g), 1); this.removeGuest(g); }
    }
    for (const g of [...this.party]) if (this.walk(g, dt, 1.7)) {
      if (g.gone) { this.party.splice(this.party.indexOf(g), 1); this.removeGuest(g); continue; }
      g.p.setPose('dance'); this.turn(g.p.g, g.pi % 3 === 0 ? 0.5 : g.pi % 3 === 1 ? -0.6 : 0.1, dt);
    }
  }

  // ---- grill ----
  stepGrill(dt) {
    for (let k = 0; k < 3; k++) this.heats[k] += (R.HEAT[this.levels[k]] - this.heats[k]) * Math.min(1, dt * 0.9);
    let sizzle = 0, fire = 0;
    this.slots.forEach((it, i) => {
      if (this.flares[i] > 0) { this.flares[i] = it ? this.flares[i] - dt : Math.min(this.flares[i], 0.6) - dt; fire++; }
      const u = this.fx.flames[i].material.uniforms.k, p = slotPos(i);
      u.value += ((this.flares[i] > 0 ? 1.15 : 0) - u.value) * Math.min(1, dt * 6); this.fx.flames[i].position.set(p.x, p.y - 0.02, p.z + 0.05);
      if (!it || it.busy) return;
      const h = this.heats[zoneOf(i)] * (this.flares[i] > 0 ? 2.1 : 1); R.cookStep(it, h, dt); sizzle += h;
      it.mesh.userData.sear.set(it.sear[0], it.sear[1]);
      const s = it.sear[it.down];
      if (!it.rung[it.down] && s >= 1 - this.window) { it.rung[it.down] = true; audio.play('ready'); this.ui.event(it.sear[1 - it.down] < R.TAKE_AT ? 'side1' : 'side2'); }
      if (Math.random() < dt * (0.8 + h * 0.9)) this.fx.puff(it.mesh.position, R.clamp((s - 1.15) * 2.2), 1);
      if (Math.random() < dt * h * R.MEATS[it.type].fat * 1.2) this.fx.sparks(p, 3, undefined, 0.55);
      if (this.night.flares && !this.flares[i] && Math.random() < dt * 0.017 * R.MEATS[it.type].fat * h ** 2.4) { this.flares[i] = 7; audio.play('flare'); this.fx.sparks(p, 24); this.ui.event('flare'); }
    });
    for (let i = 0; i < 12; i++) if (this.flares[i] < 0) this.flares[i] = 0;
    audio.setSizzle(sizzle, fire);
    const cool = dt / (this.save.up.rack ? 60 : 30);
    // Bread keeps the meat warm, so a filled pita cools at half speed. A plate helps a little.
    for (const b of this.board) for (const it of R.meatsOf(b)) { it.age = (it.age || 0) + dt; if (it.age > 5) it.cold = Math.min(1, it.cold + cool * (b.type === 'pita' ? 0.5 : b.type === 'plate' ? 0.75 : 1)); }
  }

  // ---- dog ----
  stepDog(dt) {
    const D = this.dog, s = this.dogState, pos = D.g.position; D.speed = 0;
    const go = (to, v) => { const d = to.clone().sub(pos).setY(0), L = d.length(); if (L < v * dt + 0.02) return true; pos.addScaledVector(d, (v * dt) / L); this.turn(D.g, Math.atan2(d.x, d.z), dt); D.speed = v; return false; };
    const canSteal = this.phase === 'play' && this.night.dog;
    if (canSteal && s.s !== 'fed' && s.s !== 'beg' && s.s !== 'come' && s.s !== 'run') { this.steal -= dt; if (this.steal <= 0 && this.board.some((b) => R.meatsOf(b).length)) { this.dogState = { s: 'come' }; return; } }
    if (s.s === 'idle') { D.wag += (0.6 - D.wag) * dt; this.turn(D.g, s.a ?? -1.1, dt); if ((s.t -= dt) <= 0) this.dogState = { s: 'go', to: pick([V(3.15, 0, -1.0), V(3.2, 0, -2.4), V(3.0, 0, -0.75), V(4.9, 0, -2.0), V(3.3, 0, -1.7)]) }; }
    else if (s.s === 'go') { if (go(s.to, 1.1)) this.dogState = { s: 'idle', t: rand(4, 9), a: rand(-1.6, -0.3) }; }
    else if (s.s === 'come') { if (go(V(L.beg[0], 0, L.beg[1]), 1.7)) { this.dogState = { s: 'beg', t: 4.2 }; D.beg = 1; audio.play('bark'); this.ui.event('dog'); } }
    else if (s.s === 'beg') {
      this.turn(D.g, -1.5, dt); D.wag = 1.8;
      if ((s.t -= dt) <= 0) {
        let bi = -1; this.board.forEach((b, i) => { if (R.meatsOf(b).length && isReady(b)) bi = i; }); D.beg = 0; this.steal = this.stealGap();
        if (bi < 0) { this.dogState = { s: 'go', to: V(3.2, 0, -2.3) }; return; }
        const it = this.board[bi]; this.board[bi] = null; this.tweens = this.tweens.filter((w) => w.o !== it.mesh); D.carry = it.mesh; it.mesh.scale.setScalar(0.7); this.ui.toast('The dog stole your ' + (R.MEATS[it.type] || R.SIDES[it.type]).name.toLowerCase() + '!'); audio.play('bark'); this.dogState = { s: 'run' };
      }
    } else if (s.s === 'run') { if (go(V(5.4, 0, -2.2), 2.8)) { this.scene.remove(D.carry); D.carry = null; this.dogState = { s: 'fed', t: 12 }; } }
    else if (s.s === 'fed') { D.wag = 1.6; if ((s.t -= dt) <= 0) { this.dogState = { s: 'idle', t: 2 }; this.steal = this.stealGap(); } }
    if (D.carry) { D.mouthPos(D.carry.position); }
  }

  update(dt) {
    this.t += dt; this.stepTweens(dt); this.stepDog(dt);
    for (const g of [...this.guests, ...this.party]) g.p.update(dt, this.t);
    this.dog.update(dt, this.t);
    if (this.phase === 'end') { this.party.forEach((g) => this.walk(g, dt, 1.7)); audio.setSizzle(0, 0); return; }
    if (this.phase !== 'play') return;
    this.time += dt; this.stepGrill(dt); this.stepGuests(dt);
    if (this.phase !== 'play') return;
    const n = this.night, left = n.time - this.time;
    if (left > 0) {
      this.nextGuest -= dt;
      if (this.nextGuest <= 0) { const k = R.clamp(this.time / (n.ramp || n.time)), gap = n.gap[0] + (n.gap[1] - n.gap[0]) * k; this.nextGuest = this.spawn() ? gap * rand(0.85, 1.15) : 1; }
      else if (!this.guests.length && this.nextGuest > 1.5) this.nextGuest = 1.5;
    } else if (!this.closing) { this.closing = true; this.ui.toast('Last orders! Finish the guests who are still here'); }
    if (this.strikes >= n.strikes) return this.end(false);
    if (this.closing && !this.guests.length) return this.end(true);
    this.ui.hud(this);
  }
  end(survived) {
    this.phase = 'end'; const n = this.night, stars = survived ? R.starsFor(this.money, n.goals) : 0;
    this.guests.forEach((g) => { this.ui.dropGuest(g); if (g.state !== 'leave') { this.party.push(Object.assign(g, { path: [], pi: 2 })); } else this.removeGuest(g); }); this.guests = [];
    this.flares.fill(0); this.fx.flames.forEach((f) => (f.material.uniforms.k.value = 0));
    audio.play(stars || (n.endless && this.money) ? 'win' : 'lose'); this.ui.result(this, stars, survived);
  }
}
