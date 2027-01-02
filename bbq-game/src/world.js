// The balcony at night: stone wall, glass railing, skyline, and the living room behind the doors.
import * as THREE from 'three';
import * as T from './textures.js';
import { mat, box, rbox, cyl, ball, rod, tube, add, bake, NOISE } from './kit.js';
import { rnd, rr } from './textures.js';

const frame = mat('#5d6a74', 0.45, 0.35);
const alu = mat('#c9c6c2', 0.35, 0.6);
const dark = mat('#33383d', 0.5, 0.4);
const white = mat('#ece8e2', 0.85);

function leafShape() {
  // One split philodendron leaf.
  const s = new THREE.Shape(); s.moveTo(0, 0);
  const n = 6, R = [], L = [];
  for (let i = 0; i < n; i++) {
    const t = i / n, w = Math.sin(Math.PI * (0.18 + t * 0.8)) * 0.42;
    R.push([w, t + 0.02], [w * 0.95, t + 0.1], [w * 0.38, t + 0.11]);
  }
  R.forEach(([x, y]) => s.lineTo(x, y)); s.lineTo(0, 1.08);
  R.reverse().forEach(([x, y]) => s.lineTo(-x, y)); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -0.35 * p.getY(i) ** 2 - 0.25 * Math.abs(p.getX(i)));
  g.computeVertexNormals();
  return g;
}

export function philodendron(parent, x, y, z, n = 16, size = 0.4) {
  const green = mat('#3f7a34', 0.5, 0, { side: THREE.DoubleSide });
  const stem = mat('#6f9a4a', 0.7);
  const g = leafShape();
  for (let i = 0; i < n; i++) {
    const a = i * 2.399, r = rr(0.14, 0.5) * size * 1.6, h = rr(0.35, 1) * size * 1.5;
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, py = y + h;
    tube(parent, [[x, y, z], [x + Math.cos(a) * r * 0.4, y + h * 0.7, z + Math.sin(a) * r * 0.4], [px, py, pz]], 0.007, stem, 8);
    const m = add(parent, g, green, px, py, pz);
    m.rotation.set(rr(1.0, 1.5), 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = -a + Math.PI / 2;
    m.scale.setScalar(size * rr(0.55, 0.85));
  }
}
function snakePlant(p, x, z) {
  cyl(p, 0.16, 0.14, 0.3, mat('#8d9092', 0.8), x, 0.15, z);
  const g = new THREE.ConeGeometry(0.035, 1, 5); const m = mat('#6f8a3c', 0.6);
  for (let i = 0; i < 9; i++) { const c = add(p, g, m, x + rr(-0.1, 0.1), 0.3 + rr(0.25, 0.4), z + rr(-0.1, 0.1), rr(-0.15, 0.15), 0, rr(-0.15, 0.15)); c.scale.y = rr(0.5, 0.85); }
}

function patioChair(p, x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; p.add(g);
  const fabric = chairFabric;
  box(g, 0.5, 0.02, 0.5, fabric, 0, 0.42, 0);
  box(g, 0.5, 0.72, 0.02, fabric, 0, 0.8, -0.34, -0.25);
  for (const s of [-1, 1]) {
    tube(g, [[s * 0.27, 0, 0.3], [s * 0.27, 0.42, 0.26], [s * 0.27, 0.62, 0.2], [s * 0.27, 0.64, -0.1], [s * 0.27, 0.6, -0.28]], 0.016, dark);
    rod(g, [s * 0.26, 0, -0.42], [s * 0.26, 0.45, -0.22], 0.014, dark);
    rod(g, [s * 0.26, 0.42, -0.24], [s * 0.26, 1.17, -0.43], 0.014, dark);
  }
}
const chairFabric = new THREE.MeshStandardMaterial({ map: T.mesh(), roughness: 0.9, side: THREE.DoubleSide });

function livingRoom() {
  const g = new THREE.Group();
  const floor = new THREE.MeshStandardMaterial({ map: T.floorTiles(8, 8), roughness: 0.35 });
  const wood = new THREE.MeshStandardMaterial({ map: T.oak(), roughness: 0.5 });
  const blue = mat('#8fa9bb', 0.95), grey = mat('#7b7f85', 0.95);
  box(g, 8, 0.1, 8.5, floor, 8.1, -0.05, -1.5);
  box(g, 8, 0.1, 8.5, white, 8.1, 3.1, -1.5);
  box(g, 8, 3.1, 0.12, white, 8.1, 1.5, -5.3);
  box(g, 0.12, 3.1, 8.5, white, 11.6, 1.5, -1.5);
  // window with the shutter box
  box(g, 1.15, 0.36, 0.2, frame, 9.3, 2.42, -5.2);
  box(g, 1.1, 1.9, 0.08, frame, 9.3, 1.3, -5.22);
  const night = mat('#10161f', 0.1, 0.4);
  box(g, 0.44, 1.05, 0.04, night, 9.05, 1.65, -5.17); box(g, 0.44, 1.05, 0.04, night, 9.55, 1.65, -5.17); box(g, 0.95, 0.62, 0.04, night, 9.3, 0.72, -5.17);
  // TV on the low white cabinet
  box(g, 1.75, 1.0, 0.05, mat('#08090b', 0.12, 0.3), 6.55, 1.22, -5.0);
  rbox(g, 1.95, 0.42, 0.42, 0.02, mat('#d9d6cf', 0.7), 6.55, 0.38, -4.98);
  for (const x of [5.9, 7.2]) { box(g, 0.2, 0.015, 0.02, alu, x, 0.45, -4.75); box(g, 0.2, 0.015, 0.02, alu, x, 0.3, -4.75); }
  cyl(g, 0.17, 0.13, 0.26, mat('#2f7a3b', 0.6), 5.25, 0.13, -4.8);
  philodendron(g, 5.25, 0.25, -4.8, 7, 0.2);
  snakePlant(g, 8.1, -4.85);
  // blue tufted armchair
  const arm = new THREE.Group(); arm.position.set(7.5, 0, -3.6); arm.rotation.y = 2.5; g.add(arm);
  rbox(arm, 0.72, 0.2, 0.7, 0.08, blue, 0, 0.42, 0.05);
  rbox(arm, 0.78, 0.85, 0.2, 0.1, blue, 0, 0.8, -0.32, -0.2);
  for (const s of [-1, 1]) { rbox(arm, 0.16, 0.42, 0.68, 0.08, blue, s * 0.42, 0.5, 0.02); cyl(arm, 0.025, 0.015, 0.3, wood, s * 0.3, 0.15, 0.3); cyl(arm, 0.025, 0.015, 0.3, wood, s * 0.3, 0.15, -0.25); }
  // wooden armchair with the cube cushion
  const w = new THREE.Group(); w.position.set(6.2, 0, -2.7); w.rotation.y = -0.7; g.add(w);
  rbox(w, 0.66, 0.16, 0.66, 0.05, blue, 0, 0.42, 0);
  rbox(w, 0.52, 0.5, 0.16, 0.07, new THREE.MeshStandardMaterial({ map: T.cubes(), roughness: 0.9 }), 0, 0.76, -0.2, -0.2);
  for (const s of [-1, 1]) {
    rod(w, [s * 0.38, 0, 0.34], [s * 0.38, 0.62, 0.34], 0.026, wood); rod(w, [s * 0.36, 0, -0.42], [s * 0.36, 0.95, -0.36], 0.026, wood);
    box(w, 0.07, 0.035, 0.78, wood, s * 0.38, 0.63, 0);
    rod(w, [s * 0.38, 0.3, 0.1], [s * 0.38, 0.62, 0.22], 0.016, wood); rod(w, [s * 0.38, 0.3, -0.1], [s * 0.38, 0.62, -0.02], 0.016, wood);
  }
  tube(w, [[-0.36, 0.95, -0.36], [0, 0.97, -0.46], [0.36, 0.95, -0.36]], 0.03, wood);
  // dining table and chairs
  rbox(g, 0.95, 0.045, 1.5, 0.015, wood, 9.3, 0.76, -3.3);
  for (const [x, z] of [[8.9, -3.95], [9.7, -3.95], [8.9, -2.65], [9.7, -2.65]]) cyl(g, 0.032, 0.022, 0.75, wood, x, 0.375, z);
  for (const [x, z, r] of [[8.55, -3.7, 1.57], [8.55, -2.9, 1.57], [10.05, -3.3, -1.57]]) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = r; g.add(c);
    rbox(c, 0.42, 0.05, 0.42, 0.02, grey, 0, 0.46, 0); box(c, 0.42, 0.34, 0.025, wood, 0, 0.82, -0.22, -0.12);
    for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) cyl(c, 0.018, 0.014, 0.45, wood, a * 0.18, 0.225, b * 0.18);
  }
  // sofa, checked cushions, bean bag and round tables
  rbox(g, 0.95, 0.44, 2.3, 0.14, grey, 7.9, 0.32, -0.6); rbox(g, 0.32, 0.9, 2.4, 0.14, grey, 8.35, 0.5, -0.6); rbox(g, 1, 0.65, 0.3, 0.13, grey, 7.95, 0.34, -1.8);
  const ch = new THREE.MeshStandardMaterial({ map: T.checks(), roughness: 0.95 });
  rbox(g, 0.15, 0.45, 0.45, 0.07, ch, 8.1, 0.75, -1.2, 0, 0, 0.35);
  cyl(g, 0.42, 0.42, 0.03, wood, 6.7, 0.42, -0.9, 0, 0, 0, 32); cyl(g, 0.3, 0.3, 0.03, wood, 6.35, 0.36, -0.4, 0, 0, 0, 32);
  for (let i = 0; i < 3; i++) { const a = i * 2.1; rod(g, [6.7 + Math.cos(a) * 0.3, 0, -0.9 + Math.sin(a) * 0.3], [6.7 + Math.cos(a) * 0.2, 0.42, -0.9 + Math.sin(a) * 0.2], 0.012, dark); }
  // kitchen on the far wall
  const cab = mat('#e4e6e8', 0.5), top = mat('#b3a48f', 0.4);
  box(g, 0.6, 0.86, 3.4, cab, 11.2, 0.45, -3.4); box(g, 0.64, 0.04, 3.4, top, 11.18, 0.9, -3.4);
  box(g, 0.02, 0.62, 3.4, new THREE.MeshStandardMaterial({ map: T.wallTiles(24, 4), roughness: 0.25 }), 11.52, 1.24, -3.4);
  box(g, 0.36, 0.5, 1.2, cab, 11.35, 1.85, -4.3); box(g, 0.36, 0.5, 1.2, cab, 11.35, 1.85, -2.7);
  // bare bulbs, as in the real flat
  const bulb = mat('#fff', 1, 0, { emissive: '#ffd9a0', emissiveIntensity: 5 });
  for (const [x, z] of [[9.2, -3.3], [6.6, -3.2], [7, -0.8]]) {
    cyl(g, 0.07, 0.03, 0.07, white, x, 3.0, z); rod(g, [x, 2.97, z], [x, 2.78, z], 0.006, dark); ball(g, 0.05, bulb, x, 2.7, z).castShadow = false;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return bake(g);
}

function skyline() {
  const g = new THREE.Group();
  const m = (kind, lit, k) => { const t = T.windows(kind, lit); return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) }); };
  const office = [m('office', 0.42, 1.0), m('office', 0.26, 0.85), m('home', 0.3, 0.8)], cyan = m('cyan', 0.55, 1.25), home = m('home', 0.24, 0.9);
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.2, 0.15) });
  const roof = new THREE.MeshBasicMaterial({ color: '#070a10' });
  const base = -34;
  const uv = (geo, u, v) => { const a = geo.attributes.uv; const ou = rnd(), ov = rnd(); for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u + ou, a.getY(i) * v + ov); return geo; };
  const tower = (x, z, w, d, top, mt, shape = 'box') => {
    top = top > 0 ? top * 0.62 : top; const h = top - base; let geo;
    if (shape === 'round') geo = new THREE.CylinderGeometry(w / 2, w / 2, h, 28);
    else if (shape === 'tri') geo = new THREE.CylinderGeometry(w / 1.7, w / 1.7, h, 3);
    else if (shape === 'vase') {
      const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector2((w / 2) * (1 - 0.16 * Math.sin(t * 5.2)), (t - 0.5) * h)); }
      geo = new THREE.LatheGeometry(pts, 32);
    } else geo = new THREE.BoxGeometry(w, h, d);
    const o = add(g, uv(geo, shape === 'box' ? w / 8 : 3.2, h / 19), mt, x, base + h / 2, z, 0, shape === 'tri' ? 0.5 : 0, 0);
    if (shape === 'box') box(g, w * 1.002, 0.2, d * 1.002, roof, x, top, z);
    if (top > 12) ball(g, 0.28, red, x + w * 0.2, top + 0.6, z);
    return o;
  };
  // hero towers
  tower(6, -118, 9, 9, 27, office[1]); box(g, 9.1, 7, 9.1, cyan, 6, 13.2, -118); box(g, 9.4, 0.35, 9.4, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2, 1.2) }), 6, 16.9, -118);
  tower(16, -122, 8, 8, 15, office[0]);
  tower(27, -112, 7, 7, 19, office[2]);
  tower(38, -124, 11, 8, 10, office[0]);
  tower(52, -118, 11, 9, 20, office[1], 'vase'); cyl(g, 4.6, 4.6, 1.8, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.9, 3.2) }), 52, 12.6, -118, 0, 0, 0, 32);
  tower(61, -112, 8, 8, 16, office[0]);
  tower(-9, -128, 9, 9, 17, office[0], 'round'); tower(-20, -130, 10, 10, 15.5, office[1], 'tri'); tower(-31, -126, 9, 9, 13, office[0]);
  tower(76, -104, 12, 10, 13, office[2]);
  for (let i = 0; i < 34; i++) tower(rr(-60, 130), rr(-150, -95), rr(5, 10), rr(5, 9), rr(-9, 4), office[(rnd() * 3) | 0]);
  // the low city in between
  for (let i = 0; i < 420; i++) {
    const z = -rr(16, 95), w = rr(5, 12);
    const x = rr(-50, 90) * (0.35 - z / 95);
    tower(x, z, w, rr(5, 10), Math.min(-5.5, -17 - z * -0.02 + rr(-3, 6.5) - (z > -30 ? 6 : 0)), home);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  bake(g);
  add(g, new THREE.PlaneGeometry(500, 400), new THREE.MeshBasicMaterial({ color: '#04060a' }), 0, base + 9, -150, -Math.PI / 2).castShadow = false;
  return g;
}

function sky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `${NOISE} varying vec3 d;uniform float t;void main(){vec3 n=normalize(d);float y=max(n.y,0.);
      vec3 c=mix(vec3(.030,.024,.034),vec3(.004,.008,.020),smoothstep(0.,.28,y));
      vec3 q=vec3(n.xz/(n.y+.16)*1.5,t*.012);q.x+=t*.02;float f=smoothstep(.42,.75,fbm(q)+.05);
      c=mix(c,vec3(.034,.037,.050)*(1.2-y),f*.75);
      gl_FragColor=vec4(c,1.);}`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 24), m);
  o.frustumCulled = false; o.renderOrder = -10;
  return o;
}

export function buildWorld(scene) {
  const w = new THREE.Group();
  const st = T.stone(2.6, 3.1);
  const stoneM = new THREE.MeshStandardMaterial({ ...st, bumpScale: 2.2, roughness: 0.95, color: '#e8dcc6' });
  box(w, 7, 8, 3.2, stoneM, -4.0, 3.95, -2.85);
  const floorM = new THREE.MeshStandardMaterial({ map: T.planks(3.6, 6), roughness: 0.55 });
  box(w, 11.6, 0.1, 16, floorM, -1.7, -0.05, 3.8);
  // railing: marble curb, posts, glass, hand rail
  const marble = mat('#d8cdb8', 0.5);
  box(w, 4.6, 0.13, 0.22, marble, 1.8, 0.06, -4.2);
  rbox(w, 4.6, 0.055, 0.09, 0.02, alu, 1.8, 1.07, -4.2);
  for (const x of [-0.42, 1.05, 2.55, 3.98]) box(w, 0.06, 0.95, 0.05, alu, x, 0.57, -4.2);
  // sliding doors: frame, tracks and the shutter box
  const doorX = 4.05;
  box(w, 0.2, 0.42, 6, frame, doorX, 2.5, -1.4); box(w, 0.16, 0.05, 6, frame, doorX, 0.02, -1.4);
  box(w, 0.25, 5.4, 12, mat('#b9ab97', 0.95), doorX + 0.06, 5.4, 0.6);
  box(w, 0.25, 3, 0.5, mat('#b9ab97', 0.95), doorX + 0.05, 1.4, -4.55);
  for (const z of [-4.3, -3.3, -3.18]) box(w, 0.09, 2.3, 0.09, frame, doorX, 1.15, z);
  // patio chairs moved to the railing, and plants
  patioChair(w, 0.15, -3.6, 0.5); patioChair(w, 3.35, -3.65, -0.5);
  cyl(w, 0.2, 0.16, 0.34, mat('#8c8a86', 0.8), 3.55, 0.17, -2.95);
  philodendron(w, 3.55, 0.32, -2.95, 13, 0.36);
  cyl(w, 0.13, 0.11, 0.24, mat('#b9b4ae', 0.8), 0.95, 0.12, -3.95); philodendron(w, 0.95, 0.22, -3.95, 7, 0.18);
  bake(w); scene.add(w);

  const glass = new THREE.MeshStandardMaterial({ color: '#9fb4bd', transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0.6, depthWrite: false });
  const gl = new THREE.Group();
  box(gl, 4.5, 0.86, 0.015, glass, 1.8, 0.58, -4.2); box(gl, 0.02, 2.2, 1, glass, doorX, 1.15, -3.75);
  gl.traverse((o) => { o.castShadow = o.receiveShadow = false; }); scene.add(gl);

  scene.add(livingRoom(), skyline());
  const dome = sky(); scene.add(dome);

  // serving table with the wavy glass top
  const table = new THREE.Group();
  const glassTop = new THREE.MeshPhysicalMaterial({ color: '#6f8580', transparent: true, opacity: 0.62, roughness: 0.18, metalness: 0.1, clearcoat: 1, bumpMap: st.bumpMap, bumpScale: 0.6 });
  rbox(table, 2.36, 0.025, 0.74, 0.01, glassTop, 1.4, 0.8, -0.5).castShadow = false;
  for (const [a, b, c, d] of [[0.2, -0.88, 2.6, -0.88], [0.2, -0.12, 2.6, -0.12], [0.2, -0.88, 0.2, -0.12], [2.6, -0.88, 2.6, -0.12]]) rod(table, [a, 0.8, b], [c, 0.8, d], 0.022, dark);
  for (const [x, z] of [[0.3, -0.8], [2.5, -0.8], [0.3, -0.2], [2.5, -0.2]]) rod(table, [x, 0, z], [x, 0.8, z], 0.022, dark);
  scene.add(table);

  // prep counter in front of the cook
  const counter = new THREE.Group(); // 0.9 is the middle of its depth
  const top = mat('#ab9a83', 0.38);
  rbox(counter, 6.4, 0.06, 0.72, 0.015, top, 0, 0.88, 0.9); box(counter, 6.4, 0.85, 0.6, mat('#dfe1e2', 0.5), 0, 0.43, 0.94);
  scene.add(bake(counter));

  // upgrades that change the balcony
  const lights = new THREE.Group();
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.5, 1.1) });
  for (const [a, b, sag] of [[[-0.5, 2.72, -1.4], [4, 2.62, -3.2], 0.3], [[-0.5, 2.7, -3.6], [4, 2.62, -1.6], 0.28]]) {
    const pts = []; for (let i = 0; i <= 22; i++) { const t = i / 22; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t]); }
    tube(lights, pts, 0.006, dark, 40);
    pts.forEach((q, i) => { if (i % 2) ball(lights, 0.03, warm, q[0], q[1] - 0.04, q[2]).castShadow = false; });
  }
  bake(lights); lights.visible = false; scene.add(lights);
  const glow = new THREE.PointLight('#ffb060', 0, 7, 1.6); glow.position.set(1.8, 2.3, -2.3); scene.add(glow);

  const speaker = new THREE.Group(); speaker.position.set(-0.1, 0, -1.05);
  rbox(speaker, 0.34, 0.8, 0.3, 0.04, mat('#17181a', 0.6), 0, 0.4, 0);
  const cone = mat('#33363a', 0.5); cyl(speaker, 0.12, 0.12, 0.03, cone, 0, 0.27, 0.15, Math.PI / 2); cyl(speaker, 0.075, 0.075, 0.03, cone, 0, 0.58, 0.15, Math.PI / 2);
  speaker.visible = false; scene.add(speaker);
  const bowl = new THREE.Group(); bowl.position.set(3.05, 0, -0.95);
  cyl(bowl, 0.13, 0.16, 0.08, mat('#c0392b', 0.4), 0, 0.04, 0); ball(bowl, 0.1, mat('#7a4a2a', 1), 0, 0.07, 0, 1, 0.4, 1);
  bowl.visible = false; scene.add(bowl);

  // light rig
  scene.add(new THREE.HemisphereLight('#7f8fc0', '#4a3524', 0.32));
  const lamp = new THREE.SpotLight('#ffcf9a', 30, 14, 0.95, 0.7, 1.7);
  lamp.position.set(0.9, 4.6, 1.7); lamp.target.position.set(0.1, 0.8, -1.1);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 5;
  lamp.shadow.camera.near = 1; lamp.shadow.camera.far = 12;
  scene.add(lamp, lamp.target);
  const wall = new THREE.PointLight('#ffc890', 5, 6, 1.6); wall.position.set(2.7, 2.75, -1.6); scene.add(wall);
  const task = new THREE.SpotLight('#ffe9cf', 7, 5, 0.42, 0.8, 1.5); task.position.set(-1.35, 3.1, 1.1); task.target.position.set(-1.35, 1, -0.2); scene.add(task, task.target);
  const rim = new THREE.DirectionalLight('#8fa8e8', 0.35); rim.position.set(-1, 4, -8); scene.add(rim);
  const room = new THREE.PointLight('#ffdcb0', 9, 9, 1.4); room.position.set(8.2, 2.5, -3.2); scene.add(room);
  const room2 = new THREE.PointLight('#ffdcb0', 5, 7, 1.4); room2.position.set(5.9, 2.4, -2.2); scene.add(room2);

  return {
    lamp, speaker,
    /** The upright layout: a shorter table, a deep counter for three rows, and no light in the living room, which is out of view. */
    arrange(tall) {
      table.position.x = tall ? -0.16 : 0; table.scale.x = tall ? 0.9 : 1;
      counter.position.set(tall ? 1.1 : 0, 0, tall ? 0.15 : 0); counter.scale.z = tall ? 1.68 : 1;
      lamp.position.set(tall ? 1.5 : 0.9, 4.6, tall ? 2.3 : 1.7); lamp.target.position.set(tall ? 1.1 : 0.1, 0.8, tall ? 0.1 : -1.1);
      task.position.set(tall ? 1.1 : -1.35, 3.1, tall ? 1.74 : 1.1); task.target.position.set(tall ? 1.1 : -1.35, 1, tall ? 0.44 : -0.2);
      speaker.position.set(tall ? -0.28 : -0.1, 0, tall ? -1.7 : -1.05); bowl.position.set(tall ? 2.62 : 3.05, 0, -0.95);
      room.visible = room2.visible = !tall;
    },
    apply(up) {
      lights.visible = !!up.lights; glow.intensity = up.lights ? 9 : 0;
      speaker.visible = !!up.speaker; bowl.visible = !!up.bowl;
    },
    update(t) {
      dome.material.uniforms.t.value = t;
      if (speaker.visible) speaker.scale.setScalar(1 + 0.012 * Math.max(0, Math.sin(t * 11)));
    },
  };
}
