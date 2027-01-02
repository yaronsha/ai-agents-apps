// Meat models. One shader browns, marks and chars each side on its own.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE, mat, add, cyl, box, rbox, ball, tube, bake } from './kit.js';
import { rnd, rr, label, oak } from './textures.js';
import { MEATS, SIDES, TOPS } from './rules.js';

const program = {
  common: `${NOISE} uniform vec2 uS;uniform vec3 uCooked;uniform float uFat;uniform float uMark;uniform float uGrain;varying vec3 vP;varying vec3 vN2;`,
};

function meatMaterial(u, raw, cooked, { fat = 0, mark = 1, grain = 0, rough = 0.36 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: raw, roughness: rough, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uS: u, uCooked: { value: new THREE.Color(cooked) }, uFat: { value: fat }, uMark: { value: mark }, uGrain: { value: grain } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;varying vec3 vN2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vN2=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${program.common}\nfloat gChar=0.;`)
      .replace('#include <color_fragment>', `
        float up=smoothstep(-.3,.3,vN2.y);
        float n=fbm(vP*26.);float n2=fbm(vP*90.+7.);
        float s=max(0.,mix(uS.x,uS.y,up)+(n-.47)*.55*smoothstep(.05,.5,mix(uS.x,uS.y,up)));
        float edge=1.-smoothstep(.35,.8,abs(vN2.y));
        s*=1.-edge*.28;
        vec3 rawC=diffuseColor.rgb;
        float str=fbm(vec3(vP.x*14.,vP.y*8.,vP.z*70.));
        rawC=mix(rawC,rawC*1.5+vec3(.12,.08,.07),uGrain*smoothstep(.44,.62,str)*.55);
        rawC*=.82+.36*n2;
        vec3 grey=mix(rawC,vec3(.44,.30,.21),.8);
        vec3 brown=uCooked*(.42+.6*n2);
        vec3 deep=uCooked*vec3(.27,.21,.18);
        vec3 c=mix(rawC,grey,smoothstep(.08,.42,s));
        c=mix(c,brown,smoothstep(.38,.86,s));
        c=mix(c,deep,smoothstep(1.08,1.42,s));
        c=mix(c,vec3(.012,.010,.009),smoothstep(1.42,1.72,s));
        float bar=smoothstep(.30,.42,abs(fract(vP.x*15.+.25)-.5));
        float flat_=smoothstep(.62,.9,abs(vN2.y));
        float mk=bar*flat_*uMark*smoothstep(.35,.95,mix(uS.x,uS.y,up))*smoothstep(.25,.5,n+.12);
        c=mix(c,vec3(.035,.016,.008),mk*.86);
        gChar=smoothstep(1.3,1.7,s)+mk*.6;
        diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,clamp(gChar,0.,1.));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=1.-clamp(gChar,0.,1.);');
  };
  m.customProgramCacheKey = () => 'meat';
  return m;
}

// A slab whose outline is r(angle). `e` close to 0 gives sharp edges, 1 gives an ellipsoid.
function slab(outline, h, { e = 0.42, bump = 0.006, freq = 26, seg = 44 } = {}) {
  let g = new THREE.SphereGeometry(1, seg, 22);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const p = g.attributes.position, o = rnd() * 20;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = Math.hypot(x, z), a = Math.atan2(z, x);
    const R = s < 1e-4 ? 0 : outline(a) * Math.pow(Math.min(1, s), e);
    const X = Math.cos(a) * R, Z = Math.sin(a) * R;
    const n = Math.sin(X * freq + o) * Math.cos(Z * freq * 1.3 + o) + 0.5 * Math.sin((X + Z) * freq * 2.1 + o * 2);
    p.setXYZ(i, X, Math.sign(y) * h * Math.pow(Math.abs(y), e) + n * bump, Z);
  }
  g = mergeVertices(g, 1e-4); g.computeVertexNormals();
  return g;
}
const wave = (r, k = 0.12, o = rnd() * 6) => (a) => r * (1 + k * Math.sin(a * 2 + o) + k * 0.6 * Math.sin(a * 3 + o * 2));

const cache = {};
const geo = (k, f) => (cache[k] ||= f());
const variant = (k, f) => geo(k + ((rnd() * 3) | 0), f);

const FAT = ['#efd9c8', '#d99a4e'];

/** Build one piece. `userData.sear` is the uniform: x is the side facing down at first, y the other. */
export function makeMeat(type) {
  const g = new THREE.Group();
  const u = { value: new THREE.Vector2(0, 0) };
  g.userData.sear = u.value;
  const M = (raw, cooked, o) => meatMaterial(u, raw, cooked, o);
  if (type === 'kebab') {
    const m = M('#8f5a4c', '#6a3517', { mark: 0.8, rough: 0.55 });
    const gg = variant('kebab', () => slab(wave(0.082, 0.05), 0.036, { e: 0.62, bump: 0.0045, freq: 85 }));
    add(g, gg, m, -0.0, 0, -0.085); add(g, variant('kebab', () => gg), m, 0.0, 0, 0.085);
    g.userData.h = 0.036;
  } else if (type === 'chorizo') {
    const m = M('#a3543f', '#7c2a10', { mark: 0.9, rough: 0.32 });
    const gg = geo('chorizo', () => { let c = new THREE.CapsuleGeometry(0.034, 0.2, 12, 24, 18); c.rotateX(Math.PI / 2);
      const p = c.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.016 * Math.cos(p.getZ(i) * 11)); c.computeVertexNormals(); return c; });
    add(g, gg, m, -0.055, 0, 0); const b = add(g, gg, m, 0.05, 0, 0.012); b.scale.x = -1; b.scale.z = 0.94;
    g.userData.h = 0.034;
  } else if (type === 'pargit') {
    const m = M('#e2a08f', '#b3692a', { grain: 0.35, rough: 0.3 });
    add(g, variant('pargit', () => slab(wave(0.128, 0.15), 0.026, { e: 0.55, bump: 0.009, freq: 30 })), m).scale.set(0.95, 1, 1.2);
    g.userData.h = 0.028;
  } else if (type === 'picanha') {
    const crescent = (r) => (a) => r * (Math.sin(a) > 0 ? 1 : 0.62) * (1 + 0.05 * Math.sin(a * 3));
    add(g, geo('picanha', () => slab(crescent(0.125), 0.027, { e: 0.34, bump: 0.003 })), M('#8e2436', '#63311a', { grain: 0.5 })).scale.set(1, 1, 1.1);
    const fat = geo('picfat', () => { const c = new THREE.TorusGeometry(0.128, 0.026, 10, 30, Math.PI); c.rotateX(Math.PI / 2); return c; });
    add(g, fat, M(FAT[0], FAT[1], { fat: 1, mark: 0.4 })).scale.set(1, 1.05, 1.1);
    g.userData.h = 0.028;
  } else if (type === 'newyork') {
    const out = (a) => 0.128 * (1 + 0.14 * Math.cos(a * 2 + 1.5) + 0.07 * Math.sin(a * 3));
    add(g, geo('ny', () => slab(out, 0.034, { e: 0.32, bump: 0.003 })), M('#96283a', '#5f2f19', { grain: 0.85 })).scale.set(0.9, 1, 1.3);
    const rim = geo('nyfat', () => { const pts = []; for (let i = 0; i <= 18; i++) { const a = -0.9 + (i / 18) * 2.3; pts.push(new THREE.Vector3(Math.cos(a) * out(a) * 0.9, 0, Math.sin(a) * out(a) * 1.3)); }
      const c = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.028, 10); return c; });
    add(g, rim, M(FAT[0], FAT[1], { fat: 1, mark: 0.4 }));
    g.userData.h = 0.036;
  } else if (type === 'butcher') {
    const out = (a) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / 0.105, 5) + Math.pow(Math.abs(Math.sin(a)) / 0.175, 5), 0.2);
    add(g, geo('butcher', () => slab(out, 0.02, { e: 0.4, bump: 0.005, freq: 48 })), M('#7c2238', '#552a18', { grain: 1 }));
    g.userData.h = 0.022;
  }
  return g;
}

const crust = mat('#d9b27c', 0.85), crust2 = mat('#a8713a', 0.9);
export function makeSide(type) {
  const g = new THREE.Group();
  if (type === 'pita') {
    ball(g, 0.115, crust, 0, 0.0, 0, 1, 0.3, 1);
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.3, r = rr(0.01, 0.08); ball(g, 0.014, crust2, Math.cos(a) * r, 0.034 - r * r * 1.9, Math.sin(a) * r, 1, 0.25, 1); }
  } else {
    const gl = new THREE.MeshPhysicalMaterial({ color: '#bfe3e6', transparent: true, opacity: 0.5, roughness: 0.05, clearcoat: 1 });
    cyl(g, 0.045, 0.045, 0.17, gl, 0, 0.085, 0); cyl(g, 0.018, 0.045, 0.07, gl, 0, 0.205, 0);
    cyl(g, 0.02, 0.02, 0.025, mat('#d9382c', 0.4), 0, 0.25, 0); cyl(g, 0.0465, 0.0465, 0.06, mat('#e9f3f0', 0.6), 0, 0.09, 0);
    cyl(g, 0.047, 0.047, 0.02, mat('#2f8f9d', 0.6), 0, 0.09, 0);
  }
  return g;
}

// ---- pita fillings ----
const C = Object.fromEntries(Object.entries({ cream: ['#f3e6c4', 0.28], oil: ['#c79a2a', 0.15], herb: ['#3f7d2a', 0.7], cuke: ['#7fbb48', 0.45], cuke2: ['#d7ebae', 0.45], tom: ['#dd3323', 0.35], pick: ['#8d9a2c', 0.35], pick2: ['#c3c765', 0.35], onion: ['#c04a93', 0.4], onion2: ['#efc4de', 0.4], sumac: ['#7a1626', 0.9], rim: ['#2f6f9d', 0.3], mat: ['#c92f12', 0.25], mat2: ['#8f1a0c', 0.3], bowl: ['#f1ece2', 0.25] }).map(([k, [c, r]]) => [k, mat(c, r)]));
/** A heap of one filling, `r` wide, centred on the origin. */
function heap(g, type, r, n) {
  const spot = () => { const a = rnd() * 6.3, d = Math.sqrt(rnd()) * r; return [Math.cos(a) * d, (1 - (d / r) ** 2) * r * 0.42, Math.sin(a) * d]; };
  if (type === 'tahini') { ball(g, r, C.cream, 0, 0, 0, 1, 0.3, 1); return; }
  if (type === 'matbucha') ball(g, r * 0.96, C.mat2, 0, 0, 0, 1, 0.4, 1);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = spot(), t = i % 3;
    if (type === 'salad') box(g, 0.022, 0.018, 0.022, [C.cuke, C.tom, C.cuke2][t], x, y, z, rnd() * 3, rnd() * 3, rnd() * 3);
    else if (type === 'pickles') { const a = rr(-0.7, 0.7), b = rr(-0.7, 0.7); cyl(g, 0.026, 0.026, 0.009, C.pick, x, y, z, a, 0, b, 14); cyl(g, 0.02, 0.02, 0.0105, C.pick2, x, y, z, a, 0, b, 14); }
    else if (type === 'onion') { add(g, new THREE.TorusGeometry(rr(0.018, 0.032), 0.0052, 6, 14, rr(2.4, 4.6)), t ? C.onion : C.onion2, x, y + 0.004, z, rr(1, 2.1), rr(-0.5, 0.5), rnd() * 6); if (!t) ball(g, 0.004, C.sumac, x, y + 0.012, z); }
    else ball(g, rr(0.01, 0.018), t ? C.mat : C.mat2, x, y, z, 1.2, 0.8, 1);
  }
}
/** What one spoon of a filling looks like inside a pita, already at its own place around the meat. */
const PLACE = { salad: [-0.066, 0.05, -0.04], pickles: [0.066, 0.05, -0.04], onion: [-0.058, 0.03, 0.074], matbucha: [0.056, 0.03, 0.074] };
// On a plate the salads lie side by side behind the meat.
const BESIDE = { tahini: [-0.112, 0.012, -0.005], salad: [-0.068, 0.012, -0.074], pickles: [0.0, 0.012, -0.098], onion: [0.068, 0.012, -0.074], matbucha: [0.112, 0.012, -0.005] };
export const makeTop = (type, plate = false) => geo('top' + type + plate, () => {
  const g = new THREE.Group();
  if (plate) { const h = new THREE.Group(); heap(h, type, type === 'tahini' ? 0.036 : 0.044, type === 'pickles' ? 6 : 18); if (type === 'tahini') ball(h, 0.012, C.oil, 0, 0.008, 0, 1, 0.4, 1); h.position.set(...BESIDE[type]); g.add(h); }
  else if (type === 'tahini') {
    const pts = []; for (let i = 0; i <= 10; i++) pts.push([-0.1 + i * 0.02, 0.088 - ((i - 5) / 5) ** 2 * 0.022, 0.012 + (i % 2 ? 0.034 : -0.03)]);
    tube(g, pts, 0.0095, C.cream, 60); ball(g, 0.03, C.cream, 0, 0.034, 0.088, 1.5, 0.45, 0.8);
  } else { const h = new THREE.Group(); heap(h, type, 0.05, type === 'pickles' ? 7 : 20); h.position.set(...PLACE[type]); g.add(h); }
  return bake(g);
}).clone();

const crumb = mat('#f2dcb0', 0.9), INSIDE = { kebab: 0.64, chorizo: 0.74, pargit: 0.72 };
/** A pita or a plate. `put` lays meat in it, `top` adds a filling and `drop` takes it out. */
export function makeDish(kind) {
  const g = new THREE.Group(), tops = {}, meats = [], plate = kind === 'plate';
  g.add(geo(kind, () => {
    const p = new THREE.Group();
    if (plate) { cyl(p, 0.158, 0.105, 0.018, C.bowl, 0, -0.002, 0, 0, 0, 0, 44); add(p, new THREE.TorusGeometry(0.155, 0.006, 8, 48), C.bowl, 0, 0.007, 0, Math.PI / 2); add(p, new THREE.TorusGeometry(0.138, 0.0022, 6, 48), C.rim, 0, 0.0075, 0, Math.PI / 2); return bake(p); }
    ball(p, 0.14, crust, 0, 0.004, 0, 1, 0.17, 0.95); ball(p, 0.128, crumb, 0, 0.012, 0, 1, 0.15, 0.95);
    // The top half is folded back, so the filling faces the cook.
    const lid = new THREE.Group(); lid.position.set(0, 0.02, -0.1); lid.rotation.x = -1.2; p.add(lid);
    ball(lid, 0.138, crust, 0, 0.006, 0.09, 1, 0.13, 0.86); ball(lid, 0.126, crumb, 0, -0.003, 0.092, 1, 0.12, 0.86);
    return bake(p);
  }).clone());
  const lay = () => { const n = meats.length, s = [0.74, 0.6, 0.5][n - 1]; meats.forEach((x, i) => { x.position.set((i - (n - 1) / 2) * 0.09, 0.03, 0.045 + (n === 3 && i === 1 ? 0.03 : 0)); x.rotation.set(0, n === 1 ? 1.1 : 0.25, 0); x.scale.setScalar(s); }); };
  g.userData = {
    h: plate ? 0.012 : 0.024,
    put(m, type) {
      g.add(m); meats.push(m); if (!plate) { m.position.set(0, 0.046, 0.012); m.rotation.set(0, Math.PI / 2, 0); m.scale.setScalar(INSIDE[type]); return; }
      lay();
    },
    /** Hand the last piece over to `to`, where it is in the world now. */
    take(to) { const m = meats.pop(); to.attach(m); m.rotation.set(0, 0, 0); if (plate) lay(); },
    top(type) { if (!tops[type]) g.add((tops[type] = makeTop(type, plate))); },
    drop(type) { if (tops[type]) g.remove(tops[type]); delete tops[type]; },
  };
  return g;
}

/** `big` is for phones: one line, as large as the sign allows. */
export function makeTray(type, big) {
  const g = new THREE.Group(), pan = new THREE.Group(); g.add(pan);
  const black = mat('#101113', 0.35);
  rbox(pan, 0.43, 0.02, 0.36, 0.008, black, 0, 0.01, 0);
  for (const [w, d, x, z] of [[0.43, 0.015, 0, 0.175], [0.43, 0.015, 0, -0.175], [0.015, 0.36, 0.21, 0], [0.015, 0.36, -0.21, 0]]) box(pan, w, 0.05, d, black, x, 0.035, z);
  bake(pan);
  const n = type === 'kebab' || type === 'chorizo' ? 3 : 3;
  for (let k = 0; k < n; k++) {
    const m = makeMeat(type); m.position.set((k - 1) * 0.115, 0.05 + k * 0.012, -0.03); m.rotation.set(0.1, rr(-0.15, 0.15), 0.12); m.scale.setScalar(0.82); g.add(m);
  }
  const info = MEATS[type];
  sign(g, [info.he, info.name], big ? 0.43 : 0.35, 0, 0.13, 0.17, big);
  return g;
}
export function makeSideStand(type, big) {
  const g = new THREE.Group();
  if (type === 'pita') {
    const basket = new THREE.MeshStandardMaterial({ map: oak(2, 1, [30, 45, 42]), roughness: 0.9 });
    cyl(g, 0.19, 0.15, 0.09, basket, 0, 0.045, -0.02, 0, 0, 0, 24);
    for (let i = 0; i < 5; i++) { const p = makeSide('pita'); p.position.set(Math.cos(i * 2.2) * 0.06, 0.1 + i * 0.022, Math.sin(i * 2.2) * 0.05 - 0.02); p.rotation.set(rr(-0.2, 0.2), i, rr(-0.2, 0.2)); g.add(p); }
  } else if (type === 'plate') for (let i = 0; i < 6; i++) { const p = makeDish('plate'); p.position.y = 0.012 + i * 0.017; g.add(p); }
  else for (const [x, z] of [[-0.09, -0.08], [0.09, -0.08], [0, 0.03]]) { const b = makeSide('drink'); b.position.set(x, 0, z); b.scale.setScalar(1.08); g.add(b); }
  bake(g); sign(g, [SIDES[type].he, SIDES[type].name], big ? 0.4 : 0.3, 0, 0.12, 0.19, big);
  return g;
}
/** A bowl of one filling on the counter. */
export function makeTopStand(type, big) {
  const g = new THREE.Group(), b = new THREE.Group();
  cyl(b, 0.13, 0.085, 0.07, C.bowl, 0, 0.035, 0, 0, 0, 0, 28); add(b, new THREE.TorusGeometry(0.128, 0.008, 8, 32), C.bowl, 0, 0.07, 0, Math.PI / 2);
  const h = new THREE.Group(); heap(h, type, 0.115, { salad: 75, pickles: 26, onion: 60, matbucha: 46 }[type]); h.position.y = 0.066; b.add(h);
  if (type === 'tahini') { cyl(b, 0.045, 0.045, 0.006, C.oil, 0, 0.099, 0); for (let i = 0; i < 9; i++) box(b, 0.012, 0.004, 0.007, C.herb, Math.cos(i * 2.4) * 0.06, 0.097, Math.sin(i * 2.4) * 0.05, 0, i); }
  g.add(bake(b)); sign(g, [TOPS[type].he, TOPS[type].name], big ? 0.36 : 0.27, 0, 0.1, 0.115, big);
  return g;
}
function sign(g, lines, w, x, y, z, big) {
  const name = lines[1].replace(' cut', ''), t = big ? label([name], { w: 320, h: 96, sizes: [Math.min(74, 500 / name.length)], bg: '#1a1512' }) : label(lines, { w: 320, h: 128, sizes: [66, 40], bg: '#1a1512' });
  const m = add(g, new THREE.PlaneGeometry(w, w * (big ? 0.3 : 0.4)), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.35 }), x, y - 0.07, z + 0.035, -0.75);
  m.castShadow = false;
}
