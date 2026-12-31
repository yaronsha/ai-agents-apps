// Guests: round, friendly characters with faces that show their patience, and the dog.
import * as THREE from 'three';
import { mat, add, ball, caps, cyl, box, rbox, tube, rod } from './kit.js';

const pick = (a) => a[(Math.random() * a.length) | 0];
const SKIN = ['#f0c6a2', '#e0a67c', '#c98a5e', '#a8693f', '#7c4a2d'];
const HAIR = ['#1b1412', '#3a241a', '#6b4326', '#b98a4a', '#5e2a1a'];
const SHIRT = ['#d94f3d', '#2f7f8c', '#e0a52e', '#4b6fb5', '#6d8f4e', '#c96a8a', '#f0ead8', '#8a5fa8', '#1d1e22'];
const PANTS = ['#33475f', '#5b7894', '#4a4036', '#23262b'];
const eyeW = mat('#fdfbf6', 0.25), eyeB = mat('#17110e', 0.15), mouthM = mat('#6e1f1c', 0.6), gold = mat('#d8c9a0', 0.3, 0.9), wire = mat('#26272a', 0.4, 0.6);

function curveMouth(k) {
  // k: 1 smile, 0 flat, -1 frown
  const pts = []; for (let i = 0; i <= 8; i++) { const x = (i / 8) * 2 - 1; pts.push(new THREE.Vector3(x * 0.06, k * 0.032 * (x * x - 0.5), -0.012 * x * x)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.0085, 6);
}
const MOUTHS = { happy: curveMouth(1), ok: curveMouth(0.45), bored: curveMouth(-0.15), angry: curveMouth(-1) };

export function makePerson(kind) {
  const g = new THREE.Group(), rig = new THREE.Group(); g.add(rig);
  const savta = kind === 'savta', kid = kind === 'kid', critic = kind === 'critic', big = kind === 'hungry';
  const woman = savta || (!critic && !big && Math.random() < 0.5);
  const skin = mat(pick(SKIN), 0.62), skinBase = skin.color.clone();
  const hair = mat(savta ? '#d6d3cd' : critic ? '#2a2422' : pick(HAIR), 0.8);
  const shirt = mat(big ? '#5d6a3c' : critic ? '#22242b' : savta ? '#8c5a86' : pick(SHIRT), 0.85), pants = mat(savta ? '#5a4a68' : pick(PANTS), 0.9), shoe = mat('#e7e3da', 0.7);
  const fat = big ? 1.22 : 1;
  // legs
  const legs = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.set(s * 0.1, 0.78, 0); rig.add(l); caps(l, 0.082, 0.56, pants, 0, -0.36, 0); rbox(l, 0.13, 0.09, 0.24, 0.04, shoe, 0, -0.735, 0.045); return l; });
  // torso
  const torso = new THREE.Group(); torso.position.y = 0.78; rig.add(torso);
  const pts = [[0, -0.06], [0.17, -0.05], [0.195, 0.04], [0.19, 0.2], [0.215, 0.4], [0.2, 0.5], [0.11, 0.57], [0.06, 0.6]].map(([x, y]) => new THREE.Vector2(x * fat, y));
  add(torso, new THREE.LatheGeometry(pts, 28), shirt).scale.z = 0.72;
  cyl(torso, 0.06, 0.07, 0.12, skin, 0, 0.61, 0);
  if (woman && !kid) add(torso, new THREE.ConeGeometry(0.28, 0.34, 24, 1, true), shirt, 0, -0.08, 0).scale.z = 0.8;
  if (critic) { box(torso, 0.13, 0.34, 0.02, mat('#f4f1ea', 0.8), 0, 0.36, 0.15); for (const s of [-1, 1]) add(torso, new THREE.ConeGeometry(0.03, 0.06, 4), mat('#b3202a', 0.5), s * 0.03, 0.53, 0.13, 0, 0, s * 1.57); }
  if (big) box(torso, 0.09, 0.03, 0.02, gold, 0.1, 0.43, 0.165);
  // arms
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group(); a.position.set(s * 0.225 * fat, 0.49, 0); torso.add(a);
    caps(a, 0.055, 0.17, shirt, 0, -0.1, 0);
    const f = new THREE.Group(); f.position.y = -0.22; a.add(f); caps(f, 0.042, 0.16, skin, 0, -0.1, 0); ball(f, 0.054, skin, 0, -0.23, 0);
    return { a, f, s };
  });
  // head
  const head = new THREE.Group(); head.position.y = 0.8; torso.add(head);
  ball(head, 0.19, skin, 0, 0, 0, 0.94, 1.05, 0.95); ball(head, 0.032, skin, 0, -0.02, 0.185, 1, 0.9, 1);
  for (const s of [-1, 1]) ball(head, 0.04, skin, s * 0.18, -0.01, 0, 0.5, 1, 0.8);
  const eyes = [-1, 1].map((s) => { const e = new THREE.Group(); e.position.set(s * 0.068, 0.035, 0.155); head.add(e); ball(e, 0.033, eyeW, 0, 0, 0, 1, 1.12, 0.6); ball(e, 0.0235, eyeB, 0, -0.001, 0.0095, 1, 1.12, 0.6); ball(e, 0.006, eyeW, 0.007, 0.01, 0.022); return e; });
  const brows = [-1, 1].map((s) => rbox(head, 0.075, 0.016, 0.02, 0.006, hair, s * 0.07, 0.1, 0.178));
  const mouth = add(head, MOUTHS.ok, mouthM, 0, -0.092, 0.172);
  const open = ball(head, 0.036, mouthM, 0, -0.095, 0.165, 1.2, 0.9, 0.5); open.visible = false;
  // hair and extras
  const half = (r, th, m, y = 0.012, z = -0.012) => { const h = add(head, new THREE.SphereGeometry(r, 28, 16, 0, 6.3, 0, th), m, 0, y, z, -0.28); h.scale.set(0.97, 1.05, 1); return h; };
  if (savta) { half(0.2, 1.5, hair); ball(head, 0.085, hair, 0, 0.19, -0.1); }
  else if (big) { half(0.197, 1.25, hair); const b = ball(head, 0.17, mat('#4d5a30', 0.9), 0.03, 0.12, -0.02, 1.08, 0.42, 1.08); b.rotation.z = -0.2; }
  else if (woman) { half(0.203, 1.5, hair); if (Math.random() < 0.5) { caps(head, 0.13, 0.2, hair, 0, -0.1, -0.09).scale.z = 0.6; } else { caps(head, 0.055, 0.2, hair, 0, -0.02, -0.24, 0.5); } }
  else { half(0.2, kid ? 1.45 : 1.3, hair); if (kid) { cyl(head, 0.19, 0.2, 0.09, mat(pick(SHIRT), 0.8), 0, 0.12, 0); rbox(head, 0.2, 0.015, 0.14, 0.006, mat('#d94f3d', 0.8), 0, 0.09, 0.22); } }
  const beard = !woman && !kid && (critic || Math.random() < 0.55);
  if (beard && !critic) { const b = add(head, new THREE.SphereGeometry(0.197, 28, 14, 0.25, Math.PI - 0.5, 1.95, 0.75), hair, 0, 0.008, 0.001); b.scale.set(0.95, 1.05, 0.97); }
  if (critic) for (const s of [-1, 1]) caps(head, 0.013, 0.05, hair, s * 0.035, -0.055, 0.185, 0, 0, s * 1.2);
  if (savta || critic || Math.random() < 0.3) { for (const s of [-1, 1]) add(head, new THREE.TorusGeometry(0.052, 0.006, 6, 22), savta ? gold : wire, s * 0.068, 0.033, 0.19); rod(head, [-0.018, 0.04, 0.195], [0.018, 0.04, 0.195], 0.005, savta ? gold : wire); }
  if (savta) for (let i = 0; i < 11; i++) { const a = -1.3 + i * 0.26; ball(torso, 0.016, eyeW, Math.sin(a) * 0.13, 0.53 - Math.cos(a) * 0.05, 0.03 + Math.cos(a) * 0.11); }
  const plate = new THREE.Group(); plate.visible = false; cyl(plate, 0.13, 0.09, 0.02, mat('#f5f2ec', 0.3), 0, 0, 0, 0, 0, 0, 28); plate.position.set(0, 0.24, 0.32); torso.add(plate);

  let mood = 'ok', blink = 2 + Math.random() * 3, phase = Math.random() * 9, pose = 'idle', cheer = 0, red = 0;
  const flush = new THREE.Color('#d8321f');
  const lerpR = (o, k, v, d) => { o.rotation[k] += (v - o.rotation[k]) * d; };
  const api = {
    g, head, plate, height: 1.78, speed: 0,
    setMood(m) { if (m === mood) return; mood = m; mouth.geometry = MOUTHS[m]; },
    setPose(p) { pose = p; }, cheer(s = 1.6) { cheer = s; },
    worldHead(v) { return head.getWorldPosition(v); },
    update(dt, t) {
      phase += dt * (api.speed > 0.05 ? 9 : 2);
      const d = Math.min(1, dt * 9), walk = api.speed > 0.05, s = Math.sin(phase);
      legs[0].rotation.x = walk ? s * 0.6 : legs[0].rotation.x * (1 - d); legs[1].rotation.x = walk ? -s * 0.6 : legs[1].rotation.x * (1 - d);
      if (mood === 'angry' && !walk) legs[1].rotation.x = -0.25 * Math.max(0, Math.sin(t * 11));
      cheer = Math.max(0, cheer - dt);
      const danceHop = pose === 'dance' ? Math.abs(Math.sin(t * 5.6 + phase * 0.02)) * 0.05 : 0;
      rig.position.y = walk ? Math.abs(s) * 0.03 : cheer ? Math.abs(Math.sin(t * 10)) * 0.09 : danceHop;
      torso.rotation.z = pose === 'dance' ? Math.sin(t * 2.8 + g.id) * 0.09 : walk ? s * 0.03 : 0;
      torso.scale.y = 1 + Math.sin(t * 2 + g.id) * 0.006;
      lerpR(head, 'z', mood === 'bored' ? 0.16 : pose === 'dance' ? Math.sin(t * 5.6 + g.id) * 0.12 : 0, d);
      lerpR(head, 'x', mood === 'bored' ? 0.12 : 0, d);
      for (const { a, f, s: k } of arms) {
        let ax = Math.sin(t * 1.6 + g.id) * 0.04, az = k * 0.12, fx = -0.25, fz = 0;
        if (walk) ax = k * s * 0.6;
        if (mood === 'bored' && !walk) { ax = -0.45; az = k * 0.28; fx = -1.1; fz = -k * 1.15; }
        if (mood === 'angry') { az = k * 0.75; fx = 0; fz = -k * 1.7; ax = 0; }
        if (plate.visible) { ax = -0.55; az = k * 0.06; fx = -0.95; fz = -k * 0.35; }
        if (cheer) { ax = 0; az = k * (2.55 + Math.sin(t * 14) * 0.2); fx = 0; fz = 0; }
        lerpR(a, 'x', ax, d); lerpR(a, 'z', az, d); lerpR(f, 'x', fx, d); lerpR(f, 'z', fz, d);
      }
      blink -= dt; if (blink < -0.12) blink = 2 + Math.random() * 3.5;
      eyes.forEach((e) => (e.scale.y = blink < 0 ? 0.1 : mood === 'bored' ? 0.62 : 1));
      const tilt = { happy: 0.12, ok: 0, bored: 0.05, angry: -0.5 }[mood], lift = { happy: 0.018, ok: 0, bored: -0.004, angry: -0.018 }[mood];
      brows.forEach((b, i) => { lerpR(b, 'z', (i ? -1 : 1) * tilt, d); b.position.y += (0.1 + lift - b.position.y) * d; });
      open.visible = cheer > 0; mouth.visible = !open.visible;
      red += ((mood === 'angry' ? 0.42 : 0) - red) * Math.min(1, dt * 2); skin.color.copy(skinBase).lerp(flush, red);
    },
  };
  const sc = { hungry: 1.08, savta: 0.88, kid: 0.74 }[kind] || 0.98;
  g.scale.setScalar(sc); api.height *= sc;
  if (kid) head.scale.setScalar(1.22);
  return api;
}

export function makeDog() {
  const g = new THREE.Group();
  const brown = mat('#a5622f', 0.9), dk = mat('#6f3d1d', 0.9), wht = mat('#f3ece2', 0.9), blk = mat('#15161a', 0.6), pink = mat('#d99a92', 0.6), ice = mat('#a9c4d6', 0.2);
  const body = new THREE.Group(); body.position.y = 0.5; g.add(body);
  caps(body, 0.125, 0.36, brown, 0, 0, -0.04, Math.PI / 2); caps(body, 0.118, 0.2, wht, 0, -0.03, 0.1, Math.PI / 2);
  add(body, new THREE.TorusGeometry(0.133, 0.018, 8, 26), blk, 0, 0, 0.12); rbox(body, 0.12, 0.05, 0.15, 0.02, blk, 0, 0.13, 0.08);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => { const l = new THREE.Group(); l.position.set(x * 0.075, -0.04, z * 0.19 + 0.0); body.add(l); if (z < 0) caps(l, 0.055, 0.1, brown, 0, -0.06, 0); caps(l, 0.032, 0.34, wht, 0, -0.23, 0); ball(l, 0.042, wht, 0, -0.425, 0.018, 1, 0.65, 1.3); return l; });
  const tail = new THREE.Group(); tail.position.set(0, 0.07, -0.33); body.add(tail); tube(tail, [[0, 0, 0], [0, 0.12, -0.09], [0, 0.25, -0.07], [0, 0.31, 0.0]], 0.022, brown); ball(tail, 0.03, wht, 0, 0.32, 0.01);
  const neck = new THREE.Group(); neck.position.set(0, 0.06, 0.25); body.add(neck); caps(neck, 0.075, 0.16, wht, 0, 0.09, 0.03, 0.4);
  add(neck, new THREE.TorusGeometry(0.083, 0.012, 8, 22), blk, 0, 0.08, 0.03, 1.9);
  const head = new THREE.Group(); head.position.set(0, 0.24, 0.09); neck.add(head);
  ball(head, 0.105, brown, 0, 0, 0, 0.95, 0.92, 1.05); ball(head, 0.058, wht, 0, -0.03, 0.1, 0.95, 0.8, 1.55); ball(head, 0.05, wht, 0, 0.05, 0.062, 0.5, 1.05, 0.95); ball(head, 0.026, blk, 0, -0.008, 0.185, 1.1, 0.8, 0.8);
  const jaw = ball(head, 0.034, pink, 0, -0.068, 0.125, 0.9, 0.35, 1.5);
  for (const s of [-1, 1]) { ball(head, 0.022, ice, s * 0.052, 0.028, 0.085, 1, 1, 0.7); ball(head, 0.012, blk, s * 0.054, 0.028, 0.099, 1, 1, 0.6); const e = ball(head, 0.055, dk, s * 0.105, 0.03, -0.01, 0.36, 1.25, 0.8); e.rotation.set(0.2, 0, s * 0.55); }
  g.scale.setScalar(1.16);
  let up = 0, ph = 0;
  const api = { g, head, speed: 0, wag: 1, beg: 0, carry: null, mouthPos: (v) => jaw.getWorldPosition(v),
    update(dt, t) {
      ph += dt * 13; const w = api.speed > 0.05, s = Math.sin(ph);
      up += ((api.beg ? 1 : 0) - up) * Math.min(1, dt * 6);
      body.rotation.x = -up * 0.95; body.position.y = 0.5 + up * 0.14 + (w ? Math.abs(s) * 0.025 : 0); neck.rotation.x = up * 0.75 + (w ? 0.15 : Math.sin(t * 1.3) * 0.08); head.rotation.z = w ? 0 : Math.sin(t * 0.7) * 0.22;
      legs.forEach((l, i) => { l.rotation.x = w ? (i === 0 || i === 3 ? s : -s) * 0.65 : i < 2 ? -up * 0.5 : up * 0.95; });
      tail.rotation.z = Math.sin(t * 15) * 0.5 * api.wag;
      jaw.position.y = -0.068 - Math.max(0, Math.sin(t * 9)) * 0.008;
    } };
  return api;
}
