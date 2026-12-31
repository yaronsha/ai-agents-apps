// Smoke, sparks, hearts, flames and fireworks.
import * as THREE from 'three';
import { NOISE } from './kit.js';
import { puff } from './textures.js';

class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.list = [];
    const g = this.g = new THREE.BufferGeometry();
    this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.s, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: puff() }, k: { value: 900 } },
      vertexShader: 'attribute vec4 col;attribute float size;varying vec4 vc;uniform float k;void main(){vc=col;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=size*k/-m.z;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform sampler2D map;varying vec4 vc;void main(){gl_FragColor=vec4(vc.rgb,vc.a*texture2D(map,gl_PointCoord).a);}',
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 5; scene.add(this.points);
  }
  emit(o) { if (this.list.length < this.max) this.list.push({ age: 0, life: 1, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: 0.1, s1: 0.1, a: 1, r: 1, gr: 1, b: 1, ...o }); }
  update(dt) {
    let n = 0;
    for (const q of this.list) {
      q.age += dt; if (q.age >= q.life) continue;
      const d = Math.exp(-q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.g * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const t = q.age / q.life;
      this.p.set([q.x, q.y, q.z], n * 3);
      this.c.set([q.r, q.gr, q.b, q.a * Math.min(1, t * 6) * (1 - t)], n * 4);
      this.s[n] = q.s0 + (q.s1 - q.s0) * t;
      this.list[n++] = q;
    }
    this.list.length = n;
    this.g.setDrawRange(0, n);
    for (const k of ['position', 'col', 'size']) this.g.attributes[k].needsUpdate = true;
  }
}

const R = (a, b) => a + Math.random() * (b - a);

export function buildFx(scene) {
  const smoke = new Particles(scene, 420, false), spark = new Particles(scene, 900, true);
  const flameGeo = new THREE.PlaneGeometry(0.34, 0.62); flameGeo.translate(0, 0.27, 0);
  const flames = Array.from({ length: 12 }, (_, i) => {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, k: { value: 0 }, o: { value: i * 7.3 } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `${NOISE} varying vec2 v;uniform float t,k,o;void main(){float y=v.y;float n=fbm(vec3(v.x*5.+o,y*3.6-t*3.4,t*.9+o));
        float x=(v.x-.5)*2.+(n-.45)*1.1*y;float w=mix(.78,.06,pow(y,.75));
        float f=smoothstep(w,w*.25,abs(x))*smoothstep(1.,.35,y+(1.-k)*.8+(n-.4)*.7)*smoothstep(0.,.06,y);
        vec3 c=mix(vec3(1.8,.26,.03),vec3(2.2,1.15,.25),smoothstep(.25,.9,f));gl_FragColor=vec4(c*f*k,f*k);}`,
    });
    const mesh = new THREE.Mesh(flameGeo, m); mesh.visible = false; mesh.renderOrder = 4; scene.add(mesh);
    return mesh;
  });
  const boomColors = [[3, 0.7, 0.4], [0.5, 1.5, 3.2], [2.8, 2.2, 0.7], [0.7, 2.8, 1.2], [2.6, 0.6, 2.4], [2.4, 2.6, 3]];
  let next = 1;
  return {
    smoke, spark, flames,
    resize(h) { smoke.mat.uniforms.k.value = spark.mat.uniforms.k.value = h; },
    puff(p, dark = 0, n = 1, size = 1) {
      for (let i = 0; i < n; i++) { const v = 0.62 - dark * 0.5;
        smoke.emit({ x: p.x + R(-0.08, 0.08), y: p.y + 0.05, z: p.z + R(-0.08, 0.08), vx: R(-0.04, 0.12), vy: R(0.3, 0.6), vz: R(-0.12, 0), drag: 0.35, life: R(1.4, 2.6), s0: 0.1 * size, s1: R(0.5, 0.85) * size, a: 0.13 + dark * 0.3, r: v, gr: v * 0.96, b: v * 0.92 }); }
    },
    sparks(p, n = 14, c = [3, 1.2, 0.3], v = 1) {
      for (let i = 0; i < n; i++) spark.emit({ x: p.x, y: p.y + 0.03, z: p.z, vx: R(-0.8, 0.8) * v, vy: R(0.5, 1.9) * v, vz: R(-0.6, 0.6) * v, g: 3.2, life: R(0.35, 0.9), s0: 0.035, s1: 0.005, r: c[0], gr: c[1], b: c[2] });
    },
    steam(p) { for (const s of [-1, 1]) smoke.emit({ x: p.x + s * 0.18, y: p.y, z: p.z, vx: s * 0.7, vy: 0.35, drag: 2, life: 0.7, s0: 0.05, s1: 0.28, a: 0.6, r: 1, gr: 0.92, b: 0.9 }); },
    splash(p) { for (let i = 0; i < 22; i++) spark.emit({ x: p.x + R(-0.05, 0.05), y: p.y + 0.35, z: p.z, vx: R(-0.5, 0.5), vy: R(-0.8, 0.5), vz: R(-0.3, 0.3), g: 4, life: R(0.25, 0.5), s0: 0.04, s1: 0.02, r: 0.4, gr: 0.75, b: 1.1 }); this.puff(p, 0, 7, 0.9); },
    firework() {
      const x = R(-8, 45), y = R(9, 17), z = -80, c = boomColors[(Math.random() * boomColors.length) | 0];
      for (let i = 0; i < 70; i++) { const a = R(0, 6.283), b = Math.acos(R(-1, 1)), v = R(5.5, 7);
        spark.emit({ x, y, z, vx: v * Math.sin(b) * Math.cos(a), vy: v * Math.cos(b), vz: v * Math.sin(b) * Math.sin(a), g: 1.7, drag: 0.8, life: R(1.1, 1.9), s0: 0.75, s1: 0.25, r: c[0], gr: c[1], b: c[2] }); }
    },
    update(dt, t, show) {
      smoke.update(dt); spark.update(dt);
      flames.forEach((f) => { f.material.uniforms.t.value = t; f.visible = f.material.uniforms.k.value > 0.01; });
      if (show && (next -= dt) < 0) { next = R(0.5, 2.2); this.firework(); return true; }
      return false;
    },
  };
}
