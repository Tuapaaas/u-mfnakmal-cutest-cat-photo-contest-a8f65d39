// Cutest Cat Photo Contest — u-mfnakmal-cutest-cat-photo-contest-a8f65d39
//
// An ORIGINAL procedurally-drawn illustration: a fluffy cream-white kitten
// peeking up out of a soft knitted basket in warm golden-hour light.
// No photo is used anywhere: every pixel is computed in this file with
// signed-distance shapes and a tiny PNG encoder written below (node stdlib
// only, no network, no external assets).
//
// The program writes ONE image to $MAKEFUN_OUTPUT_DIR/entry.png
// (default /output/entry.png): 1024x1024, whole PNG, at most 1 MiB.

import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const W = 1024;
const H = 1024;
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const OUT_PATH = join(OUT_DIR, "entry.png");
const MAX_BYTES = 1048576;

// ---------------------------------------------------------------- helpers
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const sstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash2 = (x: number, y: number): number => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

function sdRoundBox(
  px: number, py: number,
  cx: number, cy: number,
  hw: number, hh: number, r: number,
): number {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdTriangle(
  px: number, py: number,
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
): number {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;
  const pq0x = v0x - clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1) * e0x;
  const pq0y = v0y - clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1) * e0y;
  const pq1x = v1x - clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1) * e1x;
  const pq1y = v1y - clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1) * e1y;
  const pq2x = v2x - clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1) * e2x;
  const pq2y = v2y - clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1) * e2y;
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;
  const d = Math.sqrt(Math.min(d0, d1, d2));
  const s = (e0x * e2y - e0y * e2x) >= 0 ? 1 : -1;
  const cross = (v0x * e0y - v0y * e0x) * s >= 0 && (v1x * e1y - v1y * e1x) * s >= 0 && (v2x * e2y - v2y * e2x) * s >= 0;
  return cross ? -d : d;
}

function sdSegment(
  px: number, py: number,
  ax: number, ay: number, bx: number, by: number,
): { d: number; t: number } {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
  const dx = wx - t * vx, dy = wy - t * vy;
  return { d: Math.sqrt(dx * dx + dy * dy), t };
}

// ------------------------------------------------------------------ scene
// Fixed bokeh circles: [x, y, radius, alpha]
const BOKEH: Array<[number, number, number, number]> = [
  [150, 180, 72, 0.14],
  [880, 140, 56, 0.12],
  [924, 430, 82, 0.13],
  [88, 470, 46, 0.12],
  [762, 88, 38, 0.12],
  [298, 108, 30, 0.10],
  [648, 168, 26, 0.10],
  [60, 250, 34, 0.09],
  [180, 560, 40, 0.10],
  [860, 560, 34, 0.09],
];
// Dust motes, deterministic from a hash.
const MOTES: Array<[number, number, number, number]> = [];
for (let i = 0; i < 16; i++) {
  MOTES.push([
    40 + hash2(i * 3.7, 1.1) * 944,
    30 + hash2(i * 9.1, 4.7) * 560,
    1.6 + hash2(i * 5.3, 8.9) * 2.4,
    0.30 + hash2(i * 7.7, 2.3) * 0.30,
  ]);
}

// Head transform: centre (512, 452), tilted a touch.
const HCX = 512;
const HCY = 452;
const TILT = -0.085; // radians
const COS_T = Math.cos(TILT);
const SIN_T = Math.sin(TILT);

const rgb = new Uint8Array(W * H * 3);

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    // ---- background: pastel peach gradient + golden-hour glow (top right)
    const t = y / H;
    let r = lerp(255, 255, t);
    let g = lerp(224, 205, t);
    let b = lerp(176, 163, t);
    const gx = (x - 820) / 520;
    const gy = (y - 140) / 520;
    const glow = Math.exp(-(gx * gx + gy * gy) * 1.4) * 0.5;
    r = lerp(r, 255, glow * 0.55);
    g = lerp(g, 192, glow * 0.55);
    b = lerp(b, 112, glow * 0.55);

    // ---- soft bokeh circles
    for (let i = 0; i < BOKEH.length; i++) {
      const bk = BOKEH[i];
      const dx = x - bk[0], dy = y - bk[1];
      const q = Math.sqrt(dx * dx + dy * dy) / bk[2];
      if (q < 1.15) {
        const m = sstep(1.05, 0.55, q) * bk[3];
        r = lerp(r, 255, m);
        g = lerp(g, 242, m);
        b = lerp(b, 216, m);
      }
    }
    // ---- dust motes
    for (let i = 0; i < MOTES.length; i++) {
      const mo = MOTES[i];
      const dx = x - mo[0], dy = y - mo[1];
      const d2 = dx * dx + dy * dy;
      if (d2 < 49) {
        const m = sstep(7, 1.5, Math.sqrt(d2)) * mo[3];
        r = lerp(r, 255, m);
        g = lerp(g, 246, m);
        b = lerp(b, 224, m);
      }
    }

    // ---- knitted basket (bottom of frame)
    if (y >= 610 && x >= 88 && x <= 936) {
      const rimD = sdRoundBox(x, y, 512, 660, 416, 34, 28);
      const bodyD = sdRoundBox(x, y, 512, 872, 400, 216, 46);
      const rimM = sstep(2, -2, rimD);
      const bodyM = sstep(2, -2, bodyD);
      if (rimM > 0) {
        // rim: warm tan with a light top edge
        let rr = 201, gg = 154, bb = 99;
        const topEdge = sstep(648, 630, y);
        rr = lerp(rr, 228, topEdge * 0.7);
        gg = lerp(gg, 184, topEdge * 0.7);
        bb = lerp(bb, 130, topEdge * 0.7);
        const shade = 1 - 0.10 * sstep(660, 694, y);
        r = lerp(r, rr * shade, rimM);
        g = lerp(g, gg * shade, rimM);
        b = lerp(b, bb * shade, rimM);
      }
      if (bodyM > 0) {
        // knitted weave: horizontal rows + vertical stitch wobble
        const band = 0.5 + 0.5 * Math.sin(y * 0.30);
        const stitch = 0.5 + 0.5 * Math.sin(x * 0.30 + 2.2 * Math.sin(y * 0.30));
        const weave = 0.86 + 0.08 * band + 0.06 * stitch;
        const depth = 1 - 0.10 * sstep(660, 1024, y);
        const br = 176 * weave * depth;
        const bg2 = 122 * weave * depth;
        const bb2 = 69 * weave * depth;
        r = lerp(r, br, bodyM);
        g = lerp(g, bg2, bodyM);
        b = lerp(b, bb2, bodyM);
      }
    }

    // ---- kitten head group (rotated local coords)
    if (x > 60 && x < 964 && y > 60 && y < 850) {
      const dx = x - HCX;
      const dy = y - HCY;
      const hx = dx * COS_T + dy * SIN_T;
      const hy = -dx * SIN_T + dy * COS_T;

      // ears (drawn first; head circle overlaps their bases)
      let earMask = 0;
      let earR = 250, earG = 238, earB = 216;
      if (hx > -330 && hx < 330 && hy > -400 && hy < -140) {
        const eL = sdTriangle(hx, hy, -292, -178, -210, -356, -104, -212) - 16;
        const eR = sdTriangle(hx, hy, 292, -178, 210, -356, 104, -212) - 16;
        const e = Math.min(eL, eR);
        earMask = sstep(2, -2, e);
        // inner ear (pink)
        const iL = sdTriangle(hx, hy, -258, -208, -208, -312, -146, -220) - 10;
        const iR = sdTriangle(hx, hy, 258, -208, 208, -312, 146, -220) - 10;
        const inner = sstep(2, -2, Math.min(iL, iR));
        if (inner > 0) {
          earR = lerp(earR, 246, inner);
          earG = lerp(earG, 184, inner);
          earB = lerp(earB, 166, inner);
        }
        if (earMask > 0) {
          r = lerp(r, earR, earMask);
          g = lerp(g, earG, earMask);
          b = lerp(b, earB, earMask);
        }
      }

      // head fur: fluffy ellipse, radius wobbles with angle
      const ang = Math.atan2(hy, hx);
      const fluff =
        1 +
        0.020 * Math.sin(ang * 17 + 1.3) +
        0.013 * Math.sin(ang * 29 + 3.9) +
        0.009 * Math.sin(ang * 11 + 0.5);
      const rx = 348 * fluff;
      const ry = 322 * fluff;
      const q = (hx * hx) / (rx * rx) + (hy * hy) / (ry * ry);
      if (q < 1.08) {
        const furM = sstep(1.0, 0.985, q);
        if (furM > 0) {
          let fr = 255, fg = 247, fb = 234;
          // warm light from the right, soft shade at the bottom
          const warm = sstep(-0.6, 0.9, hx / 348);
          fr = lerp(fr, 255, warm * 0.14);
          fg = lerp(fg, 232, warm * 0.14);
          fb = lerp(fb, 198, warm * 0.14);
          const shadeB = sstep(0.35, 0.95, hy / 322);
          fr = lerp(fr, 244, shadeB * 0.35);
          fg = lerp(fg, 228, shadeB * 0.35);
          fb = lerp(fb, 200, shadeB * 0.35);
          // faint fur speckle
          const sp = (hash2(x, y) - 0.5) * 0.045;
          fr *= 1 + sp; fg *= 1 + sp; fb *= 1 + sp;
          r = lerp(r, fr, furM);
          g = lerp(g, fg, furM);
          b = lerp(b, fb, furM);
        }

        if (q < 0.985) {
          // ---- eyes: huge round amber eyes with catchlights
          for (let s = -1; s <= 1; s += 2) {
            const ex = hx - s * 122;
            const ey = hy + 35;
            if (Math.abs(ex) < 96 && Math.abs(ey) < 96) {
              const d = Math.sqrt(ex * ex + ey * ey);
              if (d < 88) {
                // dark rim
                let er = 74, eg = 46, eb = 26;
                const rimM = sstep(88, 80, d);
                // iris: amber, lighter toward the top-centre
                const irisM = sstep(76, 70, d);
                const irisT = clamp(0.5 - ey / 140, 0, 1);
                let ir = lerp(196, 244, irisT);
                let ig = lerp(116, 184, irisT);
                let ib = lerp(20, 80, irisT);
                // radial amber darkening toward the iris edge
                const edge = sstep(0.55, 1.0, d / 74);
                ir = lerp(ir, 168, edge * 0.55);
                ig = lerp(ig, 96, edge * 0.55);
                ib = lerp(ib, 16, edge * 0.55);
                // pupil
                const pupM = sstep(34, 29, d);
                // catchlights
                const c1x = ex + 22, c1y = ey + 26;
                const c1 = sstep(19, 13, Math.sqrt(c1x * c1x + c1y * c1y));
                const c2x = ex - 20, c2y = ey - 20;
                const c2 = sstep(9, 6, Math.sqrt(c2x * c2x + c2y * c2y));
                let cr = lerp(er, ir, irisM);
                let cg = lerp(eg, ig, irisM);
                let cb = lerp(eb, ib, irisM);
                cr = lerp(cr, 36, pupM);
                cg = lerp(cg, 18, pupM);
                cb = lerp(cb, 8, pupM);
                const light = Math.max(c1, c2);
                cr = lerp(cr, 255, light);
                cg = lerp(cg, 255, light);
                cb = lerp(cb, 255, light);
                const m = Math.max(rimM, irisM);
                r = lerp(r, cr, m);
                g = lerp(g, cg, m);
                b = lerp(b, cb, m);
              }
            }
          }

          // ---- blush
          for (let s = -1; s <= 1; s += 2) {
            const bx = hx - s * 208;
            const by = hy - 108;
            const bq = (bx * bx) / (70 * 70) + (by * by) / (38 * 38);
            if (bq < 1.2) {
              const m = sstep(1.1, 0.7, bq) * 0.48;
              r = lerp(r, 247, m);
              g = lerp(g, 178, m);
              b = lerp(b, 168, m);
            }
          }

          // ---- nose: tiny pink rounded triangle
          if (hx > -50 && hx < 50 && hy > 60 && hy < 140) {
            const nD = sdTriangle(hx, hy, -36, 78, 36, 78, 0, 128) - 8;
            const nM = sstep(2, -2, nD);
            if (nM > 0) {
              let nr = 238, ng = 125, nb = 146;
              // glossy highlight on the nose
              const hx2 = hx + 12, hy2 = hy - 92;
              const hl = sstep(11, 5, Math.sqrt(hx2 * hx2 + hy2 * hy2)) * 0.5;
              nr = lerp(nr, 255, hl);
              ng = lerp(ng, 205, hl);
              nb = lerp(nb, 205, hl);
              r = lerp(r, nr, nM);
              g = lerp(g, ng, nM);
              b = lerp(b, nb, nM);
            }
          }

          // ---- mouth: two little arcs + philtrum
          if (hx > -80 && hx < 80 && hy > 110 && hy < 185) {
            for (let s = -1; s <= 1; s += 2) {
              const mcx = s * 33, mcy = 132;
              const mdx = hx - mcx, mdy = hy - mcy;
              const md = Math.sqrt(mdx * mdx + mdy * mdy);
              const ma = Math.atan2(mdy, mdx);
              const inArc = ma > 0.15 * Math.PI && ma < 0.85 * Math.PI;
              const arcD = inArc ? Math.abs(md - 30) : Math.min(
                Math.hypot(mdx - 30 * Math.cos(0.15 * Math.PI), mdy - 30 * Math.sin(0.15 * Math.PI)),
                Math.hypot(mdx - 30 * Math.cos(0.85 * Math.PI), mdy - 30 * Math.sin(0.85 * Math.PI)),
              );
              const mM = sstep(3.2, 1.4, arcD) * 0.9;
              r = lerp(r, 120, mM);
              g = lerp(g, 80, mM);
              b = lerp(b, 60, mM);
            }
            const phD = sdRoundBox(hx, hy, 0, 153, 4, 13, 3);
            const phM = sstep(2, -2, phD) * 0.9;
            r = lerp(r, 120, phM);
            g = lerp(g, 80, phM);
            b = lerp(b, 60, phM);
          }

          // ---- whiskers: three fine lines each side, fading at the tips
          const whiskers: Array<[number, number, number, number]> = [
            [-262, 40, -452, -8],
            [-268, 92, -458, 88],
            [-258, 142, -440, 178],
            [262, 40, 452, -8],
            [268, 92, 458, 88],
            [258, 142, 440, 178],
          ];
          for (let i = 0; i < whiskers.length; i++) {
            const w = whiskers[i];
            if (hx > Math.min(w[0], w[2]) - 8 && hx < Math.max(w[0], w[2]) + 8 &&
                hy > Math.min(w[1], w[3]) - 8 && hy < Math.max(w[1], w[3]) + 8) {
              const seg = sdSegment(hx, hy, w[0], w[1], w[2], w[3]);
              const fade = 1 - sstep(0.72, 1.0, seg.t);
              const wM = sstep(3.4, 1.6, seg.d) * 0.8 * fade;
              r = lerp(r, 232, wM);
              g = lerp(g, 216, wM);
              b = lerp(b, 196, wM);
            }
          }

        }

        // ---- dusty-rose bow on the kitten's left ear (viewer's right)
        // (outside the face gate: it sits on the ear, past the head edge)
        if (hx > 120 && hx < 360 && hy > -380 && hy < -160) {
            const bx = hx - 222;
            const by = hy + 262;
            const ca = Math.cos(0.35), sa = Math.sin(0.35);
            const lx = bx * ca + by * sa;
            const ly = -bx * sa + by * ca;
            // loops: plump rounded ellipses
            const loopL = (lx + 44) * (lx + 44) / (52 * 52) + ly * ly / (34 * 34);
            const loopR = (lx - 44) * (lx - 44) / (52 * 52) + ly * ly / (34 * 34);
            const loopM = Math.max(sstep(1.0, 0.85, loopL), sstep(1.0, 0.85, loopR));
            if (loopM > 0) {
              let br2 = 216, bg2 = 138, bb2 = 148;
              const hl2 = sstep(0.9, 0.3, loopL) * 0.35;
              br2 = lerp(br2, 240, hl2);
              bg2 = lerp(bg2, 178, hl2);
              bb2 = lerp(bb2, 182, hl2);
              r = lerp(r, br2, loopM);
              g = lerp(g, bg2, loopM);
              b = lerp(b, bb2, loopM);
            }
            // tails
            const tL = sdTriangle(lx, ly, -18, 12, -52, 62, 0, 56) - 5;
            const tR = sdTriangle(lx, ly, 18, 12, 52, 62, 0, 56) - 5;
            const tailM = sstep(2, -2, Math.min(tL, tR));
            if (tailM > 0) {
              r = lerp(r, 200, tailM);
              g = lerp(g, 120, tailM);
              b = lerp(b, 132, tailM);
            }
            // knot
            const kd = Math.sqrt(lx * lx + ly * ly);
            const knotM = sstep(24, 20, kd);
            if (knotM > 0) {
              r = lerp(r, 200, knotM);
              g = lerp(g, 120, knotM);
              b = lerp(b, 132, knotM);
            }
          }
      }
    }

    // ---- front paws resting on the basket rim
    for (let s = -1; s <= 1; s += 2) {
      const pcx = 512 + s * 172;
      const pdx = x - pcx, pdy = y - 722;
      const pq = (pdx * pdx) / (96 * 96) + (pdy * pdy) / (68 * 68);
      if (pq < 1.1) {
        const pM = sstep(1.0, 0.92, pq);
        if (pM > 0) {
          let pr = 255, pg = 247, pb = 234;
          const psh = sstep(0.1, 0.9, pdy / 68);
          pr = lerp(pr, 240, psh * 0.4);
          pg = lerp(pg, 222, psh * 0.4);
          pb = lerp(pb, 192, psh * 0.4);
          r = lerp(r, pr, pM);
          g = lerp(g, pg, pM);
          b = lerp(b, pb, pM);
          // toe lines
          for (let tt = -1; tt <= 1; tt += 2) {
            const td = sdRoundBox(x, y, pcx + tt * 30, 722, 3, 18, 2.5);
            const tM = sstep(2, -2, td) * 0.75;
            r = lerp(r, 217, tM);
            g = lerp(g, 195, tM);
            b = lerp(b, 163, tM);
          }
        }
      }
    }

    // ---- gentle vignette (keeps the cat the clear subject)
    const vx = (x - 512) / 512;
    const vy = (y - 512) / 512;
    const vr = Math.sqrt(vx * vx + vy * vy);
    const vig = 1 - 0.09 * sstep(0.62, 1.05, vr);
    r *= vig; g *= vig; b *= vig;

    const idx = (y * W + x) * 3;
    rgb[idx] = clamp(Math.round(r), 0, 255);
    rgb[idx + 1] = clamp(Math.round(g), 0, 255);
    rgb[idx + 2] = clamp(Math.round(b), 0, 255);
  }
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0; // filter: none
  raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type RGB
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk("IHDR", ihdr),
  pngChunk("IDAT", deflateSync(raw, { level: 9 })),
  pngChunk("IEND", Buffer.alloc(0)),
]);

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_PATH, png);

// ---------------------------------------------------------------- gate check
const st = statSync(OUT_PATH);
const head = readFileSync(OUT_PATH).subarray(0, 32);
const wOut = head.readUInt32BE(16);
const hOut = head.readUInt32BE(20);
console.log(`Wrote ${OUT_PATH}: ${st.size} bytes, ${wOut}x${hOut}`);
if (st.size > MAX_BYTES) {
  console.error(`FAIL: entry.png is ${st.size} bytes, over the 1 MiB gate`);
  process.exit(1);
}
if (wOut > 1024 || hOut > 1024) {
  console.error(`FAIL: entry.png is ${wOut}x${hOut}, over the 1024x1024 gate`);
  process.exit(1);
}
console.log("Gate OK: entry.png is a whole PNG within size and dimension limits.");
