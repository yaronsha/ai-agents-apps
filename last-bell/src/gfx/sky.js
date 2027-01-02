import * as THREE from 'three';
import { U } from './mat.js';

export const SKY = { zen: { value: new THREE.Color() }, disk: { value: 1 }, cover: { value: 0.5 }, stars: { value: 0 }, aurora: { value: 0 }, cloudCol: { value: new THREE.Color() } };
export const skyUniforms = () => ({ zen: SKY.zen, disk: SKY.disk, cover: SKY.cover, stars: SKY.stars, aurora: SKY.aurora, cloudCol: SKY.cloudCol, fC: U.fC, fS: U.fS, fSun: U.fSun, sunCol: U.sunCol, time: U.time });
export const SKY_GLSL = /* glsl */`
uniform vec3 zen, cloudCol, fC, fS, fSun, sunCol; uniform float disk, cover, stars, aurora, time;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return v; }
vec3 skyCol(vec3 rd, float detail){
  float y = max(rd.y, 0.), s = max(dot(rd, fSun), 0.);
  vec3 h = mix(fC, fS, pow(s, 6.)); vec3 c = mix(h, zen, 1. - exp(-y * 4.2));
  c += sunCol * (pow(s, 900.) * 14. * disk + pow(s, 60.) * .22 * disk + pow(s, 9.) * .06);
  if (detail > .5) {
    if (stars > 0.) { vec3 a = abs(rd); vec2 q = rd.xz / (rd.y + 1.2) * 130.; vec2 id = floor(q); float r = h21(id); vec2 o = fract(q) - .5 - (vec2(h21(id + 3.), h21(id + 9.)) - .5) * .6; c += stars * smoothstep(.16, 0., length(o)) * step(.965, r) * (1. + sin(time * 2. + r * 400.) * .4) * vec3(.8, .9, 1.2) * smoothstep(.02, .3, rd.y); }
    if (aurora > 0. && rd.y > .03) { vec2 p = rd.xz / (rd.y + .25); float b = 0.; for (int i = 0; i < 3; i++) { float w = fb(p * .8 + float(i) * 4. + time * .02); float l = abs(p.y + float(i) * .9 - 1. + sin(p.x * 1.3 + w * 5. + time * .07) * .5); b += exp(-l * 5.) * (.5 + .5 * vn(vec2(p.x * 9. + time * .25, float(i)))); } c += aurora * b * mix(vec3(.05, .9, .6), vec3(.5, .2, .9), smoothstep(.15, .7, rd.y)) * smoothstep(.03, .25, rd.y); }
    if (cover > 0. && rd.y > .015) { vec2 p = rd.xz / (rd.y + .12) * 1.5 + time * .006; float d = fb(p), d2 = fb(p + fSun.xz * .18); float m = smoothstep(1. - cover, 1.25 - cover * .55, d + .18); float lit = clamp(.55 + (d - d2) * 3.2, 0., 1.3); vec3 cc = mix(cloudCol * .45, cloudCol + sunCol * .35 * pow(s, 4.), lit); c = mix(c, mix(h, cc, smoothstep(.0, .28, rd.y)), m * smoothstep(.015, .2, rd.y) * .92); }
  }
  return c;
}`;
export class Sky {
  constructor(renderer) {
    this.pm = new THREE.PMREMGenerator(renderer);
    const mk = (d) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms(), vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }', fragmentShader: 'varying vec3 vD;' + SKY_GLSL + `void main(){ vec3 rd = normalize(vD); vec3 c = skyCol(rd, ${d}.); if (rd.y < 0.) c = mix(c, c * .45, smoothstep(0., -.5, rd.y)); gl_FragColor = vec4(c, 1.); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mk(1)); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    this.env = new THREE.Scene(); this.env.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mk(0)));
  }
  apply(scene, s) {
    SKY.zen.value.set(s.zen); SKY.cover.value = s.cover ?? 0.5; SKY.stars.value = s.stars ?? 0; SKY.aurora.value = s.aurora ?? 0; SKY.cloudCol.value.set(s.cloud ?? '#ffffff'); SKY.disk.value = s.disk ?? 1;
    U.fC.value.set(s.hor).multiplyScalar(s.horK ?? 1); U.fS.value.set(s.glow).multiplyScalar(s.glowK ?? 1); U.fSun.value.set(...s.sun).normalize(); U.sunCol.value.set(s.sunCol).multiplyScalar(s.sunK ?? 3);
    U.fP.value.set(...s.fog);
    const keep = SKY.disk.value; SKY.disk.value = 0.15; this.rt?.dispose(); this.rt = this.pm.fromScene(this.env, 0.02, 0.1, 10); SKY.disk.value = keep; scene.environment = this.rt.texture; scene.environmentIntensity = s.env ?? 0.6;
  }
}
