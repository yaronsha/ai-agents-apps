// Small helpers for building models out of primitives.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const mat = (color, roughness = 0.7, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export function add(parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const box = (p, w, h, d, m, x, y, z, rx, ry, rz) => add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
export const rbox = (p, w, h, d, r, m, x, y, z, rx, ry, rz) => add(p, new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, rx, ry, rz);
export const cyl = (p, r1, r2, h, m, x, y, z, rx, ry, rz, seg = 20) => add(p, new THREE.CylinderGeometry(r1, r2, h, seg), m, x, y, z, rx, ry, rz);
export const ball = (p, r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const b = add(p, new THREE.SphereGeometry(r, 24, 18), m, x, y, z); b.scale.set(sx, sy, sz); return b; };
export const caps = (p, r, h, m, x, y, z, rx, ry, rz) => add(p, new THREE.CapsuleGeometry(r, h, 6, 16), m, x, y, z, rx, ry, rz);

/** A round bar between two points. */
export function rod(p, a, b, r, m, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const c = cyl(p, r, r, d.length(), m, 0, 0, 0, 0, 0, 0, seg);
  c.position.copy(A).addScaledVector(d, 0.5);
  c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return c;
}
export function tube(p, pts, r, m, seg = 24, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), closed);
  return add(p, new THREE.TubeGeometry(curve, seg, r, 8, closed), m);
}

/** Merge a static group into one mesh per material, to keep draw calls low. */
export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const by = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const key = o.material.uuid + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0);
    if (!by.has(key)) by.set(key, { m: o.material, c: o.castShadow, r: o.receiveShadow, g: [] });
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    by.get(key).g.push(g);
  });
  group.clear();
  for (const { m, c, r, g } of by.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(g), m);
    mesh.castShadow = c; mesh.receiveShadow = r;
    group.add(mesh);
  }
  return group;
}

export const NOISE = /* glsl */ `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return .5*vn(p)+.25*vn(p*2.03)+.125*vn(p*4.1)+.0625*vn(p*8.3);}
`;
