// Abandoned Town: a big dead city at night. Everything is made with code.
// The random numbers always come out the same, so every headset gets the same town.
import * as THREE from 'three';

const HALF = 40;
let seed = 7;
const R = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * R(), pick = a => a[Math.floor(R() * a.length)];

/* ---------- where everything stands (whole meters) ---------- */
const COLS = [[-37, -25], [-19, -5], [5, 19], [25, 37]];
const BLOCKS = [
  ['tower', 'shops', 'tower', 'lot'],
  ['shops', 'tower', 'ruin', 'tower'],
  ['ruin', 'park', 'tower', 'shops'],
  ['lot', 'tower', 'shops', 'ruin'],
];
const CARS = [[-4, 12, 0], [2, -17, 0], [0, 25, 1], [-4, -29, 0], [12, -4, 1], [-18, 1, 1], [20, 9, 0], [22, -14, 0], [-24, 14, 0], [-21, -11, 0], [29, 2, 1], [-34, -4, 1], [-3, 32, 0], [8, 20, 1], [-14, -22, 1], [20, 28, 0], [-23, -32, 0]];
const BARRIERS = [[-5, -21, -1, -20], [1, 17, 5, 18], [15, 1, 16, 5], [-23, 3, -19, 4], [-10, -5, -9, -1], [21, -24, 25, -23]];
const BUS = [26, -4, 35, -1];
const BARRELS = [[4, 7], [-5, -10], [19, -2], [-20, 20], [9, 9], [-13, 11]];
const LAMPS = [[4.2, 9, 1], [-4.2, -8, 1], [4.2, -25, 0], [-4.2, 22, 1], [16, 4.2, 0], [-14, -4.2, 1], [24.2, 16, 1], [-24.2, -18, 0], [24.2, -30, 1], [-24.2, 30, 1]];

/* ---------- pictures ---------- */
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function dirt(g, w, h, n, dark = .16) { for (let i = 0; i < n; i++) { const x = R() * w, y = R() * h, r = between(8, 70); const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${R() < .75 ? '8,10,12' : '190,190,170'},${R() * dark})`); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); } }
function crack(g, x, y, len, col = 'rgba(5,6,8,.7)') { g.strokeStyle = col; g.lineWidth = between(1, 2.6); g.beginPath(); g.moveTo(x, y); let a = R() * 6.3; for (let i = 0; i < len; i++) { a += between(-.7, .7); x += Math.cos(a) * 12; y += Math.sin(a) * 12; g.lineTo(x, y); } g.stroke(); }
// a window hole with pieces of glass still stuck in the frame
function smashed(g, x, y, w, h) {
  const k = g.createLinearGradient(0, y, 0, y + h); k.addColorStop(0, '#030507'); k.addColorStop(1, '#0d1519'); g.fillStyle = k; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const n = 13, pts = []; for (let i = 0; i < n; i++) { const t = i / n * 4, s = Math.floor(t), f = t - s; pts.push(s === 0 ? [x + f * w, y, 0, 1] : s === 1 ? [x + w, y + f * h, -1, 0] : s === 2 ? [x + w - f * w, y + h, 0, -1] : [x, y + h - f * h, 1, 0]); }
  pts.forEach(([px, py, dx, dy], i) => {
    if (R() < .2) return; const q = pts[(i + 1) % n], d = between(.12, .5) * Math.min(w, h), mx = (px + q[0]) / 2 + dx * d + between(-6, 6), my = (py + q[1]) / 2 + dy * d + between(-6, 6);
    g.fillStyle = `rgba(${pick(['150,196,205', '176,214,220', '110,150,165'])},${between(.45, .85)})`; g.beginPath(); g.moveTo(px, py); g.lineTo(q[0], q[1]); g.lineTo(mx, my); g.fill(); g.strokeStyle = 'rgba(225,245,250,.75)'; g.lineWidth = 1.2; g.stroke();
  });
  g.restore();
}
function boarded(g, x, y, w, h) { g.fillStyle = '#050708'; g.fillRect(x, y, w, h); for (let i = 0; i < 4; i++) { g.save(); g.translate(x + w / 2, y + h * (.14 + i * .24)); g.rotate(between(-.16, .16)); g.fillStyle = pick(['#6e5a41', '#5d4c38', '#7d684b']); g.fillRect(-w * .56, -h * .085, w * 1.12, h * .17); g.strokeStyle = '#2c231a'; g.lineWidth = 2; g.strokeRect(-w * .56, -h * .085, w * 1.12, h * .17); g.restore(); } }
function window_(g, x, y, w, h, kind) {
  g.fillStyle = '#1d2021'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
  if (kind === 'board') boarded(g, x, y, w, h);
  else if (kind === 'lit') { g.fillStyle = '#d9912f'; g.fillRect(x, y, w, h); g.fillStyle = '#3a200b'; g.fillRect(x, y, w * .3, h); g.fillRect(x + w * .55, y + h * .35, w * .22, h); }
  else if (kind === 'glass') { g.fillStyle = '#2a3b42'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(180,215,225,.25)'; g.beginPath(); g.moveTo(x, y + h * .6); g.lineTo(x + w * .7, y); g.lineTo(x + w, y); g.lineTo(x, y + h * .95); g.fill(); for (let i = 0; i < 4; i++) crack(g, x + w / 2, y + h / 2, 3, 'rgba(220,240,245,.7)'); }
  else { smashed(g, x, y, w, h); if (kind === 'curtain') { g.fillStyle = 'rgba(122,96,88,.8)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * .45, y); g.lineTo(x + w * .3, y + h * .5); g.lineTo(x + w * .36, y + h * .8); g.lineTo(x + w * .12, y + h * .65); g.lineTo(x, y + h * .9); g.fill(); } }
  g.strokeStyle = '#3a3f40'; g.lineWidth = 5; g.strokeRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = '#8b8d86'; g.fillRect(x - 10, y + h + 5, w + 20, 9);
  const k = g.createLinearGradient(0, y + h + 14, 0, y + h + 70); k.addColorStop(0, 'rgba(10,12,12,.55)'); k.addColorStop(1, 'rgba(10,12,12,0)'); g.fillStyle = k; g.fillRect(x, y + h + 14, w, 60);
}
// 4 windows wide (8 m), 4 floors tall (12.8 m)
const facade = (wall, brick) => tex(512, 1024, (g, w, h) => {
  g.fillStyle = wall; g.fillRect(0, 0, w, h);
  if (brick) { for (let y = 0; y < h; y += 12) for (let x = (y / 12 % 2) * 14 - 14; x < w; x += 28) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '255,220,200'},${R() * .16})`; g.fillRect(x + 1, y + 1, 26, 10); } }
  dirt(g, w, h, 90); for (let i = 0; i < 9; i++) crack(g, R() * w, R() * h, 9);
  for (let i = 0; i < 5; i++) { const x = R() * w, y = R() * h; g.fillStyle = 'rgba(70,58,50,.75)'; g.beginPath(); for (let a = 0; a < 9; a++) g.lineTo(x + Math.cos(a * .7) * between(12, 34), y + Math.sin(a * .7) * between(12, 34)); g.fill(); } // fallen plaster
  const kinds = ['smash', 'smash', 'smash', 'board', 'smash', 'curtain', 'smash', 'glass', 'smash', 'board', 'smash', 'smash', 'curtain', 'smash', 'lit', 'smash'];
  for (let i = 0; i < 16; i++) window_(g, (i % 4) * 128 + 30, Math.floor(i / 4) * 256 + 52, 68, 130, kinds[(i * 5) % 16]);
  for (let y = 0; y < 4; y++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y * 256 + 248, w, 6); }
});
// 4 shop fronts, each 4 x 4 m
const shopFronts = () => tex(1024, 256, (g, w, h) => {
  g.fillStyle = '#5b5750'; g.fillRect(0, 0, w, h); dirt(g, w, h, 60, .3);
  [['FO D', '#8c3b30'], ['P ZZA', '#2f6657'], ['TOY', '#8a6a24'], ['BO KS', '#3a4f77']].forEach(([name, col], i) => {
    const x = i * 256; g.fillStyle = '#2b2a28'; g.fillRect(x, 0, 6, h);
    g.save(); g.translate(x + 128, 38); g.rotate([0, .03, -.05, .015][i]); g.fillStyle = col; g.fillRect(-112, -24, 224, 48); g.fillStyle = '#e6dcc2'; g.font = '800 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 0, 2); g.restore();
    if (i === 2) { g.fillStyle = '#6f7473'; g.fillRect(x + 20, 76, 140, 160); g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 80; y < 236; y += 10) g.fillRect(x + 20, y, 140, 4); g.strokeStyle = '#a8c94a'; g.lineWidth = 9; g.font = '900 54px system-ui, sans-serif'; g.fillStyle = '#a8c94a'; g.textAlign = 'center'; g.fillText('RUN', x + 90, 160); } else smashed(g, x + 18, 78, 146, 128);
    g.strokeStyle = '#23211f'; g.lineWidth = 6; g.strokeRect(x + 18, 78, 146, i === 2 ? 158 : 128);
    if (i === 1) boarded(g, x + 182, 82, 56, 170); else { g.fillStyle = '#060809'; g.fillRect(x + 182, 82, 56, 174); g.fillStyle = '#4c3a2a'; g.beginPath(); g.moveTo(x + 182, 82); g.lineTo(x + 204, 92); g.lineTo(x + 204, 256); g.lineTo(x + 182, 256); g.fill(); }
  });
  dirt(g, w, h, 40, .3); const k = g.createLinearGradient(0, 180, 0, 256); k.addColorStop(0, 'rgba(0,0,0,0)'); k.addColorStop(1, 'rgba(8,10,8,.7)'); g.fillStyle = k; g.fillRect(0, 180, w, 76);
});

/* ---------- building meshes out of many pieces, so the headset draws them in one go ---------- */
class Pieces {
  constructor() { this.p = []; this.u = []; this.c = []; this.i = []; this.m = null; }
  quad(a, b, c, d, u0, v0, u1, v1, lo, hi = lo) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.c.push(...lo, ...lo, ...hi, ...hi); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  // any box: middle, size, color, turn
  box(x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    M.compose(pv.set(x, y, z), pq.setFromEuler(pe.set(rx, ry, rz, 'YXZ')), ps.set(sx, sy, sz)); if (this.m) M.premultiply(this.m);
    col.setHex(color);
    for (const [n, f] of FACES) { nv.set(...n).transformDirection(M); const s = .3 + .75 * Math.max(0, nv.dot(MOON)); const q = f.map(k => pv.set(...k).multiplyScalar(.5).applyMatrix4(M).toArray()); this.quad(...q, 0, 0, 1, 1, [col.r * s * .85, col.g * s * .95, col.b * s * 1.1]); }
  }
  build(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return new THREE.Mesh(g, mat); }
}
const M = new THREE.Matrix4(), pv = new THREE.Vector3(), ps = new THREE.Vector3(), nv = new THREE.Vector3(), pq = new THREE.Quaternion(), pe = new THREE.Euler(), col = new THREE.Color(), MOON = new THREE.Vector3(.55, .7, .45).normalize();
const FACES = [
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
];
const SHADE = { s: .8, n: .4, e: 1, w: .5 };
const moonlit = (k, warm = 1) => [k * .74 * warm, k * .84, k];

export function buildTown() {
  seed = 7;
  const group = new THREE.Group(), walls = [];
  const styles = [facade('#7c5146', true), facade('#75797a', false), facade('#87866a', false)].map(map => ({ map, q: new Pieces() }));
  const shops = new Pieces(), props = new Pieces(), ground = new Pieces();

  // one side of a building
  const side = (q, dir, x0, z0, x1, z1, y0, y1, u0, v0, u1, v1, k, dark = .65) => {
    const s = SHADE[dir] * k, lo = moonlit(s * dark), hi = moonlit(s);
    const [a, b] = dir === 's' ? [[x0, z1], [x1, z1]] : dir === 'n' ? [[x1, z0], [x0, z0]] : dir === 'e' ? [[x1, z1], [x1, z0]] : [[x0, z0], [x0, z1]];
    q.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], u0, v0, u1, v1, lo, hi);
  };
  function building(x0, z0, x1, z1, floors, style, solid = true) {
    const top = 4 + floors * 3.2, st = styles[style], k = between(.85, 1.1);
    for (const d of 'snew') {
      const w = d === 's' || d === 'n' ? x1 - x0 : z1 - z0, cells = Math.max(1, Math.round(w / 2)), off = Math.floor(R() * 4) / 4, up = Math.floor(R() * 4) / 4, units = Math.max(1, Math.round(w / 4)), so = Math.floor(R() * 4) / 4;
      side(shops, d, x0, z0, x1, z1, 0, 4, so, 0, so + units / 4, 1, k);
      side(st.q, d, x0, z0, x1, z1, 4, top, off, up, off + cells / 4, up + floors / 4, k, .85);
    }
    props.quad([x0, top, z1], [x1, top, z1], [x1, top, z0], [x0, top, z0], 0, 0, 1, 1, moonlit(.09));
    const wall = [0x7c5146, 0x75797a, 0x87866a][style], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    props.box(cx, 4, cz, x1 - x0 + .3, .22, z1 - z0 + .3, 0x55524c); // ledge over the shops
    // a crumbled roof edge
    for (let i = 0; i < 16; i++) { const e = Math.floor(R() * 4), t = R(), h = between(.3, 1.6), x = e < 2 ? x0 + t * (x1 - x0) : e === 2 ? x0 + .2 : x1 - .2, z = e >= 2 ? z0 + t * (z1 - z0) : e === 0 ? z0 + .2 : z1 - .2; props.box(x, top + h / 2 - .1, z, between(.4, 1.9), h, between(.3, .5), wall, between(-.12, .12), e < 2 ? 0 : 1.57, between(-.25, .25)); }
    if (R() < .5) { props.box(cx, top + .9, cz, 1.8, 1.8, 1.8, 0x4a4540); props.box(cx + 1.5, top + 1.6, cz, .08, 3.2, .08, 0x2a2a2a, .1, 0, .18); }
    if (solid) walls.push([x0, z0, x1, z1, top, 0]);
    return top;
  }
  function fireEscape(x, z0, dir, floors) { // on a wall that faces a street
    for (let f = 0; f < floors; f++) { const y = 4.3 + f * 3.2; props.box(x + dir * .5, y, z0, 1, .08, 2.6, 0x2b2320); props.box(x + dir * .98, y + .95, z0, .05, .06, 2.6, 0x4a3328); for (let i = 0; i < 6; i++) props.box(x + dir * .98, y + .48, z0 - 1.25 + i * .5, .035, .95, .035, 0x4a3328); if (f) props.box(x + dir * .5, y - 1.6, z0, .5, .06, 3.9, 0x3a2a22, .95); }
  }
  const rubble = (x, z, r, n, wall = 0x6a625a) => { for (let i = 0; i < n; i++) { const a = R() * 6.3, d = Math.sqrt(R()) * r, s = between(.12, .55) * (1.2 - d / r * .7); props.box(x + Math.cos(a) * d, s * .25 + (1 - d / r) * .12, z + Math.sin(a) * d, s * 1.5, s * .7, s, pick([wall, 0x59544d, 0x474440, 0x77695c]), R() * 2, R() * 6, R()); } };
  function tree(x, z) { // dead
    const limb = (x, y, z, len, w, rx, rz, n) => { const up = new THREE.Vector3(0, len, 0).applyEuler(new THREE.Euler(rx, 0, rz, 'YXZ')); props.box(x + up.x / 2, y + up.y / 2, z + up.z / 2, w, len, w, 0x3b3129, rx, 0, rz); if (n) for (let i = 0; i < 3; i++) limb(x + up.x * between(.7, 1), y + up.y * between(.7, 1), z + up.z * between(.7, 1), len * .62, w * .58, rx + between(-.85, .85), rz + between(-.85, .85), n - 1); };
    limb(x, 0, z, 2.6, .32, between(-.1, .1), between(-.1, .1), 3); walls.push([Math.floor(x), Math.floor(z), Math.floor(x) + 1, Math.floor(z) + 1, 2.4, 0]);
  }
  function car(x, z, across) {
    const w = across ? 4 : 2, d = across ? 2 : 4; walls.push([x, z, x + w, z + d, 1.35, 0]);
    const c = pick([0x6b2e22, 0x3d5560, 0x6d6a5e, 0x54603f, 0x7a5a2c, 0x474b52]), burnt = R() < .25 ? 0x231d1a : c;
    props.m = new THREE.Matrix4().compose(new THREE.Vector3(x + w / 2, 0, z + d / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (across ? 1.571 : 0) + between(-.12, .12), between(-.05, .05))), new THREE.Vector3(1, 1, 1));
    props.box(0, .58, 0, 1.75, .5, 3.9, burnt); props.box(0, .95, 1.35, 1.65, .28, 1.15, burnt); props.box(0, 1.05, .25 - .5, 1.5, .5, 1.9, 0x0c1114); props.box(0, 1.34, -.25, 1.45, .09, 1.6, burnt);
    for (const [px, pz] of [[-.72, .65], [.72, .65], [-.72, -1.15], [.72, -1.15]]) props.box(px, 1.08, pz, .07, .55, .1, burnt, pz > 0 ? .4 : -.3);
    for (const px of [-.8, .8]) for (const pz of [-1.25, 1.25]) if (R() < .8) props.box(px, .3, pz, .22, .6, .6, 0x111213, R(), 0, 0);
    if (R() < .5) props.box(0, 1.35, 1.25, 1.55, .05, 1.15, c, -.95); // hood up
    props.box(-.6, .68, 1.97, .3, .16, .04, 0xaeb7ae); props.box(.6, .68, 1.97, .3, .16, .04, 0x20282b); props.box(0, .5, -2, 1.7, .16, .1, 0x3d3a36);
    props.m = null; for (let i = 0; i < 9; i++) props.box(x + between(-.5, w + .5), .02, z + between(-.5, d + .5), .09, .015, .06, 0x9fc4cc, 0, R() * 6); // broken glass
  }

  /* the blocks */
  BLOCKS.forEach((row, j) => row.forEach((kind, i) => {
    const [x0, x1] = COLS[i], [z0, z1] = COLS[j], mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    ground.quad([x0 - 1.3, .05, z1 + 1.3], [x1 + 1.3, .05, z1 + 1.3], [x1 + 1.3, .05, z0 - 1.3], [x0 - 1.3, .05, z0 - 1.3], 0, 0, 5, 5, kind === 'park' ? [.2, .3, .2] : moonlit(.62));
    if (kind === 'tower') {
      const s = Math.floor(R() * 3), a = 2 + Math.floor(R() * 3), b = 2 + Math.floor(R() * 3);
      if (R() < .5) { building(x0, z0, mx - 1, z1, a, s); building(mx + 1, z0, x1, z1, b, (s + 1) % 3); } else { building(x0, z0, x1, mz - 1, a, s); building(x0, mz + 1, x1, z1, b, (s + 2) % 3); }
      fireEscape(x0, z0 + 3, -1, Math.min(2, a)); fireEscape(x1, z1 - 3, 1, Math.min(2, b)); rubble(x0 - 1, mz + 3, 1.6, 14);
    } else if (kind === 'shops') {
      building(x0, z0, mx - 1, mz - 1, 1, Math.floor(R() * 3)); building(mx + 1, z0, x1, mz - 1, 2, Math.floor(R() * 3)); building(x0, mz + 1, x1, z1, 1, Math.floor(R() * 3)); rubble(mx, mz, 1.3, 8);
    } else if (kind === 'ruin') {
      const st = styles[0], piece = (a, b, c, d) => { const h = pick([1.6, 2.4, 3.4, 4.6, 5.6]); for (const e of 'snew') { const w = e === 's' || e === 'n' ? c - a : d - b; side(st.q, e, a, b, c, d, 0, h, 0, .02, w / 8, .02 + h / 12.8, 1, .6); } props.box((a + c) / 2, h + .06, (b + d) / 2, c - a, .16, d - b, 0x6d5148, between(-.05, .05), 0, between(-.12, .12)); walls.push([a, b, c, d, h, 0]); };
      for (let x = x0; x < x1; x += 2) if (x + 2 <= mx - 2 || x >= mx + 2) { piece(x, z0, x + 2, z0 + 1); piece(x, z1 - 1, x + 2, z1); }
      for (let z = z0 + 1; z < z1 - 1; z += 2) if (z + 2 <= mz - 2 || z >= mz + 2) { piece(x0, z, x0 + 1, z + 2); piece(x1 - 1, z, x1, z + 2); }
      piece(mx - 4, mz - 1, mx - 2, mz); piece(mx + 2, mz, mx + 4, mz + 1);
      for (let k = 0; k < 5; k++) rubble(mx + between(-4, 4), mz + between(-4, 4), 1.5, 14, 0x7c5146);
      for (let k = 0; k < 4; k++) props.box(mx + between(-3, 3), between(.5, 1.6), mz + between(-3, 3), .2, .2, between(3, 5), 0x43342a, between(-.5, .5), R() * 6);
    } else if (kind === 'lot') {
      car(x0 + 1, z0 + 2, 0); car(x0 + 5, z0 + 1, 0); car(x0 + 8, z0 + 7, 1); car(x0 + 2, z0 + 8, 0);
      for (let k = 0; k < 4; k++) props.box(x0 + 1 + k * 3.2, .07, mz, .12, .02, 5, 0xb9b59a);
      props.box(x1 - 1.5, 3, z0 + 1.5, .25, 6, .25, 0x3a3733); props.box(x1 - 1.5, 6, z0 + 1.7, 4.6, 2.2, .15, 0x6b3a30, 0, 0, -.14); rubble(mx, z1 - 2, 2, 16);
    } else { // park
      for (const [a, b] of [[x0 + 2, z0 + 2], [x1 - 3, z0 + 3], [x0 + 3, z1 - 3], [x1 - 2, z1 - 2], [mx + 4, mz]]) tree(a + .5, b + .5);
      walls.push([mx - 2, mz - 1, mx + 1, mz + 2, .8, 0]); props.box(mx - .5, .4, mz + .5, 3, .8, 3, 0x7a7d78); props.box(mx - .5, .82, mz + .5, 2.4, .05, 2.4, 0x16272b); props.box(mx - .5, 1.3, mz + .5, .4, 1.6, .4, 0x8a8d88, .1, 0, .12);
      props.box(x0 + 7, .5, z0 + 2, 1.8, .08, .5, 0x5e4a36); props.box(x0 + 7, .8, z0 + 1.75, 1.8, .4, .06, 0x5e4a36, -.2);
    }
  }));

  /* the streets */
  CARS.forEach(c => car(...c));
  for (const [x0, z0, x1, z1] of BARRIERS) { walls.push([x0, z0, x1, z1, 1, 0]); const wx = x1 - x0, wz = z1 - z0; props.box((x0 + x1) / 2, .22, (z0 + z1) / 2, wx, .44, wz * (wx > wz ? .8 : 1), 0x8a8a84); props.box((x0 + x1) / 2, .7, (z0 + z1) / 2, wx > wz ? wx : .35, .56, wx > wz ? .35 : wz, 0x9a9a92); for (let k = 0; k < 3; k++) props.box(wx > wz ? x0 + (k + .5) * wx / 3 : (x0 + x1) / 2, .72, wx > wz ? (z0 + z1) / 2 : z0 + (k + .5) * wz / 3, wx > wz ? .4 : .37, .3, wx > wz ? .37 : .4, 0xa8482a); }
  { const [x0, z0, x1, z1] = BUS, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = x1 - x0; walls.push([x0, z0, x1, z1, 2.9, 0]); props.box(cx, 1.05, cz, L, 1.3, 2.7, 0x9a7426, 0, 0, .012); props.box(cx, 2.05, cz, L - .3, .8, 2.55, 0x090d10); props.box(cx, 2.68, cz, L, .45, 2.7, 0x8a6722, 0, 0, .012); for (let k = 0; k < 8; k++) props.box(x0 + .3 + k * (L - .6) / 7, 2.05, cz, .14, .85, 2.68, 0x8a6722); for (const k of [1.6, L - 1.8]) props.box(x0 + k, .42, cz, .9, .85, 2.75, 0x101112); }
  for (const [x, z] of BARRELS) { walls.push([x, z, x + 1, z + 1, 1, 0]); props.box(x + .5, .45, z + .5, .62, .9, .62, 0x54362a, 0, .4); props.box(x + .5, .6, z + .5, .66, .07, .66, 0x33221b, 0, .4); }
  for (const [x, z, on] of LAMPS) { const ax = Math.abs(Math.abs(x) - 4.2) < .1 || Math.abs(x) > 24, s = ax ? -Math.sign(x) : 0, t = ax ? 0 : -Math.sign(z); props.box(x, 2.6, z, .13, 5.2, .13, 0x33383a, 0, 0, on ? 0 : .06); props.box(x + s * .6, 5.15, z + t * .6, ax ? 1.3 : .1, .09, ax ? .1 : 1.3, 0x33383a); props.box(x + s * 1.15, 5.05, z + t * 1.15, .4, .12, .4, on ? 0xffffff : 0x222222); }
  // road paint, paper and cracks of weeds
  for (let k = -38; k < 39; k += 3) { if (Math.abs(k) < 5) continue; for (const c of [0, -22, 22]) { if (R() < .75) props.box(c, .012, k, .16, .012, 1.5, 0xb0a878); if (R() < .75) props.box(k, .012, c, 1.5, .012, .16, 0xb0a878); } }
  for (let i = 0; i < 160; i++) { const s = R() < .5, x = s ? pick([0, -22, 22]) + between(-3, 3) : between(-38, 38), z = s ? between(-38, 38) : pick([0, -22, 22]) + between(-3, 3); if (R() < .6) props.box(x, .02, z, .3, .008, .22, pick([0xaaa89a, 0x8f8d82, 0x6d5f4a]), 0, R() * 6); else props.box(x, .1, z, .03, between(.12, .35), .03, 0x5a6b3a, between(-.4, .4), R(), between(-.4, .4)); }
  for (const [x, z] of [[-4, 6.5], [4, -12], [-4, -16], [18, 18], [-20, -3], [24, 22]]) rubble(x, z, 1.2, 9);
  // the wall around the town, and dead buildings behind it
  for (const s of [-1, 1]) { props.box(0, 1.5, s * (HALF + .25), HALF * 2 + 1, 3, .5, 0x6c6e69); props.box(s * (HALF + .25), 1.5, 0, .5, 3, HALF * 2 + 1, 0x6c6e69); for (let k = -38; k < 40; k += 4) { props.box(k, 1.5, s * (HALF + .1), .4, 3.3, .6, 0x5b5d59); props.box(s * (HALF + .1), 1.5, k, .6, 3.3, .4, 0x5b5d59); } }
  for (let k = -46; k < 46; k += 13) for (const s of [-1, 1]) { const w = Math.floor(between(8, 12)), d = 8, a = s > 0 ? HALF + 2 : -HALF - 2 - d; building(k, a, k + w, a + d, 2 + Math.floor(R() * 5), Math.floor(R() * 3), false); building(a, k, a + d, k + w, 2 + Math.floor(R() * 5), Math.floor(R() * 3), false); }

  /* put it together */
  const asphalt = tex(512, 512, (g, w) => { g.fillStyle = '#4a4d50'; g.fillRect(0, 0, w, w); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() < .5 ? '0,0,0' : '210,215,220'},${R() * .16})`; g.fillRect(R() * w, R() * w, 2, 2); } dirt(g, w, w, 40, .3); for (let i = 0; i < 12; i++) crack(g, R() * w, R() * w, 16); });
  const slabs = tex(256, 256, (g, w) => { g.fillStyle = '#7d7e78'; g.fillRect(0, 0, w, w); dirt(g, w, w, 30, .35); g.strokeStyle = 'rgba(15,16,16,.8)'; g.lineWidth = 3; for (const k of [0, 128]) { g.strokeRect(k, 0, 128, 128); g.strokeRect(k, 128, 128, 128); } for (let i = 0; i < 6; i++) crack(g, R() * w, R() * w, 8); });
  const road = new Pieces(); road.quad([-60, 0, 60], [60, 0, 60], [60, 0, -60], [-60, 0, -60], 0, 0, 14, 14, moonlit(.62));
  const mat = map => new THREE.MeshBasicMaterial({ map: map || null, vertexColors: true });
  group.add(road.build(mat(asphalt)), ground.build(mat(slabs)), shops.build(mat(shopFronts())), props.build(mat()), ...styles.map(s => s.q.build(mat(s.map))));

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.7), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: tex(1024, 288, (g, w, h) => {
    g.fillStyle = '#23463c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c8cdb8'; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.textAlign = 'center'; g.fillStyle = '#d5d9c4';
    g.font = '800 92px system-ui, sans-serif'; g.fillText('ABANDONED TOWN', w / 2, 128); g.font = '700 58px system-ui, sans-serif'; g.fillText('Population  4,812', w / 2 - 30, 226); g.strokeStyle = '#b5301f'; g.lineWidth = 13; g.beginPath(); g.moveTo(560, 222); g.lineTo(735, 196); g.stroke(); g.fillStyle = '#b5301f'; g.font = '900 84px system-ui, sans-serif'; g.fillText('0', 800, 236);
    dirt(g, w, h, 60, .5); for (let i = 0; i < 5; i++) { g.fillStyle = '#5b3a24'; g.beginPath(); g.arc(R() * w, R() * h, between(5, 15), 0, 7); g.fill(); }
  }) }));
  sign.position.set(0, 11.6, -20); sign.rotation.z = -.03; group.add(sign);

  /* sky and moon */
  const skyG = new THREE.SphereGeometry(170, 24, 12), sc = [], a = new THREE.Color(0x22343c), b = new THREE.Color(0x04070e); for (let i = 0; i < skyG.attributes.position.count; i++) { col.copy(a).lerp(b, Math.min(1, Math.max(0, skyG.attributes.position.getY(i) / 95))); sc.push(col.r, col.g, col.b); }
  skyG.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); group.add(new THREE.Mesh(skyG, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, depthWrite: false, map: tex(256, 256, (g, w) => { const k = g.createRadialGradient(128, 128, 48, 128, 128, 126); k.addColorStop(0, 'rgba(190,215,225,.45)'); k.addColorStop(1, 'rgba(120,160,180,0)'); g.fillStyle = k; g.fillRect(0, 0, w, w); g.fillStyle = '#e4ebe4'; g.beginPath(); g.arc(128, 128, 50, 0, 7); g.fill(); g.fillStyle = 'rgba(140,155,158,.5)'; for (const [x, y, r] of [[110, 112, 13], [142, 140, 17], [148, 104, 8], [116, 150, 9]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }) }));
  moon.position.set(38, 66, -128); moon.scale.setScalar(46); group.add(moon);

  /* lights: lamp cones, fires and their glow on the road */
  const add = (geo, map, n, op = 1) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), n); m.frustumCulled = false; group.add(m); return m; };
  const soft = tex(128, 128, (g, w) => { const k = g.createRadialGradient(64, 64, 2, 64, 64, 63); k.addColorStop(0, '#fff'); k.addColorStop(.4, '#666'); k.addColorStop(1, '#000'); g.fillStyle = k; g.fillRect(0, 0, w, w); });
  const beamT = tex(8, 128, (g, w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#fff'); k.addColorStop(1, '#000'); g.fillStyle = k; g.fillRect(0, 0, w, h); });
  const flameT = tex(64, 128, (g) => { const k = g.createRadialGradient(32, 96, 3, 32, 84, 44); k.addColorStop(0, '#fff3c0'); k.addColorStop(.35, '#ff9a2a'); k.addColorStop(.75, '#7a2200'); k.addColorStop(1, '#000'); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128); g.fillStyle = k; g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(64, 74, 50, 116); g.quadraticCurveTo(32, 130, 14, 116); g.quadraticCurveTo(0, 74, 32, 2); g.fill(); });
  const on = LAMPS.filter(l => l[2]).map(([x, z]) => { const ax = Math.abs(Math.abs(x) - 4.2) < .1 || Math.abs(x) > 24; return [x + (ax ? -Math.sign(x) * 1.15 : 0), z + (ax ? 0 : -Math.sign(z) * 1.15)]; });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), cone = add(new THREE.CylinderGeometry(.12, 1.7, 5, 14, 1, true), beamT, on.length, .3), glow = add(flat, soft, on.length + BARRELS.length, .75), fire = add(new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), flameT, BARRELS.length * 2);
  const o = new THREE.Object3D();
  on.forEach(([x, z], i) => { o.position.set(x, 2.5, z); o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0); o.updateMatrix(); cone.setMatrixAt(i, o.matrix); o.position.y = .07; o.scale.setScalar(7); o.updateMatrix(); glow.setMatrixAt(i, o.matrix); });
  BARRELS.forEach(([x, z], i) => { o.position.set(x + .5, .08, z + .5); o.scale.setScalar(9); o.updateMatrix(); glow.setMatrixAt(on.length + i, o.matrix); });
  const update = t => {
    on.forEach((_, i) => { const k = i % 2 ? 1 : (Math.sin(t * 13 + i * 5) + Math.sin(t * 31 + i) > .9 || Math.sin(t * .7 + i * 2) > .75 ? .12 : 1); cone.setColorAt(i, col.setRGB(.95 * k, .85 * k, .6 * k)); glow.setColorAt(i, col.setRGB(.5 * k, .43 * k, .28 * k)); });
    BARRELS.forEach(([x, z], i) => { const k = .75 + .25 * Math.sin(t * 11 + i * 3) * Math.sin(t * 7.3 + i); glow.setColorAt(on.length + i, col.setRGB(.75 * k, .27 * k, .05 * k)); for (let j = 0; j < 2; j++) { o.position.set(x + .5, .78, z + .5); o.rotation.set(0, j * 1.57 + .4, Math.sin(t * 5 + i + j) * .06); o.scale.set(.75, 1.1 * k + .25 * Math.sin(t * 17 + j * 2 + i), 1); o.updateMatrix(); fire.setMatrixAt(i * 2 + j, o.matrix); } });
    cone.instanceColor.needsUpdate = glow.instanceColor.needsUpdate = fire.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { group, walls, half: HALF, update };
}
