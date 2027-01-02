// HUD, order slips, menus and the first-night coach.
import * as THREE from 'three';
import { MEATS, SIDES, TOPS, meatsOf, DONENESS, BURNT, TAKE_AT, HEAT, matchOrder, sideQuality, meatQuality, grade, clamp } from './rules.js';
import { NIGHTS, ENDLESS, UPGRADES } from './levels.js';
import { audio } from './audio.js';
import { slotPos } from './grill.js';
import { L } from './layout.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const COL = { perfect: '#7ed957', good: '#ffd23e', meh: '#ff9f45', bad: '#ff4b33' };
const heart = '<svg viewBox="0 0 24 22"><path d="M12 21C5 15 1 11.500 1 6.800 1 3.500 3.500 1 6.700 1 8.900 1 10.900 2.200 12 4 13.100 2.200 15.100 1 17.300 1 20.500 1 23 3.500 23 6.800 23 11.500 19 15 12 21z"/></svg>';
const star = '<svg viewBox="0 0 24 24"><path d="M12 1.500l3.200 6.900 7.500.9-5.500 5.200 1.400 7.400L12 18.200l-6.600 3.700 1.400-7.400L1.300 9.300l7.500-.9z"/></svg>';

// Each step waits for `on` and is skipped once the player has already done `until`.
const COACH = [
  { on: 'guest', text: 'A guest! The slip shows a pita with kebab and tahini. Tap the pita basket to open a pita.', until: 'pita' },
  { on: 'pita', text: 'Tap the tahini bowl. It goes into the pita with the yellow ring.', until: 'top' },
  { on: 'top', text: 'Now the meat. Tap the kebab tray to put it on the grill.', until: 'place' },
  { on: 'place', text: 'The ring fills as the side sears. Tap the meat to flip it when the ring reaches the green zone.', until: 'flip' },
  { on: 'flip', text: 'Now the second side. In the green zone, tap again and the meat goes straight into the pita.', until: 'stuffed' },
  { on: 'stuffed', text: 'The pita is ready. Tap the guest to serve it.', until: 'serve' },
  { on: 'serve', text: 'Nice! Every pita must match its slip exactly. The red-striped knobs set the heat.', time: 9 },
];
const ONCE = {
  flare: 'Flare-up! Fat caught fire. Tap the flames to splash water on them.',
  'plate-order': 'This guest wants a plate. Tap the plates, then add the meat and salads. They go to the dish with the yellow ring.',
  drink: 'A soda on the slip? Tap the sodas and it flies straight to the guest.',
  dog: 'The dog wants your meat. Tap the dog before it steals from the board!',
};

export class UI {
  constructor({ project, icons, save, store }) {
    Object.assign(this, { project, icons, save, store });
    this.cv = $('rings'); this.cx = this.cv.getContext('2d'); this.seen = new Set(); this.coach = -1; this.floaters = [];
  }
  resize(w, h, dpr) { this.w = w; this.h = h; this.cv.width = w * dpr; this.cv.height = h * dpr; this.dpr = dpr; }

  // ---- HUD ----
  nightStart(game) {
    this.game = game; const n = game.night;
    document.body.dataset.phase = 'play'; $('slips').innerHTML = ''; this.floaters.forEach((f) => f.e.remove()); this.floaters = [];
    $('hearts').innerHTML = Array(n.strikes).fill(`<i>${heart}</i>`).join('');
    $('goal').innerHTML = n.goals.map((g) => `<i style="left:${(g / n.goals[2]) * 100}%">${star}</i>`).join(''); $('goal').hidden = !n.goals.length;
    $('clock').title = n.endless ? 'Time survived' : 'Time left'; this.last = {}; this.hud(game);
    this.coach = game.nightIndex === 0 && !this.save.taughtPita ? 0 : -1; this.did = new Set(); this.tip(null);
  }
  hud(game) {
    const n = game.night, L = this.last, t = n.endless ? game.time : Math.max(0, n.time - game.time), s = Math.ceil(t);
    if (L.s !== s) { L.s = s; $('clock').textContent = `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; $('clock').classList.toggle('low', !n.endless && s <= 15); }
    if (L.m !== game.money) { L.m = game.money; $('money').textContent = `₪${game.money}`; bump($('money')); if (n.goals.length) { $('fill').style.width = `${Math.min(100, (game.money / n.goals[2]) * 100)}%`; [...$('goal').children].forEach((e, i) => e.classList.toggle('on', game.money >= n.goals[i])); } }
    if (L.c !== game.combo) { L.c = game.combo; $('combo').textContent = game.combo > 1 ? `${game.combo} perfect in a row, +${Math.min(5, game.combo) * 10}%` : ''; bump($('combo')); }
  }
  strike(game) { [...$('hearts').children].forEach((e, i) => e.classList.toggle('off', i >= game.night.strikes - game.strikes)); document.body.classList.remove('hit'); void document.body.offsetWidth; document.body.classList.add('hit'); }

  // ---- order slips ----
  addGuest(g) {
    const e = (g.el = el('button', 'slip')); e.type = 'button'; e.setAttribute('aria-label', `Serve ${g.name}`);
    e.innerHTML = `<b>${g.name}</b><div class="lines"></div><div class="mood"><i></i></div><span class="say"></span>`;
    e.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); this.game.serve(g); }); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.game.serve(g); });
    $('slips').append(e); g.bar = e.querySelector('.mood i'); this.refresh(g);
  }
  refresh(g) {
    if (!g.el) return;
    g.el.querySelector('.lines').innerHTML = g.lines.map((l) => {
      if (!l.meats) return `<span class="line${l.done ? ' done' : ''}"><img alt="${SIDES[l.type].name}" src="${this.icons(l)}"></span>`;
      const meats = l.meats.map((m) => `<small>${MEATS[m.type].name}${m.doneness !== 'medium' ? ` <em class="${m.doneness}">${DONENESS[m.doneness].label}</em>` : ''}</small>`).join('');
      return `<span class="line dish${l.done ? ' done' : ''}"><img alt="${SIDES[l.type].name}" src="${this.icons(l)}">${meats}<span class="fill">${l.fill.map((t) => `<i class="${t}"></i><span>${TOPS[t].name}<br></span>`).join('')}</span></span>`;
    }).join('');
  }
  dropGuest(g, delay = 0) { const e = g.el; if (!e || g.dropped) return; g.dropped = true; e.disabled = true; setTimeout(() => { e.classList.add('out'); setTimeout(() => { e.remove(); g.el = null; }, 250); }, delay); if (!delay) { e.remove(); g.el = null; } }
  say(g, text) { if (!g.el) return; const s = g.el.querySelector('.say'); s.textContent = text; g.el.classList.add('talk'); clearTimeout(g.talk); g.talk = setTimeout(() => g.el?.classList.remove('talk'), 1900); }
  stars(g, n) { if (g.el) { g.el.querySelector('.lines').innerHTML = `<span class="rate">${Array(n).fill(star).join('')}</span>`; g.el.classList.add('paid'); } }
  nudge(g) { if (g.el) { g.el.classList.remove('nudge'); void g.el.offsetWidth; g.el.classList.add('nudge'); } }

  // ---- messages ----
  pop(text, pos, kind) { const e = el('div', `pop ${kind}`); e.textContent = text; $('pops').append(e); this.floaters.push({ e, p: pos.clone(), t: 0 }); }
  toast(text) { const t = $('toast'); t.textContent = text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); }
  tip(text, time) { const c = $('coach'); clearTimeout(this.tipT); c.classList.toggle('on', !!text); c.classList.toggle('dog', text === ONCE.dog); if (text) c.textContent = text; if (time) this.tipT = setTimeout(() => this.tip(null), time * 1000); }
  event(name) {
    if (this.coach >= 0) {
      this.did.add(name); const i = COACH.findIndex((c) => !this.did.has(c.until)), c = COACH[i];
      if (this.did.has(c.on) && this.coach !== i + 1) { this.coach = i + 1; this.tip(c.text, c.time); if (c.time) { this.save.taughtPita = true; this.store(); this.coach = -1; } }
    }
    if (ONCE[name] && !this.seen.has(name)) { this.seen.add(name); this.tip(ONCE[name], 6); }
  }

  // ---- drawn every frame over the 3D view ----
  frame(game, dt, hover) {
    const c = this.cx, k = this.dpr; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, this.w, this.h);
    for (const f of this.floaters) { f.t += dt; const p = this.project(f.p); f.e.style.transform = `translate(${p.x}px,${p.y - 34 - f.t * 46}px) translate(-50%,-50%) scale(${Math.min(1, 0.5 + f.t * 5)})`; f.e.style.opacity = Math.min(1, (1.25 - f.t) * 3); if (f.t > 1.25) f.e.remove(); }
    this.floaters = this.floaters.filter((f) => f.t <= 1.25);
    if (game.phase !== 'play') return;
    // Upright, the order slips fill the top, so messages go across the guests' shirts.
    if (L.tall) document.body.style.setProperty('--msg', `${this.project(new THREE.Vector3(L.cx, 0.86, -0.6)).y.toFixed()}px`);
    const s0 = this.project(slotPos(6)).x, s1 = this.project(slotPos(7)).x, R = clamp((s1 - s0) * 0.43, 11, 46), win = game.window, TAU = Math.PI * 2, A = (v) => -Math.PI / 2 + (Math.min(v, BURNT) / BURNT) * TAU;
    game.slots.forEach((it, i) => {
      if (!it || it.busy) return;
      const p = this.project(it.mesh.position), s = it.sear[it.down], o = it.sear[1 - it.down], x = p.x; let y = p.y;
      const lit = hover?.kind === 'slot' && hover.i === i, inZone = Math.abs(s - 1) <= win, over = s > 1 + win;
      // The gauge lies flat on the grates, around the meat, so the sear stays visible.
      c.save(); c.translate(x, y); c.scale(1, 0.62); c.translate(-x, -y); c.lineWidth = R * 0.24; c.lineCap = 'butt';
      c.beginPath(); c.arc(x, y, R, 0, TAU); c.strokeStyle = 'rgba(12,9,8,.5)'; c.stroke();
      c.beginPath(); c.arc(x, y, R, A(1 - win), A(1 + win)); c.strokeStyle = 'rgba(126,217,87,.55)'; c.stroke();
      if (MEATS[it.type].beef && (game.night.doneness || game.night.types.savta)) for (const d of ['rare', 'well']) { if (d === 'rare' && !game.night.doneness) continue; const a = A(DONENESS[d].target); c.beginPath(); c.arc(x, y, R, a - 0.09, a + 0.09); c.strokeStyle = d === 'rare' ? '#ff6f7d' : '#d08a4a'; c.stroke(); }
      c.beginPath(); c.arc(x, y, R, -Math.PI / 2, A(s)); c.strokeStyle = inZone ? COL.perfect : over ? (s > 1.4 ? COL.bad : COL.meh) : '#fff3dc'; c.lineWidth = R * 0.16; c.stroke();
      if (inZone || lit) { c.beginPath(); c.arc(x, y, R * (1.28 + (inZone ? 0.1 * Math.sin(game.t * 10) : 0)), 0, TAU); c.lineWidth = 2; c.strokeStyle = inZone ? 'rgba(126,217,87,.9)' : 'rgba(255,255,255,.7)'; c.stroke(); }
      c.restore();
      // centre: what a tap will do
      c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = R * 0.1; c.lineCap = c.lineJoin = 'round';
      if (o < TAKE_AT) { if (s > 1 - win) { y -= R * 0.72; disc(c, x, y, R * 0.42); const a0 = 0.7, a1 = 5.2, r = R * 0.22; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); const ex = x + Math.cos(a1) * r, ey = y + Math.sin(a1) * r; c.beginPath(); c.moveTo(ex - r * 0.65, ey - r * 0.05); c.lineTo(ex + r * 0.1, ey + r * 0.05); c.lineTo(ex, ey - r * 0.75); c.stroke(); } }
      else { const q = grade(sideQuality(o, 1, win)).id; c.beginPath(); c.arc(x + R * 0.8, y - R * 0.55, R * 0.2, 0, TAU); c.fillStyle = COL[q]; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#120d0a'; c.stroke(); if (s > 1 - win) { y -= R * 0.72; disc(c, x, y, R * 0.42); c.strokeStyle = '#fff'; c.lineWidth = R * 0.11; const r = R * 0.22; c.beginPath(); c.moveTo(x, y + r); c.lineTo(x, y - r); c.moveTo(x - r * 0.7, y - r * 0.25); c.lineTo(x, y - r); c.lineTo(x + r * 0.7, y - r * 0.25); c.stroke(); } }
    });
    game.board.forEach((it) => {
      if (!it || it.busy) return; const p = this.project(it.mesh.position);
      if (it.meats && it === game.dish) { c.beginPath(); c.ellipse(p.x, p.y, R * 1.3, R * 0.85, 0, 0, TAU); c.lineWidth = 6; c.strokeStyle = 'rgba(20,10,5,.55)'; c.stroke(); c.lineWidth = 3.5; c.strokeStyle = '#ffc94d'; c.stroke(); }
      // One pill under each item: a dot for every piece, and the doneness when it is a single steak.
      const all = meatsOf(it).filter((m) => !m.busy); if (!all.length) return;
      const avg = (m) => (m.sear[0] + m.sear[1]) / 2, done = (m) => (!MEATS[m.type].beef ? 'medium' : avg(m) < 0.88 ? 'rare' : avg(m) > 1.14 ? 'well' : 'medium');
      const txt = all.length < 2 && MEATS[all[0].type].beef && (game.night.doneness || game.night.types.savta) ? { rare: 'Rare', medium: 'Med', well: 'Well' }[done(all[0])] : '';
      c.font = `500 ${Math.max(10, R * 0.5)}px Rubik,sans-serif`; const y = p.y + R * 1.05, w = txt ? c.measureText(txt).width + R * 1.05 : R * (0.3 + 0.56 * all.length), left = p.x - w / 2;
      c.fillStyle = 'rgba(12,9,8,.8)'; c.beginPath(); c.roundRect(left, y - R * 0.38, w, R * 0.76, R * 0.38); c.fill();
      all.forEach((m, n) => { c.fillStyle = COL[grade(meatQuality(m, { doneness: done(m) }, win)).id]; c.beginPath(); c.arc(left + R * (0.43 + n * 0.56), y, R * 0.21, 0, TAU); c.fill(); });
      if (txt) { c.fillStyle = '#fff3dc'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, left + R * 0.76, y + 1); }
      if (all.some((m) => m.cold > 0.15)) { c.fillStyle = '#9fd6ff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('cooling', p.x, y + R * 0.8); }
    });
    // slips follow the heads, and never cover each other
    const ws = game.guests.filter((g) => g.el), v = new THREE.Vector3(); ws.sort((a, b) => a.spot.x - b.spot.x);
    for (const g of ws) {
      if (g.dims?.[2] !== this.w) g.dims = [g.el.offsetWidth, g.el.offsetHeight, this.w];
      g.p.worldHead(v); v.y += 0.3; const p = this.project(v); g.sx = p.x - g.dims[0] / 2; g.sy = p.y - g.dims[1];
    }
    // On narrow screens the slips do not fit side by side, so every second one moves up a row.
    const from = ws.length ? Math.min(ws[0].sx, this.w * 0.42) : 0, two = !L.tall && ws.reduce((n, g) => n + g.dims[0] + 6, 0) > this.w - from;
    for (const row of two ? [ws.filter((_, i) => i % 2 === 0), ws.filter((_, i) => i % 2)] : [ws]) {
      let right = 0; for (const g of row) { g.sx = Math.max(g.sx, right + 6); right = g.sx + g.dims[0]; }
      let left = this.w; for (const g of [...row].reverse()) { g.sx = Math.min(g.sx, left - 6 - g.dims[0]); left = g.sx; }
    }
    const tall = Math.max(0, ...ws.map((g) => g.dims[1])) + 8, base = Math.max(this.top + tall, Math.min(...ws.map((g) => g.sy)));
    ws.forEach((g, i) => {
      const y = two ? base - (i % 2 ? tall : 0) : Math.max(this.top, g.sy);
      g.el.style.transform = `translate(${g.sx.toFixed(1)}px,${y.toFixed(1)}px)`;
      const pt = clamp(g.patience); g.bar.style.width = `${pt * 100}%`; g.bar.style.background = pt > 0.5 ? '#4f9d3a' : pt > 0.25 ? '#e79a1c' : '#d8321f'; g.el.classList.toggle('late', pt < 0.25);
      g.el.classList.toggle('ready', g.state === 'wait' && matchOrder(g.lines, game.board, win).length > 0);
    });
  }

  /** The arrow-key highlight: a frame around the thing that Enter will tap. */
  cursor(b, t) {
    const c = this.cx, g = 3 + Math.sin(t * 6) * 1.5; c.beginPath(); c.roundRect(b.l - g, b.t - g, b.w + 2 * g, b.h + 2 * g, 10);
    c.lineWidth = 7; c.strokeStyle = 'rgba(10,8,8,.6)'; c.stroke(); c.lineWidth = 3.5; c.strokeStyle = '#fff'; c.stroke();
  }

  // ---- menus ----
  show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; }
  menu(on) {
    document.body.dataset.phase = 'menu'; const S = this.save; this.on = on; this.tip(null);
    const nights = [...NIGHTS, ENDLESS];
    $('nights').innerHTML = nights.map((n, i) => {
      const locked = i > S.unlocked, st = S.stars[i] || 0;
      return `<button type="button" class="night" data-i="${i}" ${locked ? 'disabled' : ''}><b>${n.title}</b><span>${locked ? 'Locked' : n.endless ? (S.best ? `Best ₪${S.best}` : 'No limit') : [1, 2, 3].map((k) => `<i class="${st >= k ? 'on' : ''}">${star}</i>`).join('')}</span></button>`;
    }).join('');
    $('shop').innerHTML = UPGRADES.map((u) => `<button type="button" class="up${S.up[u.id] ? ' own' : ''}" data-id="${u.id}" ${S.up[u.id] || S.cash < u.cost ? 'disabled' : ''}><b>${u.name}</b><span>${u.text}</span><em>${S.up[u.id] ? 'Owned' : `₪${u.cost}`}</em></button>`).join('');
    $('cash').textContent = `₪${S.cash}`; const next = Math.min(S.unlocked, NIGHTS.length); $('play').textContent = S.taughtPita ? `Play ${nights[next].title}` : 'Light the grill'; $('play').dataset.i = next; $('intro').textContent = nights[next].text;
    this.show('menu');
  }
  result(game, stars, survived) {
    this.tip(null); const n = game.night, i = game.nightIndex, S = this.save; S.cash += game.money;
    if (n.endless) S.best = Math.max(S.best || 0, game.money); else { S.stars[i] = Math.max(S.stars[i] || 0, stars); if (stars) S.unlocked = Math.max(S.unlocked, i + 1); }
    this.store();
    const avg = game.ratings.length ? game.ratings.reduce((a, b) => a + b, 0) / game.ratings.length : 0, won = n.endless || stars > 0;
    $('r-title').textContent = n.endless ? 'The balcony is empty' : !survived ? 'Three guests walked out' : stars === 3 ? 'Legendary mangal' : stars ? 'The guests are happy' : 'Not enough for the butcher';
    $('r-stars').innerHTML = n.endless ? '' : [1, 2, 3].map((k) => `<i class="${stars >= k ? 'on' : ''}" style="animation-delay:${0.25 + k * 0.2}s">${star}</i>`).join('');
    $('r-stats').innerHTML = [['Earned', `₪${game.money}`], ['Pieces served', game.meats], ['Perfect pieces', game.perfects], ['Happy guests', game.happy], ['Average rating', avg.toFixed(1)], ['Best streak', game.bestCombo]].map(([a, b]) => `<div><dd>${b}</dd><dt>${a}</dt></div>`).join('');
    const g = n.goals?.find((x) => game.money < x); $('r-note').textContent = !survived && !n.endless ? 'Serve the most impatient guest first. Bringing the soda early also calms them down.' : g ? `₪${g - game.money} more for the next star.` : n.endless ? `Best so far: ₪${S.best}` : 'You reached every goal of this night.';
    $('next').hidden = !(won && !n.endless); $('next').dataset.i = Math.min(i + 1, NIGHTS.length); $('again').dataset.i = i;
    setTimeout(() => { document.body.dataset.phase = 'end'; this.show('result'); ($('next').hidden ? $('again') : $('next')).focus(); }, 1100);
  }
}
function bump(e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = 'rgba(30,96,24,.92)'; c.fill(); }
