// What the company carries, the errands it has taken on, and how well it is hidden. Mixed into Game.
import { Kit } from '../gfx/build.js';
import { dist2 } from '../util.js';
import { ITEMS, SIDE } from './side.js';

const LOOK = {
  chalk: (k) => { k.lathe('wood', '#74522f', [[0, 0], [0.32, 0], [0.42, 0.5], [0.32, 1], [0, 0.98]], 0, 0, 0, 14); k.torus('iron', '#3a3532', 0.385, 0.022, 0, 0.8, 0, Math.PI / 2); k.box('glowT', '#fff', 0.2, 0.02, 0.01, 0, 0.5, 0.43); },
  flask: (k) => { k.lathe('clay', '#8a5a3c', [[0, 0], [0.18, 0], [0.24, 0.2], [0.08, 0.42], [0.1, 0.5], [0, 0.5]], 0, 0, 0, 14); },
  rope: (k) => { for (let i = 0; i < 3; i++) k.torus('thatch', '#a58a5c', 0.14, 0.045, (i - 1) * 0.12, 0.2, 0, i * 0.7, i, 0); },
  bell: (k) => k.bell(0.42, 0, 0.05, 0),
  letter: (k) => { k.box('cloth', '#efe5cc', 0.34, 0.02, 0.24, 0, 0.12, 0); k.box('cloth', '#9c3a2c', 0.06, 0.03, 0.06, 0, 0.13, 0); },
  stamp: (k) => { k.block('darkbrick', '#6b564b', 1, 1.1, 0.5, 0, -0.1, 0); k.torus('glowA', '#fff', 0.2, 0.02, 0, 0.6, 0.27); },
  hide: (k) => { k.cyl('bark', '#6b4630', 0.16, 0.16, 0.8, -0.4, 0.16, 0, 12, 0, 0, -1.57); },
  stone: (k) => { k.block('stone', '#7c8296', 0.8, 1.2, 0.35, 0, -0.2, 0, 0, 0.08); k.box('glowT', '#fff', 0.3, 0.02, 0.01, 0, 0.6, 0.19); },
  lamp: (k) => { k.box('iron', '#26221e', 0.3, 0.05, 0.3, 0, 0, 0); k.box('glowA', '#fff', 0.2, 0.34, 0.2, 0, 0.05, 0); k.box('iron', '#26221e', 0.3, 0.05, 0.3, 0, 0.39, 0); },
};

export const Pack = {
  bagInit() { const s = this.save; s.bag ??= { bread: 2, smoke: 1 }; s.coin ??= 0; s.worn ??= {}; s.side ??= {}; s.whet ??= 0; s.got ??= {}; this.sneak = false; this.oilT = 0; this.sideObjs = []; },
  have(i) { return this.save?.bag?.[i] ?? 0; },
  give(i, n = 1) { const b = this.save.bag; b[i] = (b[i] ?? 0) + n; if (b[i] <= 0) delete b[i]; },
  wears(h, c) { return this.save?.worn?.[h.id] === c; },
  power(h) { return (1 + this.lvl * 0.05) * (1 + (this.save.whet ?? 0) * 0.08) * (this.wears(h, 'brick') ? 1.15 : 1); },
  coins(n, pos) { this.save.coin += n; if (pos) this.ui.pop(this, pos, `${n} pence`, 'good'); },
  useItem(i) {
    const me = this.me; if (!this.have(i) || me.hp <= 0) return false; const say = (t) => this.ui.hint(t, 3);
    if (i === 'bread') { if (this.heroes.every((h) => h.hp >= h.max)) { say('Nobody needs it yet'); return false; } for (const h of this.heroes) if (h.hp > 0) h.hp = Math.min(h.max, h.hp + h.max * 0.34); this.sfx('heal'); }
    else if (i === 'oil') { this.oilT = 40; this.sfx('fire'); say('Your blows burn'); }
    else if (i === 'candle') { if (!this.canToll) { say('You have nothing to ring yet'); return false; } this.res = Math.min(100, this.res + 50); this.sfx('bell', 0.5); }
    else if (i === 'smoke') { this.sfx('boom', 0.4); this.fx.burst(me.pos.clone().setY(me.pos.y + 0.8), { n: 70, smoke: 1, color: '#9aa39c', size: 1.5, speed: 7, g: 0, life: 2.6, spread: 2 }); this.lose(18); this.sneak = true; }
    else return false;
    this.give(i, -1); return true;
  },
  lose(r) { for (const f of this.foes) if (f.hp > 0 && !f.C.boss && f.state === 'chase' && f.pos.distanceTo(this.me.pos) < r) { f.release(); f.clip = null; f.state = 'idle'; f.aware = -1.5; f.look = f.yaw + Math.PI; f.lookT = 3; } },
  wear(h, c) { const w = this.save.worn, was = w[h.id]; for (const k in w) if (w[k] === c) { delete w[k]; const o = this.heroes.find((q) => q.id === k); if (o && c === 'otter') o.setMax(-30); } if (was === 'otter' && c !== 'otter') h.setMax(-30); if (was === c) delete w[h.id]; else { w[h.id] = c; if (c === 'otter') h.setMax(30); } this.persist(); },

  // ---- hiding
  /** How far a creature at angle f (0 = straight ahead) can make out the leader right now. */
  seen(f, angle) { const me = this.me, sp = me.v.length(), low = this.sneak; let r = low ? (angle < 1.05 ? 9 : 2.2) : sp > 6 ? 17 : angle < 1.3 ? 14 : 8.5; if (low && this.L.grass && this.ground.at(this.ground.P, me.pos.x, me.pos.z) < 0.3) r *= 0.62; if (this.wears(me, 'glass')) r *= 0.67; return r * (f.drowsy ? 0.75 : 1); },
  toggleSneak() { this.sneak = !this.sneak; if (this.sneak) { this.sfx('swing', 0.2); if (!this.save.got.sneakTip) { this.save.got.sneakTip = 1; this.ui.hint('You are keeping low. Strike the Hushed from behind before they see you', 6); } } },

  // ---- errands
  get errands() { return this.L ? SIDE[this.L.id]?.errands ?? [] : []; },
  sideState(e) { return this.save.side[e.id]; },
  sideReady(e) { const mainDone = !e.after || this.qs[e.after] || this.L.quests.findIndex((q) => q.id === e.after) < this.qi; return this.sideState(e) == null && mainDone && (!e.needs || this.save.side[e.needs] === 'done'); },
  sideFor(npc) { const E = this.errands.filter((e) => e.npc === npc); return E.find((e) => this.sideState(e) === 'back') ?? E.find((e) => this.sideReady(e)); },
  sideLoad() { for (const e of this.errands) if (typeof this.sideState(e) === 'number') this.sideStep(e); },
  sideStep(e) {
    const st = e.steps[this.sideState(e)]; if (!st) return; if (st.type !== 'kill') st.at.forEach(([x, z], i) => { const y = this.gh(x, z), g = this.obj((k) => { LOOK[st.look](k); k.torus('glowT', '#fff', 0.55, 0.012, 0, 0.06, 0, 1.57); }, x, y, z, i * 1.9 + 0.4); this.sideObjs.push({ e, x, z, y, g, label: st.label }); });
    if (st.guards) { const key = 'side.' + e.id; this.L.groups[key] ??= { at: st.at[0], r: 7, list: st.guards, side: 1 }; this.spawned[key] = false; this.spawnGroup(key); for (const f of this.foes) if (f.group === key) { const a = Math.atan2(f.pos.x - st.at[0][0], f.pos.z - st.at[0][1]); f.drowsy = st.type === 'steal'; f.yaw = f.look = st.type === 'steal' ? a : f.yaw; } }
  },
  async sideTalk(e, n) {
    if (this.sideState(e) === 'back') { await this.talk(e.done, n.d.id); this.save.side[e.id] = 'done'; const r = e.reward; this.coins(r.coin); if (r.item) this.give(r.item); this.gainXp(r.xp); this.sfx('level'); this.ui.hint(`${e.title} is done. You are given ${r.coin} pence${r.item ? ` and a ${ITEMS[r.item].name.toLowerCase()}` : ''}`, 7); this.persist(); return; }
    await this.talk(e.ask, n.d.id); const yes = this.autoYes ? 0 : await this.modal(() => this.ui.choose([['I’ll do it', 'Adds this errand to your pack'], ['Not now', 'You can come back later']], e.title)); if (yes !== 0) return; this.save.side[e.id] = 0; this.sideStep(e); this.sfx('quest', 0.6); this.ui.hint(`New errand: ${e.title}. Press I to read it again`, 6); this.persist();
  },
  /** Runs a menu that answers a question, then hands control back. */
  async modal(f) { this.busy = true; this.input.unlock(); const r = await f(); this.busy = false; this.input.held = {}; this.input.hit = {}; this.input.lock(); return r; },
  sideTake(o) {
    o.gone = true; o.g.visible = false; this.sfx('pick'); this.fx.burst(o.g.position.clone().setY(o.y + 0.5), { n: 22, color: '#8ff0d8', speed: 3, g: 0 }); const left = this.sideObjs.filter((q) => q.e === o.e && !q.gone).length, st = o.e.steps[this.sideState(o.e)];
    if (left) return this.ui.hint(`${o.e.title}: ${left} left`, 3); if (st.type === 'steal' && !this.foes.some((f) => f.group === 'side.' + o.e.id && f.state === 'chase') && this.foes.some((f) => f.group === 'side.' + o.e.id && f.hp > 0)) { this.gainXp(40); this.coins(15); this.ui.hint('Unseen! You find 15 pence beside it', 4); } this.sideNext(o.e);
  },
  sideNext(e) { const n = this.sideState(e) + 1; if (n < e.steps.length) { this.save.side[e.id] = n; this.sideStep(e); } else { this.save.side[e.id] = 'back'; const who = this.npcs.find((k) => k.d.id === e.npc); setTimeout(() => this.sideState(e) === 'back' && this.ui.hint(`Return to ${who?.d.name ?? 'them'}`, 5), 1200); } this.persist(); },
  sideKill(f) { if (!f.group?.startsWith('side.')) return; const e = this.errands.find((q) => 'side.' + q.id === f.group), i = e && this.sideState(e); if (typeof i === 'number' && e.steps[i].type === 'kill' && this.groupDead(f.group)) this.sideNext(e); },
  sideMarks(o) {
    for (const e of this.errands) { const s = this.sideState(e); if (s === 'done' || s == null) continue; if (s === 'back') { const n = this.npcs.find((k) => k.d.id === e.npc); if (n) o['s' + e.id] = [n.pos.x, n.pos.z, 'side']; } else { const st = e.steps[s]; if (st.type === 'kill') o['s' + e.id] = [...st.at[0], 'side']; } }
    this.sideObjs.forEach((q, i) => { if (!q.gone) o['so' + i] = [q.x, q.z, 'side']; }); for (const n of this.npcs) if (dist2(n.pos.x, n.pos.z, this.me.pos.x, this.me.pos.z) < 45 && (n.d.shop || this.errands.some((e) => e.npc === n.d.id && this.sideReady(e)))) o['n' + n.d.id] = [n.pos.x, n.pos.z, 'folk'];
  },
  // ---- trade
  buy(i) { const s = this.save; if (i === 'whet') { const c = 60 + s.whet * 60; if (s.whet > 2 || s.coin < c) return; s.coin -= c; s.whet++; } else { const c = ITEMS[i].cost; if (s.coin < c) return; s.coin -= c; this.give(i); } this.sfx('pick'); this.persist(); },
  gainXp(n) { this.xp += n; while (this.xp >= 70 + this.lvl * 55) { this.xp -= 70 + this.lvl * 55; this.lvl++; this.points++; for (const h of this.heroes) { h.max += 6; h.hp = Math.min(h.max, h.hp + h.max * 0.35); } this.sfx('level'); this.ui.hint(`Level ${this.lvl}. Press K to choose a skill`, 5); } },
};
