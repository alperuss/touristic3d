/**
 * One text atlas for all shop signs of a region: generic shop words in the local script, drawn white on black by the system fonts.
 * Upper half: 16 horizontal cells (512 x 64). Lower half: 16 vertical cells (64 x 512), stacked characters for CJK, turned text elsewhere.
 */
import * as THREE from 'three';

export const CELLS_H = 16;
const FONTS = ['600 44px "Avenir Next","Segoe UI","Noto Sans",system-ui,sans-serif', '700 44px Georgia,"Noto Serif","Times New Roman",serif', '800 42px "Trebuchet MS","DejaVu Sans","Noto Sans",sans-serif', '600 46px "Noto Sans",system-ui,sans-serif'];
export const isCjk = (w: string) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w);

export interface SignAtlas { texture: THREE.Texture; aspect: Float32Array /* 32: text length / text height of each cell */; words: number }
export function makeAtlas(words: string[], lang?: string): SignAtlas {
  const c = document.createElement('canvas'); c.width = c.height = 1024; if (lang) c.lang = lang; const g = c.getContext('2d')!, aspect = new Float32Array(32).fill(4), list = words.length ? words : ['SHOP']; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (let i = 0; i < 16; i++) {
    const w = list[i % list.length], f = FONTS[(i * 7 + (i >= list.length ? 1 : 0)) % FONTS.length], cjk = isCjk(w);
    g.save(); g.beginPath(); g.rect((i % 2) * 512, (i >> 1) * 64, 512, 64); g.clip(); g.font = f; let tw = g.measureText(w).width; const k = Math.min(1, 490 / tw); g.translate((i % 2) * 512 + 256, (i >> 1) * 64 + 34); g.scale(k, 1); g.fillText(w, 0, 0); g.restore(); tw *= k; aspect[i] = Math.max(0.6, tw / 48);
    g.save(); g.beginPath(); g.rect(i * 64, 512, 64, 512); g.clip(); g.font = f; g.translate(i * 64 + 32, 512 + 256);
    if (cjk) { const ch = [...w], step = Math.min(56, 490 / ch.length); ch.forEach((q, j) => g.fillText(q, 0, (j - (ch.length - 1) / 2) * step)); aspect[16 + i] = Math.max(0.6, (ch.length * step) / 48); }
    else { g.rotate(Math.PI / 2); g.scale(k, 1); g.fillText(w, 0, 2); aspect[16 + i] = Math.max(0.6, tw / 48); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; return { texture: t, aspect, words: list.length };
}
