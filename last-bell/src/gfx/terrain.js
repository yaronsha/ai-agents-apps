// A level's ground: a baked height grid carved along the level's paths, used for both drawing and physics.
import * as THREE from 'three';
import { clamp, lerp, smooth, fbm, vnoise, rng } from '../util.js';
import { patch, BUMP_GLSL, U, fogUniforms, FOG_GLSL } from './mat.js';
import { SKY_GLSL, skyUniforms } from './sky.js';
import { detail } from './tex.js';

export class Ground {
  constructor(L) {
    this.L = L; const S = (this.S = L.size), N = (this.N = S + 1); this.half = S / 2;
    const H = (this.H = new Float32Array(N * N)), E = (this.E = new Float32Array(N * N)), P = (this.P = new Float32Array(N * N));
    const segs = []; for (const path of L.paths) for (let i = 0; i < path.length - 1; i++) segs.push([path[i], path[i + 1]]);
    const t = L.terrain;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      const x = i - this.half, z = j - this.half; let e = 1e9, sw = 0, sy = 0, trail = 1e9;
      for (const [a, b] of segs) {
        const dx = b[0] - a[0], dz = b[1] - a[1], u = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u), r = lerp(a[3], b[3], u), y = lerp(a[2], b[2], smooth(0, 1, u));
        e = Math.min(e, d - r); trail = Math.min(trail, d); const w = Math.pow(0.35 + d / r, -7); sw += w; sy += w * y;
      }
      let lk = 0, lh = 0; for (const [lx, lz, lr, ld] of L.lakes ?? []) { const q = smooth(lr, lr * 0.45, Math.hypot(x - lx, z - lz) + (vnoise(x * 0.09, z * 0.09, 3) - 0.5) * 9); lk = Math.max(lk, smooth(0, 0.3, q)); lh = Math.max(lh, q * ld); }
      const n = fbm(x * 0.018 + 50, z * 0.018 + 50, 5, L.seed), rg = 1 - Math.abs(fbm(x * 0.03 + 9, z * 0.03, 4, L.seed + 5) * 2 - 1);
      const wall = smooth(0, t.wallW ?? 22, e + (n - 0.5) * 6) * (t.wallH ?? 20) * (0.45 + n * 0.8 + rg * (t.ridge ?? 0.3)) + Math.max(0, e - 20) * (t.rise ?? 0.15);
      H[k] = sy / sw + (fbm(x * 0.06, z * 0.06, 3, L.seed + 2) - 0.5) * (t.bump ?? 1.4) + wall * (1 - lk) - lh;
      E[k] = e; let plaza = 1e9; for (const [px, pz, pr] of L.plazas ?? []) plaza = Math.min(plaza, Math.hypot(x - px, z - pz) - pr);
      P[k] = smooth(1.1, -0.5, Math.min(trail - (t.trail ?? 1.7), plaza) + (fbm(x * 0.35, z * 0.35, 3, 4) - 0.5) * 2.4);
    }
  }
  at(A, x, z) { const n = this.N, fx = clamp(x + this.half, 0, n - 1.001), fz = clamp(z + this.half, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i; return u + v <= 1 ? A[k] + (A[k + 1] - A[k]) * u + (A[k + n] - A[k]) * v : A[k + n + 1] + (A[k + n] - A[k + n + 1]) * (1 - u) + (A[k + 1] - A[k + n + 1]) * (1 - v); }
  height(x, z) { return this.at(this.H, x, z); }
  edge(x, z) { return this.at(this.E, x, z); }
  slope(x, z) { return Math.hypot(this.height(x + 0.7, z) - this.height(x - 0.7, z), this.height(x, z + 0.7) - this.height(x, z - 0.7)) / 1.4; }

  textures() {
    const n = this.N, h = new Uint16Array(n * n), m = new Uint8Array(n * n * 4), L = this.L, g = L.grass ?? {};
    for (let k = 0; k < n * n; k++) {
      const x = (k % n) - this.half, z = ((k / n) | 0) - this.half; h[k] = THREE.DataUtils.toHalfFloat(this.H[k]);
      let d = (1 - this.P[k] * 1.3) * smooth(0.95, 0.5, this.slope(x, z)) * smooth(0.28, 0.5, fbm(x * 0.05, z * 0.05, 3, 77) + (g.fill ?? 0.1));
      if (L.water != null) d *= smooth(L.water.y + 0.05, L.water.y + 0.5, this.H[k]);
      for (const [px, pz, pr] of L.pads ?? []) d *= smooth(pr - 0.6, pr + 0.4, Math.hypot(x - px, z - pz));
      m[k * 4] = clamp(d * (g.density ?? 1)) * 255; m[k * 4 + 1] = this.P[k] * 255; m[k * 4 + 2] = fbm(x * 0.03, z * 0.03, 3, 31) * 255; m[k * 4 + 3] = 255;
    }
    const mk = (d, f, t) => { const q = new THREE.DataTexture(d, n, n, f, t); q.magFilter = q.minFilter = THREE.LinearFilter; q.needsUpdate = true; return q; };
    this.tH = mk(h, THREE.RedFormat, THREE.HalfFloatType); this.tM = mk(m, THREE.RGBAFormat, THREE.UnsignedByteType);
  }
  mesh() {
    const n = this.N, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6), v = new THREE.Vector3();
    for (let j = 0, k = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      pos.set([i - this.half, this.H[k], j - this.half], k * 3); const a = this.H[k - (i > 0 ? 1 : 0)], b = this.H[k + (i < n - 1 ? 1 : 0)], c = this.H[k - (j > 0 ? n : 0)], d = this.H[k + (j < n - 1 ? n : 0)];
      v.set(a - b, 2, c - d).normalize(); nor.set([v.x, v.y, v.z], k * 3); if (i < n - 1 && j < n - 1) { idx.set([k, k + n, k + 1, k + 1, k + n, k + n + 1], q); q += 6; }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const p = this.L.pal, C = (c) => ({ value: new THREE.Color(c) }), m = new THREE.MeshStandardMaterial({ roughness: 1 });
    patch(m, 'terrain', (s) => {
      Object.assign(s.uniforms, { tG: { value: detail(p.groundTex ?? 'ground') }, tP: { value: detail(p.pathTex ?? 'dirt') }, tR: { value: detail('rock') }, tS: { value: detail('snow') }, tM: { value: this.tM }, cG1: C(p.g1), cG2: C(p.g2), cP: C(p.path), cR: C(p.rock), cS: C('#e6eef8'), uSz: { value: this.N }, uSnow: { value: p.snow ?? 0 }, uWet: { value: this.L.water?.y ?? -99 } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTn; uniform sampler2D tG, tP, tR, tS, tM; uniform vec3 cG1, cG2, cP, cR, cS; uniform float uSz, uSnow, uWet; ${BUMP_GLSL}
        vec4 layer(vec3 p, vec3 tw, vec3 wts, float sn, out float rough){ vec4 g = texture2D(tG, p.xz * .31), g2 = texture2D(tG, p.xz * .047), d = texture2D(tP, p.xz * .24), r = tri(tR, p * .11, tw), r2 = tri(tR, p * .37, tw), s = texture2D(tS, p.xz * .2);
          r = mix(r, r2, .4); vec3 b = wts * (vec3(g.g, d.g * 1.1, r.g * 1.2) + .35); b = max(b - max(b.x, max(b.y, b.z)) + .22, 0.); b /= dot(b, vec3(1.));
          vec3 c = mix(cG1, cG2, smoothstep(.3, .7, g2.b * .6 + g.b * .4)) * g.r * 2. * b.x + cP * d.r * 2. * (.8 + d.b * .4) * b.y + cR * r.r * 2. * (.75 + r.b * .5) * b.z; float h = dot(b, vec3(g.g * .5, d.g * .8, r.g * 2.6)); rough = dot(b, vec3(g.a, d.a, r.a));
          float k = smoothstep(.35, .65, sn + (h * .3 - .15)); c = mix(c, cS * s.r * 1.9, k); h = mix(h, s.g * .5 + h * .2, k); rough = mix(rough, s.a, k); return vec4(c, h); }`)
        .replace('#include <map_fragment>', `vec3 tn = normalize(vTn), tw = pow(abs(tn) + 1e-3, vec3(4.)); tw /= dot(tw, vec3(1.)); vec4 mk = texture2D(tM, (vWPos.xz + uSz * .5) / uSz); float st = smoothstep(.88, .68, tn.y + (mk.b - .5) * .12);
          vec3 wt = vec3((1. - mk.g) * (1. - st), mk.g * (1. - st * .6), st) + .001; float sn = uSnow * smoothstep(.45, .8, tn.y) * (1.2 - mk.g * .5); float tr, tq; vec4 la = layer(vWPos, tw, wt, sn, tr); diffuseColor.rgb *= la.rgb; float wet = smoothstep(.7, .0, vWPos.y - uWet); diffuseColor.rgb *= 1. - wet * .5; tr *= 1. - wet * .55;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tr;')
        .replace('#include <normal_fragment_maps>', `if (length(vWPos - cameraPosition) < 70.) { vec3 qx = dFdx(vWPos), qy = dFdy(vWPos); normal = bumpH(-vViewPosition, normal, vec2(layer(vWPos + qx, tw, wt, sn, tq).a - la.a, layer(vWPos + qy, tw, wt, sn, tq).a - la.a), .1); }`);
    });
    const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.castShadow = true; return mesh;
  }
  /** Rock vault for underground chapters. */
  ceiling(y, color, mat) {
    const g = new THREE.PlaneGeometry(this.S, this.S, 90, 90); g.rotateX(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), s = Math.pow(vnoise(x * 0.14, z * 0.14, 9), 6) * 26; p.setY(i, y + fbm(x * 0.03, z * 0.03, 4, 2) * 16 - s); }
    g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1).map((_, i) => new THREE.Color(color).toArray()[i % 3]), 3)); return new THREE.Mesh(g, mat);
  }
}

/** Endless-feeling grass: a fixed patch of blades wrapped around the player in the vertex shader. */
export function grass(gr, count, span, cfg) {
  const B = 3, pos = [], idx = []; for (let b = 0; b < B; b++) { const o = pos.length / 3; for (let s = 0; s <= 3; s++) { const t = s / 3; if (s < 3) pos.push(-1, t, b, 1, t, b); else pos.push(0, 1, b); } idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4, o + 4, o + 5, o + 6); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const r = rng(9), a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), C = (c) => ({ value: new THREE.Color(c) }), u = { tH: { value: gr.tH }, tM: { value: gr.tM }, uC: { value: new THREE.Vector3() }, uP: { value: span }, uSz: { value: gr.N }, c1: C(cfg.c1), c2: C(cfg.c2), c3: C(cfg.flower ?? cfg.c2), uH: { value: cfg.h ?? 0.55 }, uFl: { value: cfg.flowers ?? 0 } };
  patch(m, 'grass', (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aR; uniform sampler2D tH, tM; uniform vec3 uC; uniform float uP, uSz, uH, uFl; varying vec3 vG; vec3 gP; float gh(vec2 p){ return texture2D(tH, (p + uSz * .5) / uSz).r; }`)
      .replace('#include <beginnormal_vertex>', `vec2 p0 = aR.xy * uP, gw = p0 + uP * floor((uC.xz - p0) / uP + .5); vec4 gm = texture2D(tM, (gw + uSz * .5) / uSz); float bl = position.z, t = position.y; float ds = length(gw - uC.xz) / (uP * .5);
        float keep = step(aR.z, gm.r) * smoothstep(1., .72, ds); float H = uH * (.55 + aR.w * .9) * (.7 + gm.b * .7) * keep * (1. - bl * .16); float an = aR.z * 40. + bl * 2.2; vec2 dir = vec2(cos(an), sin(an));
        vec2 off = vec2(sin(an * 3.1), cos(an * 2.3)) * .11; vec2 w = gw + off; float y = gh(w); float gust = sin(w.x * .17 + uTime * 1.5) * sin(w.y * .13 + uTime * 1.1) * .5 + .5; vec2 bend = vec2(.32, .2) * uWind * (.25 + gust * .75 + sin(uTime * 4. + an) * .09);
        vec2 aw = w - uC.xz; float al = length(aw); bend += aw / (al + .01) * smoothstep(1., .25, al) * 1.2; bend += dir.yx * vec2(-1., 1.) * (.2 + aR.w * .3); float t2 = t * t;
        gP = vec3(w.x, y, w.y) + vec3(dir.x, 0., dir.y) * position.x * (.022 + .012 * aR.w) * (1. - t * .6) * keep * (1. + ds * 1.1) + vec3(bend.x, 0., bend.y) * t2 * H; gP.y += t * H * (1. - dot(bend, bend) * .3 * t) - .03;
        vec3 objectNormal = normalize(vec3(dir.y * .25 * position.x + bend.x * .2, 1., -dir.x * .25 * position.x + bend.y * .2)); vG = vec3(t, aR.w, step(1. - uFl * gm.b, fract(aR.w * 91.7)) * step(.66, t) * step(bl, .5));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = gP;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG; uniform vec3 c1, c2, c3;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(c1 * .45, mix(c1, c2, vG.y), smoothstep(0., .9, vG.x)); diffuseColor.rgb = mix(diffuseColor.rgb, c3, vG.z);')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'float bk = pow(max(dot(normalize(vWPos - cameraPosition), fSun), 0.), 4.); totalEmissiveRadiance += diffuseColor.rgb * uSunCol * bk * vG.x * .16;');
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.u = u; return mesh;
}

export function waterMesh(gr, w) {
  const g = new THREE.PlaneGeometry(gr.S * 1.0, gr.S * 1.0); g.rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({ transparent: true, uniforms: { ...skyUniforms(), fP: U.fP, tH: { value: gr.tH }, tN: { value: detail('snow') }, uSz: { value: gr.N }, deep: { value: new THREE.Color(w.deep) }, shal: { value: new THREE.Color(w.shallow) }, lv: { value: w.y }, murk: { value: w.murk ?? 0.6 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'varying vec3 vW; uniform sampler2D tH, tN; uniform float uSz, lv, murk; uniform vec3 deep, shal; uniform vec4 fP;' + SKY_GLSL + FOG_GLSL.replace('uniform vec3 fC, fS, fSun; uniform vec4 fP;', '') + `
      float hh(vec2 p){ return texture2D(tN, p * .045 + time * vec2(.011, .006)).g + texture2D(tN, p * .11 - time * vec2(.012, .017)).g * .5; }
      void main(){ vec3 rd = normalize(vW - cameraPosition); float dep = lv - texture2D(tH, (vW.xz + uSz * .5) / uSz).r; if (dep < 0.) discard; float e = .35; float a = hh(vW.xz); float L = length(vW - cameraPosition);
        vec3 n = normalize(vec3((a - hh(vW.xz + vec2(e, 0.))) * 1.3, 1. + L * .02, (a - hh(vW.xz + vec2(0., e))) * 1.3)); float f = .03 + .97 * pow(1. - max(dot(-rd, n), 0.), 5.); vec3 r = reflect(rd, n); r.y = abs(r.y); vec3 c = mix(shal, deep, 1. - exp(-dep * .9)) * (fC * .6 + sunCol * .12 * max(fSun.y, .1)); c = mix(c, skyCol(r, 1.), f);
        float fo = smoothstep(.34, .0, dep + sin(time * 1.1 + a * 9.) * .05) * smoothstep(.5, .9, a + .15); c += fo * (fC + sunCol * .15) * .45; gl_FragColor = vec4(haze(c, vW), clamp(1. - exp(-dep * 5. * murk) + f * .5 + fo, 0., 1.)); }` });
  const q = new THREE.Mesh(g, m); q.position.y = w.y; q.renderOrder = 1; return q;
}
export function lavaMesh(gr, y) {
  const g = new THREE.PlaneGeometry(gr.S, gr.S); g.rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({ uniforms: { ...fogUniforms(), time: U.time, tN: { value: detail('rock') }, tC: { value: detail('ground') } }, vertexShader: 'varying vec3 vW; void main(){ vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'varying vec3 vW; uniform sampler2D tN, tC; uniform float time;' + FOG_GLSL + 'void main(){ vec2 p = vW.xz * .035; float w = texture2D(tC, p * .7 + time * .004).g; float a = texture2D(tC, p + w * .12 + time * vec2(.006, .002)).g, b = texture2D(tN, p * 2.1 - time * vec2(.004, .007) + a * .1).g; float h = smoothstep(.75, .3, a * .65 + b * .5); vec3 c = mix(vec3(.018, .008, .006), mix(vec3(1.4, .12, .01), vec3(5., 1.9, .35), smoothstep(.45, 1., h)), smoothstep(.12, .6, h)); gl_FragColor = vec4(haze(c, vW), 1.); }' });
  const q = new THREE.Mesh(g, m); q.position.y = y; return q;
}
