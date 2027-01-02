// Keyboard, mouse and gamepad, read into one state object per frame.
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', ArrowLeft: 'camL', ArrowRight: 'camR', ShiftLeft: 'run', ShiftRight: 'run', Space: 'roll', KeyE: 'use', KeyF: 'heavy', KeyQ: 'special', KeyR: 'toll', KeyH: 'heal', Tab: 'lock', Digit1: 'h1', Digit2: 'h2', Digit3: 'h3', Escape: 'pause', KeyP: 'pause', KeyK: 'skills', KeyI: 'pack', KeyJ: 'pack', KeyC: 'sneak', Digit4: 'i1', Digit5: 'i2', Digit6: 'i3', Digit7: 'i4', Enter: 'use' };
export class Input {
  constructor(el) {
    this.el = el; this.held = {}; this.hit = {}; this.mx = 0; this.my = 0; this.wheel = 0; this.pad = {}; this.sens = 1; this.inv = false;
    addEventListener('keydown', (e) => { const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName)) return; if (this.active || k === 'pause') e.preventDefault(); if (!e.repeat) { this.held[k] = true; this.hit[k] = true; } }); addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held[k] = false; }); addEventListener('blur', () => { this.held = {}; this.onblur?.(); });
    el.addEventListener('mousedown', (e) => { if (!this.active) return; if (!this.locked) this.lock(); const k = e.button === 2 ? 'guard' : e.button === 1 ? 'lock' : 'atk'; this.held[k] = true; this.hit[k] = true; }); addEventListener('mouseup', (e) => { this.held[e.button === 2 ? 'guard' : 'atk'] = false; }); el.addEventListener('contextmenu', (e) => e.preventDefault()); el.addEventListener('wheel', (e) => { this.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
    // Where pointer lock is not allowed (some embeds) the camera still follows the mouse, and turns on its own at the window's edge.
    addEventListener('mousemove', (e) => { if (!this.active) return; this.mx += Math.max(-90, Math.min(90, e.movementX || 0)); this.my += Math.max(-90, Math.min(90, e.movementY || 0)); this.px = e.clientX / innerWidth; }); document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; const own = this.own; this.own = false; if (was && !this.locked && this.active && !own) this.onunlock?.(); });
  }
  get locked() { return this._l; } set locked(v) { this._l = v; }
  lock() { try { const p = this.el.requestPointerLock?.(); p?.catch?.(() => { this.noLock = true; }); } catch { this.noLock = true; } }
  unlock() { if (document.pointerLockElement) { this.own = true; document.exitPointerLock(); } }
  poll(dt) {
    const h = { ...this.held }, t = this.hit; this.hit = {}; let x = (h.right ? 1 : 0) - (h.left ? 1 : 0), y = (h.up ? 1 : 0) - (h.down ? 1 : 0), cx = this.mx * 0.0024 * this.sens, cy = this.my * 0.0024 * this.sens * (this.inv ? -1 : 1); this.mx = this.my = 0; cx += ((h.camR ? 1 : 0) - (h.camL ? 1 : 0)) * dt * 2.2; if (!this.locked && this.active && this.noLock && this.px != null) cx += (this.px > 0.93 ? 1 : this.px < 0.07 ? -1 : 0) * dt * 1.8;
    const g = [...(navigator.getGamepads?.() ?? [])].find(Boolean); if (g) { const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v); x += dz(g.axes[0]); y -= dz(g.axes[1]); cx += dz(g.axes[2] ?? 0) * dt * 3.2; cy += dz(g.axes[3] ?? 0) * dt * 2.2; const m = { 0: 'roll', 1: 'heal', 2: 'atk', 3: 'heavy', 4: 'special', 5: 'toll', 6: 'guard', 7: 'atk', 8: 'skills', 9: 'pause', 10: 'run', 11: 'lock', 12: 'h1', 14: 'h2', 15: 'h3', 13: 'use' }; for (const i in m) { const d = g.buttons[i]?.pressed; if (d) h[m[i]] = true; if (d && !this.pad[i]) { t[m[i]] = true; if (i === '0') t.use = t.use || false; } this.pad[i] = d; } }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const w = this.wheel; this.wheel = 0; return { x, y, cx, cy, h, t, w };
  }
}
