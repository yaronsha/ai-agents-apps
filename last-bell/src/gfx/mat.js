// One material family: three's PBR shader plus triplanar procedural detail, bump from height, and height fog.
import * as THREE from 'three';
import { detail } from './tex.js';

export const U = {
  time: { value: 0 }, wind: { value: 1 },
  fC: { value: new THREE.Color() }, fS: { value: new THREE.Color() }, fSun: { value: new THREE.Vector3(0, 1, 0) },
  fP: { value: new THREE.Vector4(0.01, 0.05, 0, 1) }, // density, height falloff, base height, max
  sunCol: { value: new THREE.Color() },
};
export const FOG_GLSL = /* glsl */`
uniform vec3 fC, fS, fSun; uniform vec4 fP;
vec3 hazeCol(vec3 rd){ return mix(fC, fS, pow(max(dot(rd, fSun), 0.), 6.)); }
vec3 haze(vec3 c, vec3 wp){
  vec3 d = wp - cameraPosition; float L = length(d); vec3 rd = d / max(L, 1e-4); float k = rd.y * fP.y;
  float g = abs(k) > 1e-4 ? (1. - exp(min(-L * k, 12.))) / k : L;
  float f = 1. - exp(-max(fP.x * exp(min(-(cameraPosition.y - fP.z) * fP.y, 6.)) * g, 0.));
  return mix(c, hazeCol(rd), min(f, fP.w));
}`;
export const fogUniforms = () => ({ fC: U.fC, fS: U.fS, fSun: U.fSun, fP: U.fP });

/** Adds world-space haze to any built-in material; `extra(shader)` can patch further. */
export function patch(m, key, extra) {
  m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, fogUniforms(), { uTime: U.time, uWind: U.wind, uSunCol: U.sunCol });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime, uWind;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = cameraPosition + mvPosition.xyz * mat3(viewMatrix);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform float uTime; uniform vec3 uSunCol;' + FOG_GLSL)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = haze(gl_FragColor.rgb, vWPos);');
    extra?.(s);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export const BUMP_GLSL = /* glsl */`
vec3 bumpH(vec3 pos, vec3 n, vec2 dH, float s){
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2) * s; return normalize(abs(det) * n - g);
}
vec4 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }`;

const ROUGH = { metal: 1, skin: 1, snow: 1 };
const mats = {};
/** kind: detail texture; o: {scale, color, metal, bump, glow, side, rough} */
export function surf(kind, o = {}) {
  const key = kind + JSON.stringify(o); if (mats[key]) return mats[key];
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xffffff, vertexColors: true, roughness: o.rough ?? 1, metalness: o.metal ?? 0, side: o.side ?? THREE.FrontSide });
  m.envMapIntensity = o.env ?? 1;
  const ts = { value: o.scale ?? 0.5 }, bs = { value: o.bump ?? 0.03 }, gl = { value: new THREE.Color(o.glow ?? 0) };
  patch(m, 'surf' + (o.glow ? 'G' : '') + (o.moss ? 'M' : '') + (o.rest ? 'R' : ''), (s) => {
    Object.assign(s.uniforms, { tDet: { value: detail(kind) }, uTs: ts, uBs: bs, uGl: gl });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTp, vTn;' + (o.rest ? 'attribute vec3 aRest;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.rest ? 'vTp = aRest; vTn = vec3(0., 0., 1.);' : 'vTp = position; vTn = normal;'));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTp, vTn; uniform sampler2D tDet; uniform float uTs, uBs; uniform vec3 uGl;' + BUMP_GLSL)
      .replace('#include <map_fragment>', `vec3 tw = pow(abs(normalize(vTn)) + 1e-3, vec3(5.)); tw /= dot(tw, vec3(1.)); vec3 tp = vTp * uTs; vec4 td = tri(tDet, tp, tw); diffuseColor.rgb *= td.r * 2. * (.85 + .3 * td.b);
      ${o.moss ? 'float ms = smoothstep(.45, .75, vTn.y * .7 + td.b * .55); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07,.1,.03) * (.6 + td.r), ms);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * td.a;')
      .replace('#include <normal_fragment_maps>', 'vec3 tpx = dFdx(tp), tpy = dFdy(tp); normal = bumpH(-vViewPosition, normal, vec2(tri(tDet, tp + tpx, tw).g - td.g, tri(tDet, tp + tpy, tw).g - td.g), uBs / uTs);')
      .replace('#include <emissivemap_fragment>', o.glow ? 'totalEmissiveRadiance += uGl * smoothstep(.25, .9, td.b) * (.75 + .25 * sin(uTime * 2.2 + vTp.y * 5.));' : '');
  });
  return (mats[key] = m);
}
/** Flat emissive colour. */
export function glowMat(color, k = 3) {
  const key = 'glow' + color + k; if (mats[key]) return mats[key];
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), vertexColors: true }); patch(m, 'glow'); return (mats[key] = m);
}
