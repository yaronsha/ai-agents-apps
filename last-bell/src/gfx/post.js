// HDR pipeline: scene (MSAA) -> ambient occlusion -> god rays -> bloom -> filmic grade.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false });
const V2 = () => new THREE.Vector2();

export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    this.opts = { ao: true, rays: true, bloom: true, msaa: 4 };
    this.ao = mk(`uniform sampler2D tD; uniform vec2 px; uniform mat4 iP; uniform mat4 P; uniform float seed;
      vec3 vp(vec2 u){ vec4 q = iP * vec4(u * 2. - 1., texture2D(tD, u).r * 2. - 1., 1.); return q.xyz / q.w; }
      void main(){ float d = texture2D(tD, vUv).r; if (d > .99999) { gl_FragColor = vec4(1.); return; }
        vec3 p = vp(vUv); vec3 a = vp(vUv + vec2(px.x, 0.)) - p, b = p - vp(vUv - vec2(px.x, 0.)), c = vp(vUv + vec2(0., px.y)) - p, e = p - vp(vUv - vec2(0., px.y));
        vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(e.z) ? c : e));
        float an = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, o = 0.; float R = .7, sr = min(R * P[1][1] * .5 / -p.z, .12);
        for (int i = 0; i < 12; i++) { float t = (float(i) + .5) / 12., g = an + float(i) * 2.39996; vec2 uv = vUv + vec2(cos(g) * px.x / px.y, sin(g)) * sr * sqrt(t); if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) continue; vec3 v = vp(uv) - p; float l = length(v) + 1e-4; o += max(dot(n, v) / l - .12, 0.) * smoothstep(R * 1.6, R * .4, l); }
        gl_FragColor = vec4(vec3(clamp(1. - o / 12. * 2.3, 0., 1.)), 1.); }`, { tD: null, px: V2(), iP: new THREE.Matrix4(), P: new THREE.Matrix4(), seed: 0 });
    this.aoBlur = mk(`uniform sampler2D tA, tD; uniform vec2 px; uniform float nf; void main(){ float c = texture2D(tD, vUv).r, s = 0., w = 0.; float lc = nf / (1.0001 - c);
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 u = vUv + vec2(float(i), float(j)) * px; float l = nf / (1.0001 - texture2D(tD, u).r), k = exp(-abs(l - lc) / lc * 30.); s += texture2D(tA, u).r * k; w += k; } gl_FragColor = vec4(vec3(s / w), 1.); }`, { tA: null, tD: null, px: V2(), nf: 0.1 });
    this.rays = mk(`uniform sampler2D tC, tD; uniform vec2 sun; uniform float k; void main(){ vec2 d = (sun - vUv) / 26. * .9; vec2 u = vUv + d * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec3 s = vec3(0.); float w = 1.;
        for (int i = 0; i < 26; i++) { if (texture2D(tD, u).r > .9999) s += min(texture2D(tC, u).rgb, vec3(6.)) * w; w *= .955; u += d; } gl_FragColor = vec4(s / 26. * k * smoothstep(1.1, .1, length((vUv - sun) * vec2(1.4, 1.))), 1.); }`, { tC: null, tD: null, sun: V2(), k: 0 });
    this.down = mk(`uniform sampler2D tC; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c = min(texture2D(tC, vUv + o * px).rgb, vec3(40.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.85, 1.9, l) / (1. + l * .06); } return c; }
        void main(){ gl_FragColor = vec4(s(vec2(0.)) * .25 + (s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.))) * .125 + (s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., 2.)) + s(vec2(0., -2.))) * .0625, 1.); }`, { tC: null, px: V2(), first: 0 });
    this.up = mk(`uniform sampler2D tC, tB; uniform vec2 px; void main(){ vec3 c = texture2D(tC, vUv).rgb * .25; for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708; vec2 o = vec2(cos(a), sin(a)); c += texture2D(tC, vUv + o * px).rgb * .125 + texture2D(tC, vUv + (o + o.yx * vec2(-1., 1.)) * px).rgb * .0625; } gl_FragColor = vec4(c * .85 + texture2D(tB, vUv).rgb, 1.); }`, { tC: null, tB: null, px: V2() });
    this.grade = mk(`uniform sampler2D tC, tA, tR, tB; uniform float ao, exposure, bloom, sat, vig, time, hurt, hush, fade, con; uniform vec3 lift, gain;
        vec3 aces(vec3 x){ x = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * x, 0., 1.); }
        void main(){ vec2 q = vUv - .5; vec3 c = texture2D(tC, vUv).rgb; c *= mix(1., texture2D(tA, vUv).r, ao); c += texture2D(tR, vUv).rgb; c += texture2D(tB, vUv).rgb * bloom; c = aces(c * exposure * 1.5);
          c = pow(c, vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), con); float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, sat * (1. - hush * .85)); c = c * gain + lift * (1. - l);
          float v = dot(q, q); c *= 1. - v * vig; c = mix(c, vec3(.45, .03, .02) * (l + .2), hurt * smoothstep(.08, .5, v)); c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 91., vec2(12.9898, 78.233))) * 43758.5) - .5) * .018; gl_FragColor = vec4(c * fade, 1.); }`,
      { tC: null, tA: null, tR: null, tB: null, ao: 1, exposure: 1, bloom: 0.5, sat: 1, vig: 0.7, time: 0, hurt: 0, hush: 0, fade: 1, con: 0.35, lift: new THREE.Color(0), gain: new THREE.Color(1, 1, 1) });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.black.needsUpdate = this.white.needsUpdate = true;
  }
  size(w, h) {
    this.w = w; this.h = h; for (const k of ['rt', 'rA', 'rA2', 'rR']) this[k]?.dispose(); this.mips?.forEach((m) => { m.a.dispose(); m.b.dispose(); });
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.opts.msaa }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.rA = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.rA2 = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.rR = new THREE.WebGLRenderTarget(hw, hh, o);
    this.mips = []; let a = hw, b = hh; for (let i = 0; i < 6 && a > 4 && b > 4; i++) { this.mips.push({ a: new THREE.WebGLRenderTarget(a, b, o), b: new THREE.WebGLRenderTarget(a, b, o), w: a, h: b }); a >>= 1; b >>= 1; }
  }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(scene, camera, sunDir, rayK) {
    const r = this.r, o = this.opts, G = this.grade.uniforms; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    const D = this.rt.depthTexture, C = this.rt.texture; G.tC.value = C; G.tA.value = this.white; G.tR.value = this.black; G.tB.value = this.black;
    if (o.ao) { const u = this.ao.uniforms; u.tD.value = D; u.px.value.set(1 / this.w, 1 / this.h); u.iP.value.copy(camera.projectionMatrixInverse); u.P.value.copy(camera.projectionMatrix); this.pass(this.ao, this.rA); const b = this.aoBlur.uniforms; b.tA.value = this.rA.texture; b.tD.value = D; b.px.value.set(2 / this.w, 2 / this.h); this.pass(this.aoBlur, this.rA2); G.tA.value = this.rA2.texture; }
    if (o.rays && rayK > 0) { const p = sunDir.clone().multiplyScalar(500).add(camera.position).project(camera), f = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir); if (f > 0.1) { const u = this.rays.uniforms; u.tC.value = C; u.tD.value = D; u.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); u.k.value = rayK * Math.min(1, (f - 0.1) * 2); this.pass(this.rays, this.rR); G.tR.value = this.rR.texture; } }
    if (o.bloom) { let src = C, sw = this.w, sh = this.h; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.tC.value = src; u.px.value.set(1 / sw, 1 / sh); u.first.value = i === 0 ? 1 : 0; this.pass(this.down, m.a); src = m.a.texture; sw = m.w; sh = m.h; });
      for (let i = this.mips.length - 2; i >= 0; i--) { const u = this.up.uniforms, q = this.mips[i + 1]; u.tC.value = src; u.tB.value = this.mips[i].a.texture; u.px.value.set(1.2 / q.w, 1.2 / q.h); this.pass(this.up, this.mips[i].b); src = this.mips[i].b.texture; } G.tB.value = src; }
    this.pass(this.grade, null);
  }
}
