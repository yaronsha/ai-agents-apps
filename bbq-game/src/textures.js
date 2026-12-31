// All surfaces are painted in code, so the game ships without a single image file.
import * as THREE from 'three';

let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const rr = (a, b) => a + rnd() * (b - a);

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function tex(c, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, w, h, n, colors, alpha, s = 2) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * rnd();
    g.fillStyle = colors[(rnd() * colors.length) | 0];
    g.fillRect(rnd() * w, rnd() * h, rr(0.5, s), rr(0.5, s));
  }
  g.globalAlpha = 1;
}

/** Wood-look porcelain planks, like the balcony floor. */
export function planks(rx, ry) {
  const W = 1024, H = 1024, rows = 6, ph = H / rows;
  const color = canvas(W, H, (g) => {
    for (let r = 0; r < rows; r++) {
      const off = (r * 0.37 * W) % W;
      for (let k = -1; k < 2; k++) {
        const x = off + k * W * 0.75, w = W * 0.75;
        const l = rr(40, 50);
        g.fillStyle = `hsl(${rr(26, 31)} ${rr(30, 38)}% ${l}%)`;
        g.fillRect(x, r * ph, w, ph);
        for (let i = 0; i < 70; i++) {
          const y = r * ph + rnd() * ph;
          g.strokeStyle = `hsla(${rr(22, 30)} 38% ${l + rr(-17, 9)}% / ${rr(0.1, 0.42)})`;
          g.lineWidth = rr(0.6, 3);
          g.beginPath(); g.moveTo(x, y);
          g.bezierCurveTo(x + w * 0.3, y + rr(-9, 9), x + w * 0.6, y + rr(-9, 9), x + w, y + rr(-4, 4));
          g.stroke();
        }
        g.fillStyle = 'rgba(48,32,20,.75)';
        g.fillRect(x, r * ph, 3, ph);
      }
      g.fillStyle = 'rgba(48,32,20,.75)';
      g.fillRect(0, r * ph, W, 3);
    }
  });
  return tex(color, rx, ry);
}

/** Rough pale stone blocks in running bond, like the wall behind the grill. */
export function stone(rx, ry) {
  const W = 1024, H = 1024, rows = 5, bh = H / rows, bw = W / 2;
  const blocks = [];
  for (let r = 0; r < rows; r++) for (let k = -1; k < 3; k++) blocks.push([k * bw + (r % 2) * bw * 0.5, r * bh, rr(74, 82)]);
  const color = canvas(W, H, (g) => {
    g.fillStyle = '#b99d78'; g.fillRect(0, 0, W, H);
    for (const [x, y, l] of blocks) {
      g.fillStyle = `hsl(42 20% ${l}%)`;
      g.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      g.save(); g.beginPath(); g.rect(x + 4, y + 4, bw - 8, bh - 8); g.clip();
      for (let i = 0; i < 9; i++) {
        g.strokeStyle = `rgba(110,108,104,${rr(0.02, 0.08)})`; g.lineWidth = rr(8, 40);
        const a = x + rnd() * bw;
        g.beginPath(); g.moveTo(a, y); g.quadraticCurveTo(a + rr(-60, 100), y + bh / 2, a + rr(-120, 160), y + bh); g.stroke();
      }
      g.restore();
    }
    speckle(g, W, H, 26000, ['#fff', '#7d7466', '#a89a80'], 0.4);
  });
  const bump = canvas(W, H, (g) => {
    g.fillStyle = '#222'; g.fillRect(0, 0, W, H);
    for (const [x, y] of blocks) { g.fillStyle = '#999'; g.fillRect(x + 6, y + 6, bw - 12, bh - 12); }
    speckle(g, W, H, 40000, ['#fff', '#444'], 0.5, 4);
  });
  return { map: tex(color, rx, ry), bumpMap: tex(bump, rx, ry, false) };
}

export function floorTiles(rx, ry) {
  return tex(canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#9c9a96'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w, y = rnd() * h, r = rr(20, 120);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const v = rnd() > 0.5 ? '255,255,255' : '70,70,70';
      gr.addColorStop(0, `rgba(${v},.07)`); gr.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    g.strokeStyle = '#6d6760'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  }), rx, ry);
}

export function wallTiles(rx, ry) {
  return tex(canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#eceae6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8a5a40'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
  }), rx, ry);
}

export function oak(rx = 1, ry = 1, base = [33, 56, 55]) {
  return tex(canvas(512, 512, (g, w, h) => {
    const [hu, s, l] = base;
    g.fillStyle = `hsl(${hu} ${s}% ${l}%)`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `hsla(${hu - 4} ${s}% ${l + rr(-15, 9)}% / ${rr(0.08, 0.35)})`;
      g.lineWidth = rr(0.5, 2.6);
      const y = rnd() * h;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + rr(-14, 14), w * 0.7, y + rr(-14, 14), w, y); g.stroke();
    }
  }), rx, ry);
}

/** The cushion with interlocking cubes. */
export function cubes() {
  return tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, w, h);
    const cols = ['#5f8f96', '#c9a63c', '#44606e', '#9fb9a4'];
    const R = 26, dx = R * Math.sqrt(3), dy = R * 1.5;
    for (let r = -1; r < 8; r++) for (let c = -1; c < 7; c++) {
      const cx = c * dx + (r % 2 ? dx / 2 : 0), cy = r * dy;
      g.strokeStyle = cols[(r * 3 + c * 5 + 40) % 4]; g.lineWidth = 6;
      g.beginPath();
      for (let k = 0; k < 6; k++) g.lineTo(cx + R * 0.82 * Math.sin((k * Math.PI) / 3), cy + R * 0.82 * Math.cos((k * Math.PI) / 3));
      g.closePath(); g.stroke();
    }
  }), 1, 1);
}

export function checks() {
  const cols = ['#e2cfa4', '#3a2a24', '#8c7f6c', '#151515', '#5b3a30'];
  return tex(canvas(128, 128, (g) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = cols[(i * 3 + j * 2 + (rnd() * 2 | 0)) % 5]; g.fillRect(i * 16, j * 16, 16, 16); }
  }));
}

export function mesh() {
  return tex(canvas(64, 64, (g) => {
    g.fillStyle = '#b9a88a'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 4) { g.fillStyle = 'rgba(95,78,55,.4)'; g.fillRect(0, i, 64, 1.5); g.fillStyle = 'rgba(255,240,210,.18)'; g.fillRect(i, 0, 1.5, 64); }
  }), 6, 6);
}

/** Window grid for the skyline. `lit` is the share of windows with the light on. */
export function windows(kind, lit, cols = 16, rows = 32) {
  return tex(canvas(cols * 16, rows * 16, (g, w, h) => {
    g.fillStyle = '#05070b'; g.fillRect(0, 0, w, h);
    const pal = { office: ['#cfe6ff', '#eaf4ff', '#9fd4ee', '#fff2cf'], home: ['#ffcf87', '#ffe3b0', '#ffb765', '#dfeaff'], cyan: ['#4fd8e8', '#8ff0f5', '#d8fbff'] }[kind];
    for (let r = 0; r < rows; r++) {
      const floorLit = kind !== 'home' && rnd() < 0.18 ? 0.95 : lit;
      for (let c = 0; c < cols; c++) if (rnd() < floorLit) {
        g.globalAlpha = rr(0.35, 1);
        g.fillStyle = pal[(rnd() * pal.length) | 0];
        kind === 'home' ? g.fillRect(c * 16 + 4, r * 16 + 4, 8, 8) : g.fillRect(c * 16 + 1.5, r * 16 + 5, 13, 7);
      }
    }
    g.globalAlpha = 1;
  }));
}

export function label(lines, { w = 256, h = 128, bg = '#141414', fg = '#f7f3ea', font = 700, sizes = [54, 30] } = {}) {
  return tex(canvas(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    lines.forEach((t, i) => {
      g.font = `${font} ${sizes[i]}px Rubik, "Arial Hebrew", Arial, sans-serif`;
      g.fillText(t, w / 2, lines.length === 1 ? h / 2 : h * (i ? 0.75 : 0.35));
    });
  }));
}

export function puff() {
  return tex(canvas(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }), 1, 1);
}
