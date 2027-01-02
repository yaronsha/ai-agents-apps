// The three-burner gas grill with its open lid, ridged grates and red-striped knobs.
import * as THREE from 'three';
import { mat, box, rbox, cyl, rod, add, bake, NOISE } from './kit.js';
import { L } from './layout.js';

export const GRATE_Y = 1.035;
export const slotPos = (i) => new THREE.Vector3(L.grillX + ((i % 6) - 2.5) * 0.285, GRATE_Y, L.grillZ + (i < 6 ? -0.4 : -0.02));
export const zoneOf = (i) => ((i % 6) / 2) | 0;

export function buildGrill(scene) {
  const root = new THREE.Group(); scene.add(root);
  const g = new THREE.Group(), lid = new THREE.Group(); root.add(g, lid);
  const black = mat('#141416', 0.42, 0.35), body = mat('#1b1c1e', 0.55, 0.25), iron = mat('#191818', 0.6, 0.55), steel = mat('#cfc8bd', 0.22, 0.95);
  const W = 1.78;
  // cabinet
  box(g, 1.5, 0.72, 0.62, body, 0, 0.44, -0.18); box(g, 0.012, 0.62, 0.02, black, 0, 0.44, 0.14);
  for (const s of [-1, 1]) rbox(g, 0.6, 0.03, 0.04, 0.01, black, s * 0.37, 0.7, 0.15);
  // firebox
  box(g, W + 0.06, 0.22, 0.03, black, 0, 0.94, -0.64); box(g, W + 0.06, 0.03, 0.8, black, 0, 0.82, -0.22);
  for (const s of [-1, 1]) { box(g, 0.04, 0.26, 0.86, black, s * (W / 2 + 0.02), 0.95, -0.22); rbox(g, 0.1, 0.25, 0.2, 0.02, black, s * (W / 2 + 0.03), 0.92, 0.27); }
  // side shelves
  const shelf = mat('#2a2c2e', 0.5, 0.4);
  rbox(g, 0.36, 0.035, 0.62, 0.012, shelf, -1.12, 0.99, -0.2); rbox(g, 0.3, 0.035, 0.62, 0.012, shelf, 1.1, 0.99, -0.2);
  // control panel, tilted to the cook
  const panel = new THREE.Group(); panel.position.set(0, 0.935, 0.27); panel.rotation.x = -0.62; root.add(panel);
  rbox(panel, W, 0.21, 0.03, 0.01, mat('#2c2d2f', 0.5, 0.45), 0, 0, 0);
  // lid, open against the wall: bronze inside, black outside
  const prof = (t) => [-0.66 - 0.3 * Math.sin(t * 1.9) + 0.13 * t, 1.12 + 0.82 * t];
  const curve = (off) => { const geo = new THREE.PlaneGeometry(W - 0.02, 1, 1, 16); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const [z, y] = prof(p.getY(i) + 0.5); p.setY(i, y); p.setZ(i, z - off); } geo.computeVertexNormals(); return geo; };
  const bronze = new THREE.MeshStandardMaterial({ color: '#a8641f', roughness: 0.38, metalness: 0.75, side: THREE.DoubleSide });
  bronze.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE} varying vec3 vP;`)
      .replace('#include <color_fragment>', 'float n=fbm(vP*vec3(9.,7.,9.));float up=smoothstep(1.3,1.95,vP.y+n*.3);diffuseColor.rgb*=mix(1.35,.16,up)*(.6+.8*n);');
  };
  add(lid, curve(0), bronze); add(lid, curve(0.035), black);
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(); sh.moveTo(0.5, 1.08);
    for (let i = 0; i <= 12; i++) { const [z, y] = prof(i / 12); sh.lineTo(-z + 0.03, y); }
    sh.lineTo(0.66, 1.98); sh.lineTo(0.62, 1.6); sh.lineTo(0.56, 1.3); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: false }); eg.rotateY(Math.PI / 2);
    add(lid, eg, black, s * (W / 2) - 0.0175, 0, 0);
    box(lid, 0.05, 0.1, 0.12, black, s * (W / 2 - 0.02), 1.97, -0.72);
  }
  rod(lid, [-W / 2 + 0.03, 1.99, -0.68], [W / 2 - 0.03, 1.99, -0.68], 0.02, steel, 14);
  // upper rack
  for (let i = 0; i < 6; i++) rod(lid, [-0.86, 1.3, -0.72 - i * 0.03], [0.86, 1.3, -0.72 - i * 0.03], 0.005, iron, 5);
  bake(g); bake(lid);

  // ridged grates
  const n = 38, bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.03, 0.8), iron, n), M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) bars.setMatrixAt(i, M.makeTranslation(-W / 2 + 0.04 + i * ((W - 0.08) / (n - 1)), 0.985, -0.21));
  bars.receiveShadow = bars.castShadow = true; root.add(bars);
  const cross = new THREE.InstancedMesh(new THREE.BoxGeometry(W - 0.04, 0.012, 0.024), iron, 11);
  for (let i = 0; i < 11; i++) cross.setMatrixAt(i, M.makeTranslation(0, 0.972, -0.58 + i * 0.074));
  cross.receiveShadow = true; root.add(cross);

  // burner bed: glow and flame tongues under the grates, driven by the heat of each zone
  const bed = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, heat: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `${NOISE} varying vec2 v;uniform float t;uniform vec3 heat;void main(){
      float x=v.x*3.;float a=smoothstep(.85,1.15,x),b=smoothstep(1.85,2.15,x);
      float h=mix(mix(heat.x,heat.y,a),heat.z,b);
      float n=fbm(vec3(v.x*22.,v.y*9.-t*1.1,t*1.4));
      float line=exp(-pow((fract(v.y*2.)-.5)*5.,2.));
      float f=clamp(h*(.35+line*.9)*(n*1.9),0.,3.);
      vec3 c=vec3(.03,.012,.008)+vec3(1.9,.46,.07)*f*f*.85+vec3(1.6,1.1,.35)*pow(f,5.)*.12;
      c+=vec3(.02,.06,.24)*line*h*(1.-n)*.7;
      gl_FragColor=vec4(c,1.);}`,
  });
  const bedMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.82), bed);
  bedMesh.rotation.x = -Math.PI / 2; bedMesh.position.set(0, 0.9, -0.21); root.add(bedMesh);

  const light = new THREE.PointLight('#ff7a2a', 0, 3.2, 1.8); light.position.set(0, 1.32, -0.12); root.add(light);

  // knobs
  const knobs = [];
  for (let k = 0; k < 3; k++) {
    const x = (k - 1) * 0.57;
    const dial = add(panel, new THREE.PlaneGeometry(0.27, 0.2), new THREE.MeshBasicMaterial({ transparent: true, map: dialTexture() }), x, 0.0, 0.0165);
    dial.castShadow = dial.receiveShadow = false;
    const kn = new THREE.Group(); kn.position.set(x, 0, 0.02); panel.add(kn);
    const spin = new THREE.Group(); kn.add(spin);
    cyl(spin, 0.05, 0.056, 0.045, mat('#4a4a4b', 0.5, 0.3), 0, 0, 0.022, Math.PI / 2, 0, 0, 18);
    cyl(spin, 0.044, 0.044, 0.012, mat('#0f0f10', 0.4), 0, 0, 0.05, Math.PI / 2);
    box(spin, 0.013, 0.05, 0.014, mat('#ff3a22', 0.4, 0, { emissive: '#ff2a10', emissiveIntensity: 0.9 }), 0, 0.028, 0.054);
    knobs.push(spin);
  }

  return {
    root, knobs, panel, bedHeat: bed.uniforms.heat.value,
    // In the upright layout the grill stands in front of the guests, so the open lid would hide them.
    arrange() { root.position.set(L.grillX, 0, L.grillZ); lid.visible = !L.tall; },
    update(t, heats, levels, dt) {
      bed.uniforms.t.value = t;
      bed.uniforms.heat.value.set(heats[0], heats[1], heats[2]);
      const sum = heats[0] + heats[1] + heats[2];
      light.intensity = sum * (1.0 + 0.25 * Math.sin(t * 17) + 0.18 * Math.sin(t * 29.3));
      knobs.forEach((k, i) => { const a = 2.1 - (levels[i] - 1) * 1.05; k.rotation.z += (a - k.rotation.z) * Math.min(1, dt * 14); });
    },
  };
}

function dialTexture() {
  const c = document.createElement('canvas'); c.width = 270; c.height = 200;
  const g = c.getContext('2d'); g.translate(135, 100); g.strokeStyle = '#d8d2c6'; g.fillStyle = '#e8e2d4'; g.lineWidth = 3;
  g.font = '700 26px Rubik, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i <= 5; i++) {
    const a = 2.1 - (i - 1) * 1.05, s = Math.sin(-a), k = -Math.cos(a);
    g.beginPath(); g.moveTo(s * 64, k * 64); g.lineTo(s * 74, k * 74); g.stroke(); g.fillText(i, s * 91, k * 87);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
