import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import type {VaultGlassTone} from '../../../share/theme/theme.manifest';

export interface VaultTintSwatch {
  readonly hex: string;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export function parseVaultTints(hexes: readonly string[]): readonly VaultTintSwatch[] {
  return hexes.map(hex => {
    const rgb = parseInt(hex.slice(1), 16);
    return {hex, r: (rgb >> 16) / 255, g: ((rgb >> 8) & 255) / 255, b: (rgb & 255) / 255};
  });
}

// Mix cool and warm hues at similar lightness. The existing glass diffuses them.
export const SNOW_TINTS: readonly VaultTintSwatch[] = parseVaultTints([
  '#3cbba7', '#48afd5', '#6896ee', '#a58ae6',
  '#e27da3', '#f28c65', '#edbb51', '#91be68',
]);

export function snowTintKey(id: string) {
  let key = 0;
  for (let i = 0; i < id.length; i++) key = Math.imul(key, 31) + id.charCodeAt(i) | 0;
  return key;
}

export function snowTint(key: number, seed: number, palette: readonly VaultTintSwatch[] = SNOW_TINTS) {
  const list = palette.length ? palette : SNOW_TINTS;
  const mixed = Math.imul(key ^ seed, 0x9e3779b1);
  return list[((mixed ^ mixed >>> 16) >>> 0) % list.length];
}

const TINT_PREF = 'racoon.vault.snowTint.v1';
export const DEFAULT_TINT_TRANSPARENCY = 50;

export function loadSnowTint() {
  try {
    const saved = JSON.parse(localStorage.getItem(TINT_PREF) ?? 'null');
    if (Number.isInteger(saved?.transparency) && saved.transparency >= 0 && saved.transparency <= 100 &&
        Number.isInteger(saved.seed)) {
      return {transparency: Number(saved.transparency), seed: saved.seed | 0};
    }
  } catch { /* Storage may be unavailable in a private web view. */ }
  return {transparency: DEFAULT_TINT_TRANSPARENCY, seed: 0};
}

export function saveSnowTint({transparency, seed}: {transparency: number; seed: number}) {
  // Persist only appearance preferences, never item IDs or vault contents.
  try { localStorage.setItem(TINT_PREF, JSON.stringify({transparency, seed})); } catch { /* session only */ }
}

// 松间雪 · 密码库。折射和磨砂只采样背景 SVG，边缘光独立于卡面透明度。
export const SNOW_CARD = {
  blur: 111, bend: 154, tint: 98, rim: 800, width: 1, angle: 94,
  backgroundColor: '#ffffff', transparency: 37, hoverTransparency: 0,
  radius: 14, sheen: 100, shadow: 0, border: 68, showBackground: true, sampleSnow: true,
} as const;

// Same directional lighting as the tuner. Compute once at 2x per distinct card
// height. The specular band is measured from the edge, not capped at the radius.
function edgeLight(w: number, h: number, tone: VaultGlassTone = 'light') {
  const {radius: r, angle, width, rim} = SNOW_CARD;
  const isDark = tone === 'dark';
  const effectiveRim = isDark ? rim * .36 : rim;
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext('2d')!;
  const frame = ctx.createImageData(canvas.width, canvas.height);
  const theta = angle * Math.PI / 180;
  const lx = Math.sin(theta), ly = -Math.cos(theta);
  const hardness = Math.min(2.5, .48 + width * .035);
  for (let iy = 0; iy < canvas.height; iy++) {
    const y = (iy + .5) / 2 - h / 2;
    const ey = h / 2 - Math.abs(y), gy = Math.max(0, r - ey);
    // Only the two side strips can contribute outside the rounded corners.
    const strip = ey < r ? canvas.width : Math.ceil(width * 2);
    for (let ix = 0; ix < canvas.width; ix++) {
      if (ix === strip) ix = canvas.width - strip;
      const x = (ix + .5) / 2 - w / 2;
      const ex = w / 2 - Math.abs(x), gx = Math.max(0, r - ex);
      if (Math.min(ex, ey) >= Math.max(r, width)) continue;
      const len = Math.sqrt(gx * gx + gy * gy);
      const d = len ? r - len : Math.min(ex, ey);
      if (d < 0 || d >= width) continue;
      const px = 2 * x / w, py = 2 * y / h;
      const dot = (px * lx + py * ly) / Math.sqrt(.08 + px * px + py * py);
      const normal = len ? (Math.sign(x) * gx * lx + Math.sign(y) * gy * ly) / len : dot;
      const incidence = dot + (normal - dot) * Math.min(1, len / r);
      const band = (1 - d / width) ** 2, line = Math.max(0, 1 - d / hardness) ** 2;
      const lit = Math.max(0, incidence), shade = Math.max(0, -incidence);
      const glint = band * (.035 + .44 * lit ** 2) + line * (.22 + 1.85 * lit);
      const shadow = band * .135 * shade ** 2 + line * .24 * shade;
      const exposure = glint - shadow;
      const k = (iy * canvas.width + ix) * 4;
      if (isDark) {
        frame.data[k] = exposure >= 0 ? 228 : 4;
        frame.data[k + 1] = exposure >= 0 ? 238 : 8;
        frame.data[k + 2] = exposure >= 0 ? 255 : 14;
      } else {
        frame.data[k] = exposure >= 0 ? 255 : 22;
        frame.data[k + 1] = exposure >= 0 ? 255 : 63;
        frame.data[k + 2] = exposure >= 0 ? 255 : 76;
      }
      frame.data[k + 3] = 255 * (1 - Math.exp(-effectiveRim / 200 * Math.abs(exposure)));
    }
  }
  ctx.putImageData(frame, 0, 0);
  return canvas;
}

// Only blank, fixed-style panes survive a route change. Never cache item
// text, IDs, positions, foreground tiles or a reference to a glass scene.
const paneCache = new Map<string, HTMLCanvasElement>();
const MAX_PANES = 36;

export function snowCardGlass(
  scene: LiquidGlassScene,
  cardWidth: number,
  seam: number,
  tone: VaultGlassTone = 'light',
  faceColor?: string,
) {
  const lights = new Map<number, HTMLCanvasElement>();
  const hoverImages = new Map<number, string>();
  const s = SNOW_CARD;
  const isDark = tone === 'dark';
  const bg = faceColor || (isDark ? '#141922' : s.backgroundColor);
  // Keep small labels legible even over the brightest star or darkest tree.
  // The default snow scene has its own calibrated white frost.
  const transmission = isDark ? .16 : faceColor ? .18 : s.transparency / 100;
  // Only the solid, tinted layer belongs to the DOM glass scene. The separate
  // backdrop and rim passes have their own ranges and don't change other scenes.
  scene.color(bg);
  // The default frost adds blue-grey light. A custom surface already carries
  // its own pigment, including the warm tones of the light palettes.
  scene.set({tint: isDark || faceColor ? 0 : s.tint, rim: 0, width: s.width, angle: s.angle});
  const width = cardWidth - seam * 2;
  const cap = s.radius + 1;
  let source: HTMLCanvasElement | undefined;

  function light(height: number) {
    if (!lights.has(height)) lights.set(height, edgeLight(width, height - seam * 2, tone));
    return lights.get(height)!;
  }

  function hoverLight(height: number) {
    if (!hoverImages.has(height)) hoverImages.set(height, 'url(' + light(height).toDataURL() + ')');
    return hoverImages.get(height)!;
  }

  function face(height: number) {
    const key = `${tone}:${bg}:${cardWidth}:${seam}:${height}`;
    const cached = paneCache.get(key);
    if (cached) return cached;
    source ??= scene.solidPane(width, cap * 2 + 1, s.radius);
    const canvas = document.createElement('canvas');
    canvas.width = cardWidth * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d')!;
    const h = height - seam * 2;
    ctx.scale(2, 2);
    ctx.translate(seam, seam);
    ctx.beginPath();
    ctx.roundRect(0, 0, width, h, s.radius);
    ctx.shadowColor = isDark
      ? 'rgba(0,0,0,0.42)'
      : 'rgba(22,60,75,' + (80 / 255 * s.shadow / 100) + ')';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = isDark
      ? 'rgba(255,255,255,0.10)'
      : 'rgba(25,62,72,' + (38 / 255 * s.border / 100) + ')';
    ctx.stroke();
    ctx.clip();
    ctx.drawImage(source, 0, 0, source.width, cap * 2, 0, 0, width, cap);
    ctx.drawImage(source, 0, cap * 2, source.width, 2, 0, cap, width, h - cap * 2);
    ctx.drawImage(source, 0, (cap + 1) * 2, source.width, cap * 2, 0, h - cap, width, cap);
    const gradient = ctx.createLinearGradient(0, 0, width, h);
    if (isDark) {
      gradient.addColorStop(0, 'rgba(255,255,255,0.075)');
      gradient.addColorStop(.46, 'rgba(255,255,255,0.015)');
      gradient.addColorStop(1, 'rgba(0,0,0,0.14)');
    } else {
      gradient.addColorStop(0, '#ffffffbd');
      gradient.addColorStop(.48, '#ffffff59');
      gradient.addColorStop(1, '#e4f4f418');
    }
    ctx.globalAlpha = s.sheen / 100;
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1 - transmission;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(light(height), 0, 0, width, h);
    if (paneCache.size >= MAX_PANES) paneCache.delete(paneCache.keys().next().value!);
    paneCache.set(key, canvas);
    return canvas;
  }
  return {face, hoverLight, backgroundColor: bg, transmission};
}
