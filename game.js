import * as THREE from 'three';
import { Net, openList, openHeadsets, rnd } from './net.js?v=4';
import { buildTown } from './town.js?v=3';

/* ---------- small helpers ---------- */
const $ = id => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const pick = a => a[Math.floor(Math.random() * a.length)];
const hex = c => '#' + c.toString(16).padStart(6, '0');
const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const save = (k, v) => { try { localStorage.setItem('nz-' + k, v); } catch {} };
const load = k => { try { return localStorage.getItem('nz-' + k); } catch { return null; } };

let HALF = 18; // the arena goes from -18 to 18, the town from -40 to 40
const COLORS = [0x26e6ff, 0xff4fd8, 0xffd23f, 0x8c7bff, 0xff7a3d, 0x4dffc3, 0xff5c7a, 0xc8ff4d];
const KINDS = [
  { name: 'walker', hp: 3, speed: 1.15, size: 1, dmg: 10, pts: 10, color: 0x39ff88 },
  { name: 'runner', hp: 2, speed: 2.3, size: .88, dmg: 12, pts: 15, color: 0xffb02e },
  { name: 'brute', hp: 14, speed: .85, size: 1.45, dmg: 24, pts: 40, color: 0xff3df0 },
  { name: 'boss', hp: 60, speed: .95, size: 2.4, dmg: 34, pts: 200, color: 0xff2a4d },
];
const DROPS = [
  { name: 'Laser ammo', icon: 'A', color: 0x26e6ff },
  { name: 'Health', icon: '+', color: 0x39ff88 },
  { name: 'Rapid fire', icon: 'R', color: 0xffd23f, time: 15 },
  { name: 'Triple shot', icon: '3', color: 0xff7a3d, time: 18 },
  { name: 'OP MEGA BLASTER', icon: 'OP', color: 0xff3df0, time: 14 },
];
const MEGA = 4, MAX_AMMO = 250, START_AMMO = 150;

/* ---------- picture ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05030f);
scene.fog = new THREE.Fog(0x05030f, 18, 60);
const camera = new THREE.PerspectiveCamera(75, 1, .05, 400);
camera.rotation.order = 'YXZ';
const rig = new THREE.Group();
rig.add(camera); scene.add(rig);
function resize() { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function makeLabel(w, h, pw, ph, opts = {}) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, ...opts }));
  return { mesh, key: '', set(key, draw) { if (key === this.key) return; this.key = key; const g = c.getContext('2d'); g.clearRect(0, 0, pw, ph); draw(g, pw, ph); tex.needsUpdate = true; } };
}
function write(g, text, x, y, size, color, align = 'center') {
  g.font = `800 ${size}px system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, x, y);
}

/* ---------- arena ---------- */
const arenaG = new THREE.Group(); scene.add(arenaG);
const walls = []; // x0, z0, x1, z1, height, color
for (const sx of [1, -1]) for (const sz of [1, -1]) {
  const add = (a, b, c, d, h, col) => walls.push([Math.min(a * sx, c * sx), Math.min(b * sz, d * sz), Math.max(a * sx, c * sx), Math.max(b * sz, d * sz), h, col]);
  add(5, 5, 7, 7, 3, 0xff3df0);
  add(9, 12, 13, 13, 2.2, 0x26e6ff);
  add(12, 9, 13, 12, 2.2, 0x26e6ff);
}
walls.push([-3, -12, 3, -11, 1, 0xffb02e], [-3, 11, 3, 12, 1, 0xffb02e], [-12, -3, -11, 3, 1, 0xffb02e], [11, -3, 12, 3, 1, 0xffb02e]);
const SPAWNS = [[-16, -16], [0, -16.5], [16, -16], [16.5, 0], [16, 16], [0, 16.5], [-16, 16], [-16.5, 0]];
{
  const floorTex = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#0a0720'; g.fillRect(0, 0, w, w); g.strokeStyle = '#4b35c9'; g.lineWidth = 6; g.strokeRect(0, 0, w, w);
    g.strokeStyle = '#1d1550'; g.lineWidth = 2; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, w); g.moveTo(0, 128); g.lineTo(w, 128); g.stroke();
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(HALF, HALF);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.MeshBasicMaterial({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2; arenaG.add(floor);

  // solid dark blocks, with glowing bars along every edge
  const solids = walls.map(w => [...w]);
  const H = HALF, T = .4;
  solids.push([-H - T, -H - T, H + T, -H, 4, 0x8c7bff], [-H - T, H, H + T, H + T, 4, 0x8c7bff], [-H - T, -H, -H, H, 4, 0x8c7bff], [H, -H, H + T, H, 4, 0x8c7bff]);
  const box = new THREE.BoxGeometry(1, 1, 1), o = new THREE.Object3D(), col = new THREE.Color();
  const blocks = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0x120c33 }), solids.length);
  const bars = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial(), solids.length * 12 + SPAWNS.length * 4);
  let b = 0;
  const bar = (x, y, z, sx, sy, sz, c) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.updateMatrix(); bars.setMatrixAt(b, o.matrix); bars.setColorAt(b++, col.setHex(c)); };
  solids.forEach(([x0, z0, x1, z1, h, c], i) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, t = .06;
    o.position.set(cx, h / 2, cz); o.scale.set(w, h, d); o.updateMatrix(); blocks.setMatrixAt(i, o.matrix);
    for (const y of [.03, h]) { bar(cx, y, z0, w, t, t, c); bar(cx, y, z1, w, t, t, c); bar(x0, y, cz, t, t, d, c); bar(x1, y, cz, t, t, d, c); }
    for (const x of [x0, x1]) for (const z of [z0, z1]) bar(x, h / 2, z, t, h, t, c);
  });
  for (const [x, z] of SPAWNS) for (const [ax, az, sx, sz] of [[-.8, 0, .08, 1.6], [.8, 0, .08, 1.6], [0, -.8, 1.6, .08], [0, .8, 1.6, .08]]) bar(x + ax, .03, z + az, sx, .05, sz, 0xff2a4d);
  bars.count = b; blocks.frustumCulled = bars.frustumCulled = false; arenaG.add(blocks, bars);

  const stars = new Float32Array(900);
  for (let i = 0; i < 300; i++) { const v = V().randomDirection(); v.y = Math.abs(v.y) * .9 + .12; v.multiplyScalar(90).toArray(stars, i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  arenaG.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbfd0ff, size: 2.5, sizeAttenuation: false, fog: false })));
}

// push a circle out of the walls
function pushOut(p, rad) {
  for (const [x0, z0, x1, z1] of walls) {
    const nx = clamp(p.x, x0, x1), nz = clamp(p.z, z0, z1), dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
    if (d2 >= rad * rad) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (rad - d) / d; p.x += dx * k; p.z += dz * k; } else {
      const l = p.x - x0, r = x1 - p.x, n = p.z - z0, s = z1 - p.z, m = Math.min(l, r, n, s);
      if (m === l) p.x = x0 - rad; else if (m === r) p.x = x1 + rad; else if (m === n) p.z = z0 - rad; else p.z = z1 + rad;
    }
  }
  p.x = clamp(p.x, -HALF + rad, HALF - rad); p.z = clamp(p.z, -HALF + rad, HALF - rad);
}
function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
  let a = 0, b = Infinity, t0, t1;
  if (Math.abs(d.x) < 1e-9) { if (o.x < x0 || o.x > x1) return Infinity; } else { t0 = (x0 - o.x) / d.x; t1 = (x1 - o.x) / d.x; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); }
  if (Math.abs(d.y) < 1e-9) { if (o.y < y0 || o.y > y1) return Infinity; } else { t0 = (y0 - o.y) / d.y; t1 = (y1 - o.y) / d.y; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); }
  if (Math.abs(d.z) < 1e-9) { if (o.z < z0 || o.z > z1) return Infinity; } else { t0 = (z0 - o.z) / d.z; t1 = (z1 - o.z) / d.z; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); }
  return a > b ? Infinity : a;
}
function rayWalls(o, d) {
  let t = 60;
  for (const [x0, z0, x1, z1, h] of walls) t = Math.min(t, rayBox(o, d, x0, 0, z0, x1, h, z1));
  if (d.y < 0) t = Math.min(t, -o.y / d.y);
  for (const k of ['x', 'z']) if (d[k]) { const w = ((d[k] > 0 ? HALF : -HALF) - o[k]) / d[k]; if (w > 0 && w < t && o.y + d.y * w < 4) t = w; }
  return Math.max(0, t);
}

/* ---------- sound (all made with code) ---------- */
let ac = null, noiseBuf = null;
function audioOn() {
  if (!ac) {
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    noiseBuf = ac.createBuffer(1, ac.sampleRate * .5, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    makeVoices().catch(e => console.warn('voices', e));
  }
  if (ac.state === 'suspended') ac.resume();
}
const tmpS = V();
function sound(type, f0, f1, len, vol, at) {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime, g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  let s;
  if (type === 'noise') { s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); s.connect(f); f.connect(g); } else { s = ac.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + len); s.connect(g); }
  if (at) { const p = ac.createPanner(); p.refDistance = 2; camera.worldToLocal(tmpS.copy(at)); p.positionX.value = tmpS.x; p.positionY.value = tmpS.y; p.positionZ.value = tmpS.z; g.connect(p); p.connect(ac.destination); } else g.connect(ac.destination);
  s.start(t); s.stop(t + len);
}
// in VR the page itself can count as hidden, so ask the headset instead
const asleep = () => renderer.xr.isPresenting ? renderer.xr.getSession()?.visibilityState === 'hidden' : document.hidden;
/* music: calm in the lobby, drums and a faster beat in a wave, darker for a boss */
let musicOn = load('music') !== 'off', musicGain = null, beatN = 0, beatAt = 0;
const CHORDS = [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]]; // A minor, F, C, G
const note = n => 440 * 2 ** ((n - 69) / 12);
function musicNote(type, f, t, len, vol, cut) {
  const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(); o.type = type; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = cut;
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  o.connect(l); l.connect(g); g.connect(musicGain); o.start(t); o.stop(t + len + .02);
}
function musicHit(t, len, vol, freq, kind) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = kind; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f); f.connect(g); g.connect(musicGain); s.start(t); s.stop(t + len); }
setInterval(() => {
  if (!ac || ac.state !== 'running') return;
  if (!musicGain) { musicGain = ac.createGain(); musicGain.connect(ac.destination); musicGain.gain.value = 0; }
  musicGain.gain.setTargetAtTime(musicOn && !asleep() ? .32 : 0, ac.currentTime, .2);
  wind();
  if (beatAt < ac.currentTime) beatAt = ac.currentTime + .06;
  while (beatAt < ac.currentTime + .35) {
    const fight = S.ph === 'wave', boss = fight && S.w % 5 === 0, step = beatN % 16, ch = CHORDS[(beatN >> 4) % 4], low = boss ? -5 : 0, t = beatAt;
    if (musicOn) {
      if (fight ? step % 2 === 0 : step % 4 === 0) musicNote('sawtooth', note(ch[0] - 12 + low + (step % 8 === 6 ? 12 : 0)), t, .22, .34, fight ? 520 : 300);
      if (step % 2 === 0 || fight) musicNote('square', note(ch[[0, 2, 1, 3, 2, 1, 3, 2][beatN % 8]] + 12 + low), t, .16, fight ? .07 : .09, fight ? 2600 : 1300);
      if (step === 0) for (const n of ch.slice(1)) musicNote('triangle', note(n + low), t, 1.9, .1, 1600);
      if (fight) {
        if (step % 4 === 0) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .14); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.0001, t + .22); o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + .24); }
        if (step % 8 === 4) musicHit(t, .16, .3, 1500, 'highpass');
        if (step % 2 === 1 || boss) musicHit(t, .04, .1, 7000, 'highpass');
      }
    }
    beatN++; beatAt += 60 / (boss ? 142 : fight ? 128 : 100) / 4;
  }
}, 90);
/* zombie voices: "braaains", made like a real mouth does it: a buzzing throat through moving filters */
const voices = []; let lastMoan = 0;
async function makeVoices() {
  const rate = ac.sampleRate;
  // time, then the three mouth filters: b, r, ay, ee, n, z
  const BRAINS = [[0, 220, 750, 1500], [.07, 300, 900, 1450], [.24, 430, 1150, 1600], [.46, 640, 1750, 2500], [1.12, 520, 1950, 2600], [1.32, 330, 2250, 2900], [1.46, 260, 1450, 2400], [1.72, 260, 1550, 2500], [1.95, 280, 1700, 2500]];
  const GROAN = [[0, 300, 800, 2200], [.3, 480, 900, 2300], [.9, 620, 1050, 2400], [1.5, 380, 780, 2200], [1.9, 280, 700, 2200]];
  for (const [shape, pitch, slow] of [[BRAINS, 92, 1], [BRAINS, 74, 1.25], [BRAINS, 118, .9], [GROAN, 84, 1], [GROAN, 66, 1.3]]) {
    const brains = shape === BRAINS, end = 2 * slow, oc = new OfflineAudioContext(1, Math.ceil(rate * (end + .1)), rate), out = oc.createGain(), throat = oc.createGain();
    const o = oc.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * .9, 0); o.frequency.linearRampToValueAtTime(pitch * 1.18, .5 * slow); o.frequency.linearRampToValueAtTime(pitch * .72, end);
    for (const [f, d] of [[5.5, 4], [27, 11]]) { const l = oc.createOscillator(), g = oc.createGain(); l.frequency.value = f; g.gain.value = d; l.connect(g); g.connect(o.frequency); l.start(); }
    const n = oc.createBufferSource(), nb = oc.createBuffer(1, Math.ceil(rate * (end + .1)), rate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; n.buffer = nb;
    const breath = oc.createGain(); breath.gain.value = .13; o.connect(throat); n.connect(breath); breath.connect(throat);
    [[1, 6], [.75, 9], [.4, 10]].forEach(([vol, q], k) => {
      const f = oc.createBiquadFilter(), g = oc.createGain(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(shape[0][k + 1], 0); for (const p of shape.slice(1)) f.frequency.linearRampToValueAtTime(p[k + 1], p[0] * slow);
      g.gain.setValueAtTime(vol, 0); if (brains && k) { g.gain.setValueAtTime(vol, 1.32 * slow); g.gain.linearRampToValueAtTime(vol * .2, 1.46 * slow); }
      throat.connect(f); f.connect(g); g.connect(out);
    });
    if (brains) { // the buzzing z at the end
      const f = oc.createBiquadFilter(), g = oc.createGain(); f.type = 'bandpass'; f.frequency.value = 5600; f.Q.value = 1.6; g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, 1.66 * slow); g.gain.linearRampToValueAtTime(.3, 1.76 * slow); g.gain.linearRampToValueAtTime(0, 1.98 * slow); n.connect(f); f.connect(g); g.connect(out);
      out.gain.setValueAtTime(.12, 0); out.gain.setValueAtTime(.12, .06 * slow); out.gain.linearRampToValueAtTime(.9, .09 * slow); out.gain.linearRampToValueAtTime(.7, .24 * slow); out.gain.linearRampToValueAtTime(1.1, .5 * slow); out.gain.setValueAtTime(1, 1.3 * slow); out.gain.linearRampToValueAtTime(.6, 1.7 * slow); out.gain.linearRampToValueAtTime(0, end);
    } else { out.gain.setValueAtTime(0, 0); out.gain.linearRampToValueAtTime(1, .35 * slow); out.gain.linearRampToValueAtTime(.8, 1.4 * slow); out.gain.linearRampToValueAtTime(0, end); }
    out.connect(oc.destination); o.start(); n.start();
    const buf = await oc.startRendering(), d = buf.getChannelData(0); let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] / top * 2.2) * .9;
    voices.push(buf);
  }
}
function moan(x, y, z, size) {
  if (!ac || ac.state !== 'running' || !voices.length || ac.currentTime - lastMoan < .55) return; lastMoan = ac.currentTime;
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createPanner(); s.buffer = voices[Math.random() < .65 ? Math.floor(Math.random() * 3) : 3 + Math.floor(Math.random() * 2)] || voices[0];
  s.playbackRate.value = (.92 + Math.random() * .16) / Math.pow(size, .55); g.gain.value = .85; p.refDistance = 3; p.rolloffFactor = 1.1;
  camera.worldToLocal(tmpS.set(x, y, z)); p.positionX.value = tmpS.x; p.positionY.value = tmpS.y; p.positionZ.value = tmpS.z; s.connect(g); g.connect(p); p.connect(ac.destination); s.start();
}
let windGain = null;
function wind() { // the empty town
  if (!windGain) { const s = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 6, ac.sampleRate), d = b.getChannelData(0), f = ac.createBiquadFilter(), l = ac.createOscillator(), lg = ac.createGain(); let v = 0; for (let i = 0; i < d.length; i++) { v = v * .98 + (Math.random() * 2 - 1) * .1; d[i] = v; } s.buffer = b; s.loop = true; f.type = 'bandpass'; f.frequency.value = 330; f.Q.value = 1.4; l.frequency.value = .11; lg.gain.value = 170; l.connect(lg); lg.connect(f.frequency); windGain = ac.createGain(); windGain.gain.value = 0; s.connect(f); f.connect(windGain); windGain.connect(ac.destination); s.start(); l.start(); }
  windGain.gain.setTargetAtTime(S.map === 'town' && !asleep() ? .5 : 0, ac.currentTime, .8);
}
const tune = (notes,vol = .12) => notes.forEach((f, i) => setTimeout(() => sound('square', f, f, .16, vol), i * 110));

/* ---------- the shared game ---------- */
// One headset is the "host": it moves the zombies and tells everybody. If it goes
// to sleep, the next headset takes over.
const S = { map: 'arena', ph: 'lobby', w: 0, sp: 0, boss: 0, tm: 0, n: 1, e: 1, P: {}, Z: new Map(), K: new Map(), dropT: 6, megaW: 0 };
let net = null, myId = 'me', hostId = 'me', heardHost = 0, gotState = true;
const isHost = () => hostId === myId;
const remotes = new Map(); // other players
const dev = new URLSearchParams(location.search).get('dev') || load('dev') || rnd(12); // which headset this is
if (!location.search.includes('dev=')) save('dev', dev);
const me = { name: (load('name') || 'Player ' + (10 + Math.floor(Math.random() * 90))).slice(0, 12), c: 0, ammo: START_AMMO, flash: 0, prevHp: 100, wasDown: false, moving: 0 };
save('name', me.name);
const PANEL = '3181'; // typing this as a friend's code opens the control panel
let ownCode = load('code'); if (!/^\d{4}$/.test(ownCode || '') || ownCode === PANEL) ownCode = null;
let netNote = 'Opening your party...', typed = '', joining = false;

const newP = () => ({ hp: 100, dn: 0, rv: 0, sc: 0, ki: 0, lv: 2, pw: 0, pt: 0, hurt: 0 });
const now = () => performance.now() / 1000;
const live = id => id === myId || (remotes.has(id) && now() - remotes.get(id).seen < 4);
const headPos = V(0, 1.65, 3), headQ = new THREE.Quaternion();
const whereIs = id => id === myId ? headPos : remotes.get(id)?.head;
const activeIds = () => Object.keys(S.P).filter(id => live(id) && whereIs(id));
const nameOf = id => id === myId ? me.name : remotes.get(id)?.name || 'Friend';

/* path finding: how many steps every floor square is from the nearest player */
let N, blocked, field, queue, reach;
function makeGrid() {
  N = HALF * 2; blocked = new Uint8Array(N * N); field = new Int16Array(N * N); queue = new Int32Array(N * N);
  for (const [x0, z0, x1, z1] of walls) for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) blocked[(z + HALF) * N + x + HALF] = 1;
  flow([{ x: 0, z: 0 }]); reach = field.slice(); // places you can really walk to
}
const cellOf = (x, z) => clamp(Math.floor(z + HALF), 0, N - 1) * N + clamp(Math.floor(x + HALF), 0, N - 1);
let fieldT = 0;
function flow(targets) {
  field.fill(-1); let head = 0, tail = 0;
  for (const p of targets) { const c = cellOf(p.x, p.z); if (field[c] < 0) { field[c] = 0; queue[tail++] = c; } }
  while (head < tail) {
    const c = queue[head++], x = c % N, z = (c / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const k = nz * N + nx; if (blocked[k] || field[k] >= 0) continue; field[k] = field[c] + 1; queue[tail++] = k;
    }
  }
}
makeGrid();
const freeSpot = (x, z) => Math.abs(x) < HALF - 1.5 && Math.abs(z) < HALF - 1.5 && [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].every(([a, b]) => reach[cellOf(x + a, z + b)] >= 0);
// a random free place, not too close and not too far from somebody
function spotNear(min, max) {
  const ids = activeIds(), all = ids.map(whereIs);
  for (let i = 0; i < 60; i++) { const c = pick(all) || { x: 0, z: 0 }, a = Math.random() * 6.3, d = min + Math.random() * (max - min), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (freeSpot(x, z) && all.every(p => Math.hypot(p.x - x, p.z - z) >= min)) return [x, z]; }
  let x, z; do { x = (Math.random() - .5) * (N - 4); z = (Math.random() - .5) * (N - 4); } while (!freeSpot(x, z)); return [x, z];
}
const seeDir = V(), seeFrom = V();
function clearPath(a, b) { seeFrom.set(a.x, .5, a.z); seeDir.set(b.x - a.x, 0, b.z - a.z); const d = seeDir.length(); if (d < .01) return true; seeDir.divideScalar(d); return walls.every(w => rayBox(seeFrom, seeDir, w[0] - .3, 0, w[1] - .3, w[2] + .3, w[4], w[3] + .3) > d); }

function startGame() {
  S.w = 0; S.Z.clear(); S.K.clear(); S.dropT = 6;
  for (const id in S.P) S.P[id] = newP();
  S.ph = 'rest'; S.tm = 4;
}
function nextWave() {
  const n = Math.max(1, activeIds().length); S.w++;
  S.sp = Math.round((5 + 2.5 * S.w) * (n === 1 ? .7 : .6 + .4 * n));
  S.boss = S.w % 5 === 0 ? 1 : 0; S.ph = 'wave'; S.tm = 1;
}
function spawnZombie() {
  let k = 0; const r = Math.random();
  if (S.boss) { k = 3; S.boss = 0; } else { S.sp--; if (S.w >= 4 && r < .1 + S.w * .005) k = 2; else if (S.w >= 2 && r < .3 + S.w * .015) k = 1; }
  const [x, z] = S.map === 'town' ? spotNear(13, 24) : pick(SPAWNS), n = Math.max(1, activeIds().length);
  const hp = k === 3 ? KINDS[3].hp * (.6 + .4 * n) + S.w * 4 : KINDS[k].hp;
  S.Z.set(S.n, { id: S.n, k, x: x + Math.random() - .5, z: z + Math.random() - .5, r: 0, hp });
  S.n++;
}
function addDrop(k, x, z) {
  if (S.K.size >= 10) return;
  if (x === undefined) [x, z] = S.map === 'town' ? spotNear(7, 26) : spotNear(0, 40);
  S.K.set(S.n, { id: S.n, k, x, z, t: 50 }); S.n++;
}
function randomDrop() {
  const op = S.w >= 2 && S.megaW !== S.w ? .35 : .06, r = Math.random();
  if (r < op) { S.megaW = S.w; addDrop(MEGA); } else { const q = Math.random(); addDrop(q < .5 ? 0 : q < .68 ? 1 : q < .85 ? 2 : 3); }
}
function hurtZombie(from, id, dmg) {
  const z = S.Z.get(id); if (!z) return;
  z.hp -= clamp(dmg, 0, 40);
  if (z.hp > 0) return;
  S.Z.delete(id); const p = S.P[from], K = KINDS[z.k]; if (p) { p.sc += K.pts; p.ki++; }
  if (z.k === 3) { addDrop(MEGA, z.x, z.z); } else if (Math.random() < .11) addDrop(Math.random() < .75 ? 0 : 1, z.x, z.z);
}
function takeDrop(id, d) {
  const p = S.P[id]; S.K.delete(d.id); p.sc += 5;
  if (d.k === 1) p.hp = 100; else if (d.k > 1) { p.pw = d.k; p.pt = DROPS[d.k].time; }
  gotDrop(id, d.k); net?.send({ t: 'got', p: id, k: d.k }, true);
}
function gotDrop(id, k) {
  if (id === myId) {
    if (k === 0) me.ammo = Math.min(MAX_AMMO, me.ammo + 90);
    toast(DROPS[k].name + (k === 0 ? ' +90' : '!'), DROPS[k].color, 1.6); tune(k === MEGA ? [440, 660, 880, 1320] : [660, 990]); buzz(.8, 90);
  } else if (k === MEGA) toast(nameOf(id) + ' got the MEGA BLASTER', DROPS[k].color, 2);
}

function hostStep(dt) {
  if (!S.P[myId] && !me.screen) S.P[myId] = newP();
  for (const id of remotes.keys()) if (!S.P[id] && live(id)) S.P[id] = newP();
  if (S.ph === 'lobby' || S.ph === 'over') return;
  const ids = activeIds(), up = ids.filter(id => !S.P[id].dn), solo = ids.length === 1;

  for (const id of ids) {
    const p = S.P[id], pos = whereIs(id);
    p.hurt = (p.hurt || 0) + dt;
    if (p.pt > 0 && (p.pt -= dt) <= 0) { p.pt = 0; p.pw = 0; }
    if (!p.dn) {
      if (p.hurt > 5) p.hp = Math.min(100, p.hp + 9 * dt);
      for (const d of S.K.values()) if (Math.hypot(d.x - pos.x, d.z - pos.z) < 1) takeDrop(id, d);
      continue;
    }
    const helper = up.some(o => { const q = whereIs(o); return Math.hypot(q.x - pos.x, q.z - pos.z) < 2; });
    if (helper) p.rv += dt / 2.5; else if (solo && p.lv > 0) p.rv += dt / 3; else p.rv = Math.max(0, p.rv - dt / 4);
    if (p.rv >= 1) {
      p.dn = 0; p.rv = 0; p.hp = 70; p.hurt = 0;
      if (solo) { p.lv--; for (const z of S.Z.values()) { const dx = z.x - pos.x, dz = z.z - pos.z, d = Math.hypot(dx, dz) || 1; if (d < 5) { z.x = pos.x + dx / d * 5; z.z = pos.z + dz / d * 5; pushOut(z, .35); } } }
    }
  }
  if (ids.length && ids.every(id => S.P[id].dn) && !(solo && S.P[ids[0]].lv > 0)) { S.ph = 'over'; S.K.clear(); S.Z.clear(); return; }

  for (const d of S.K.values()) if ((d.t = (d.t ?? 50) - dt) <= 0) S.K.delete(d.id);
  if ((S.dropT -= dt) <= 0) { randomDrop(); S.dropT = (9 + Math.random() * 7) / Math.sqrt(Math.max(1, ids.length)) + 2; }

  if (S.ph === 'rest') { if ((S.tm -= dt) <= 0) nextWave(); return; }

  if ((S.tm -= dt) <= 0 && (S.sp > 0 || S.boss) && S.Z.size < Math.min(26, 6 + S.w + 3 * ids.length)) { spawnZombie(); S.tm = clamp(1.7 - S.w * .06 - ids.length * .1, .35, 2); }
  if (S.sp <= 0 && !S.boss && !S.Z.size) {
    S.ph = 'rest'; S.tm = 9;
    for (const id in S.P) { const p = S.P[id]; p.dn = 0; p.rv = 0; p.hp = Math.min(100, p.hp + 50); }
    return;
  }
  if (!up.length) return;
  const targets = up.map(id => ({ id, x: whereIs(id).x, z: whereIs(id).z }));
  if ((fieldT -= dt) <= 0) { flow(targets); fieldT = .3; }
  const zs = [...S.Z.values()];
  for (const z of zs) {
    const K = KINDS[z.k]; let best = null, bd = 1e9;
    for (const t of targets) { const d = Math.hypot(t.x - z.x, t.z - z.z); if (d < bd) { bd = d; best = t; } }
    let dx = best.x - z.x, dz = best.z - z.z;
    if ((z.st = (z.st || 0) - dt) <= 0) { z.st = .18 + Math.random() * .15; z.see = clearPath(z, best); }
    if (bd > 1.5 && !z.see) {
      const cx = Math.floor(z.x + HALF), cz = Math.floor(z.z + HALF); let low = field[cellOf(z.x, z.z)]; if (low < 0) low = 9999;
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ax, nz = cz + az; if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const f = field[nz * N + nx]; if (f >= 0 && f < low) { low = f; dx = nx + .5 - HALF - z.x; dz = nz + .5 - HALF - z.z; }
      }
    }
    const d = Math.hypot(dx, dz) || 1, reach = .75 + .3 * K.size;
    z.cd = (z.cd || 0) - dt;
    if (bd > reach) { const sp = K.speed * Math.min(1.5, 1 + S.w * .025) * dt; z.x += dx / d * sp; z.z += dz / d * sp; } else if (z.cd <= 0) {
      z.cd = 1.1; const p = S.P[best.id];
      if (!p.dn) { p.hp -= K.dmg; p.hurt = 0; if (p.hp <= 0) { p.hp = 0; p.dn = 1; p.rv = 0; p.pw = 0; p.pt = 0; } }
    }
    for (const q of zs) if (q !== z) { const ax = z.x - q.x, az = z.z - q.z, m = .35 * (K.size + KINDS[q.k].size), l = Math.hypot(ax, az); if (l < m && l > .001) { z.x += ax / l * (m - l) * .3; z.z += az / l * (m - l) * .3; } }
    pushOut(z, .32);
    z.r = Math.atan2(best.x - z.x, best.z - z.z);
  }
}

/* ---------- talking to the party ---------- */
function packState() {
  const P = {}; for (const id in S.P) { const p = S.P[id]; P[id] = [Math.round(p.hp), p.dn, r2(p.rv), p.sc, p.ki, p.lv, p.pw, r2(p.pt)]; }
  return { t: 's', mp: S.map, e: S.e, ph: S.ph, w: S.w, sp: S.sp, b: S.boss, tm: r2(S.tm), n: S.n, mw: S.megaW, P, Z: [...S.Z.values()].map(z => [z.id, z.k, r2(z.x), r2(z.z), r2(z.r), r2(z.hp)]), K: [...S.K.values()].map(k => [k.id, k.k, r2(k.x), r2(k.z)]) };
}
function readState(from, m) {
  if (!(m.e > S.e || (m.e === S.e && (from === hostId || from < hostId)))) return;
  hostId = from; S.e = m.e; heardHost = now(); gotState = true;
  if (m.mp !== S.map) setMap(m.mp);
  Object.assign(S, { ph: m.ph, w: m.w, sp: m.sp, boss: m.b, tm: m.tm, n: m.n, megaW: m.mw });
  const P = {}; for (const id in m.P) { const [hp, dn, rv, sc, ki, lv, pw, pt] = m.P[id]; P[id] = { ...S.P[id], hp, dn, rv, sc, ki, lv, pw, pt }; } S.P = P;
  const keep = new Set();
  for (const a of m.Z) { if (!nums(a, 6) || !KINDS[a[1]]) continue; const [id, k, x, z, r, hp] = a; keep.add(id); const o = S.Z.get(id) || {}; S.Z.set(id, Object.assign(o, { id, k, x, z, r, hp })); }
  for (const id of S.Z.keys()) if (!keep.has(id)) S.Z.delete(id);
  keep.clear();
  for (const a of m.K) { if (!nums(a, 4) || !DROPS[a[1]]) continue; const [id, k, x, z] = a; keep.add(id); S.K.set(id, Object.assign(S.K.get(id) || {}, { id, k, x, z })); }
  for (const id of S.K.keys()) if (!keep.has(id)) S.K.delete(id);
}
function onMsg(from, m) {
  if (!m) return;
  if (m.t === 'w') { const r = remotes.get(from); if (r) { dropRemote(r); remotes.delete(from); } if (isHost()) delete S.P[from]; } // that one is only a party screen
  else if (m.t === 'p') {
    if (!nums(m.h, 7)) return;
    let r = remotes.get(from); if (!r) { r = makeRemote(); remotes.set(from, r); toast(String(m.n).slice(0, 12) + ' joined!', 0x39ff88, 2); tune([520, 780]); }
    r.seen = now(); r.name = String(m.n).slice(0, 12); r.c = COLORS[m.c] ? m.c : 0; r.ci = m.c; r.target = m;
    if (!r.placed) { r.placed = true; r.head.fromArray(m.h); }
    if (Array.isArray(m.s)) for (const s of m.s.slice(0, 12)) if (nums(s, 7)) { beam(V(s[0], s[1], s[2]), V(s[3], s[4], s[5]), COLORS[r.c], s[6]); sound('sawtooth', 700, 160, .1, .05, V(s[0], s[1], s[2])); }
  } else if (m.t === 's') readState(from, m);
  else if (m.t === 'h' && isHost() && Array.isArray(m.h)) { for (const h of m.h.slice(0, 80)) if (nums(h, 2)) hurtZombie(from, h[0], h[1]); } else if (m.t === 'go' && isHost()) { if (S.ph === 'lobby' || S.ph === 'over') startGame(); } else if (m.t === 'map' && isHost()) chooseMap(m.m); else if (m.t === 'got' && from === hostId && DROPS[m.k]) gotDrop(m.p, m.k);
}
function onLeave(id) { const r = remotes.get(id); if (r) { toast(r.name + ' left', 0xffd166, 2); dropRemote(r); remotes.delete(id); } if (isHost()) delete S.P[id]; }
function dropRemote(r) { scene.remove(r.group); r.tag.mesh.geometry.dispose(); r.tag.mesh.material.map.dispose(); r.tag.mesh.material.dispose(); }

let sendT = 0, hitsOut = [], shotsOut = [];
const handData = o => { o.updateWorldMatrix(true, false); const p = V(), q = new THREE.Quaternion(); o.matrixWorld.decompose(p, q, V()); return [...p.toArray(), ...q.toArray()].map(r3); };
function netStep(dt) {
  if (!net) { hitsOut.forEach(h => hurtZombie(myId, ...h)); hitsOut = []; shotsOut = []; return; }
  // same color as somebody else? take a free one
  for (const [id, r] of remotes) if (r.ci === me.c && id < myId) { const used = [...remotes.values()].map(x => x.ci); const f = COLORS.findIndex((_, i) => !used.includes(i)); if (f >= 0) { me.c = f; paintGuns(); } break; }
  if (!isHost() && gotState && now() - heardHost > 3.5) {
    const alive = [...net.peers.values()].filter(p => p.id !== hostId && remotes.has(p.id) && now() - remotes.get(p.id).seen < 2);
    if (alive.every(p => net.t < p.t || (net.t === p.t && net.id < p.id))) { S.e++; hostId = myId; for (const id in S.P) if (id !== myId && !net.peers.has(id)) delete S.P[id]; }
  }
  if ((sendT -= dt) > 0) return; sendT = 1 / 15;
  net.send(me.screen ? { t: 'w' } : { t: 'p', n: me.name, c: me.c, h: [...headPos.toArray(), ...headQ.toArray()].map(r3), l: guns[0].visible ? handData(guns[0]) : 0, g: guns[1].visible ? handData(guns[1]) : 0, s: shotsOut.splice(0, 12) });
  shotsOut = [];
  if (hitsOut.length) { if (isHost()) hitsOut.forEach(h => hurtZombie(myId, ...h)); else net.send({ t: 'h', h: hitsOut }, true, hostId); hitsOut = []; }
  if (isHost()) net.send(packState());
}
function freshWorld(id, host) {
  for (const r of remotes.values()) dropRemote(r); remotes.clear();
  S.Z.clear(); S.K.clear(); Object.assign(S, { ph: 'lobby', w: 0, sp: 0, boss: 0, e: host ? 1 : 0, P: {} });
  myId = id; hostId = host ? id : ''; gotState = host; heardHost = now(); hitsOut = []; shotsOut = []; me.ammo = START_AMMO;
}
// an old connection must not change the new party
const handlers = () => { const h = { net: null, msg: (f, m) => h.net && h.net === net && onMsg(f, m), leave: f => h.net && h.net === net && onLeave(f) }; return h; };
function useNet(n, h, host) { const old = net; net = n; h.net = n; if (old) old.close(); freshWorld(n.id, host); netNote = ''; refreshMenu(); }
async function openOwn() {
  netNote = 'Opening your party...'; refreshMenu();
  if (net && net.code === ownCode) ownCode = null; // friends are still using it, so take a new one
  for (let i = 0; i < 8; i++) {
    const code = ownCode || String(1000 + Math.floor(Math.random() * 9000)), h = handlers(); if (code === PANEL) continue;
    try { const n = await Net.open(code, 'own', me, dev, h); ownCode = code; save('code', code); useNet(n, h, true); return; } catch (e) {
      if (e.message === 'taken') { ownCode = null; continue; }
      console.warn(e); break;
    }
  }
  if (net) { net.close(); net = null; freshWorld('me', true); }
  netNote = 'No internet: you can still play alone'; refreshMenu();
}
async function joinParty(code) {
  if (code === PANEL) { typed = ''; refreshMenu(); return openPanel(); }
  if (joining) return;
  if (!/^\d{4}$/.test(code)) return say('A party code has 4 numbers');
  if (net && code === net.code) return say("That's the party you're in");
  joining = true; say('Joining ' + code + '...');
  try { await enter(code); } catch (e) { say(e.message); if (!net || !gotState) await openOwn(); } finally { joining = false; typed = ''; refreshMenu(); }
}
async function enter(code) {
  const h = handlers(), n = await Net.open(code, 'join', me, dev, h);
  useNet(n, h, false);
  // is anybody awake in there? (a headset that was put down can look open for a while)
  for (let i = 0; i < 50 && !gotState; i++) await new Promise(r => setTimeout(r, 100));
  if (!gotState) throw new Error('Nobody is awake in that party');
  say('You joined party ' + code + '!'); tune([520, 780, 1040]);
}
async function leaveParty() { if (joining) return; joining = true; auto = listed = false; say(''); try { await openOwn(); } finally { joining = false; } }

/* joining by itself: open the game and you're in the newest party */
let list = null, auto = true, listed = true, saidKey = '';
const skip = new Map(); // parties that didn't answer
async function autoJoin(ok = () => true) {
  for (const L of list?.all() || []) {
    if (L.c === net?.code || skip.get(L.c) > now() || !ok(L)) continue;
    try { await enter(L.c); return true; } catch (e) { console.warn('auto join', L.c, e.message); skip.set(L.c, now() + 30); }
  }
  return false;
}
async function begin() {
  joining = true; netNote = 'Looking for your friends...'; refreshMenu();
  try { list = await openList(); if (!(await autoJoin())) await openOwn(); } catch (e) { console.warn(e); await openOwn(); } finally { joining = false; refreshMenu(); }
}
setInterval(async () => {
  $('leave').hidden = !canLeave();
  if (!list || joining) return;
  // the host keeps its party on the list, but not while its headset is asleep
  const m = net && isHost() && !asleep() && (listed || net.peers.size) ? { c: net.code, t: net.t, n: net.peers.size + 1 } : null, k = JSON.stringify(m);
  if (k !== saidKey) { saidKey = k; list.say(m); }
  // two people opened the game at the same moment and each made a party: the later one moves over
  if (auto && m && !net.peers.size && S.ph === 'lobby' && !typed) {
    const mine = net, ok = L => L.n > 1 || L.t < mine.t || (L.t === mine.t && L.c < mine.code);
    if (!list.all().some(L => L.c !== mine.code && !(skip.get(L.c) > now()) && ok(L))) return;
    joining = true; try { if (!(await autoJoin(ok)) && (!net || !gotState)) await openOwn(); } finally { joining = false; refreshMenu(); }
  }
}, 1000);
const canLeave = () => !!net && (net.peers.size > 0 || net.code !== ownCode);
let sayText = '';
function say(t) { sayText = t; $('msg').textContent = t; if (t) toast(t, 0xffd166, 2.5); }

/* ---------- blasters and other players ---------- */
const unit = new THREE.BoxGeometry(1, 1, 1);
const darkMat = new THREE.MeshBasicMaterial({ color: 0x241b52 });
function part(parent, mat, x, y, z, sx, sy, sz) { const m = new THREE.Mesh(unit, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
function makeGun(mat) {
  const g = new THREE.Group();
  part(g, darkMat, 0, 0, -.06, .05, .07, .26); part(g, darkMat, 0, -.07, .03, .035, .1, .05);
  part(g, mat, 0, .02, -.11, .056, .018, .24);
  return g;
}
const gunMat = new THREE.MeshBasicMaterial({ color: COLORS[0] });
const guns = [makeGun(gunMat), makeGun(gunMat)]; // left, right
function paintGuns() { const pw = S.P[myId]?.pw; gunMat.color.setHex(pw ? DROPS[pw].color : me.ammo < 1 ? 0x553344 : COLORS[me.c]); }
function makeRemote() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff }), group = new THREE.Group(), h = new THREE.Group(), body = new THREE.Group();
  part(h, darkMat, 0, 0, .02, .24, .27, .26); part(h, mat, 0, .02, -.12, .22, .09, .03);
  part(body, darkMat, 0, -.55, 0, .4, .55, .22); part(body, mat, 0, -.42, -.115, .2, .05, .01);
  const gs = [makeGun(mat), makeGun(mat)], tag = makeLabel(.9, .225, 256, 64, { depthTest: false });
  group.add(h, body, ...gs, tag.mesh); scene.add(group);
  return { group, h, body, gs, tag, mat, head: V(), q: new THREE.Quaternion(), seen: now(), name: '', c: 0, target: null };
}
const tq = new THREE.Quaternion(), tv = V(), te = new THREE.Euler();
function drawRemotes(dt) {
  const k = 1 - Math.exp(-14 * dt);
  for (const [id, r] of remotes) {
    r.group.visible = live(id); const m = r.target; if (!m || !r.group.visible) continue;
    const p = S.P[id], down = p?.dn;
    r.head.lerp(tv.fromArray(m.h), k); r.q.slerp(tq.fromArray(m.h, 3), k);
    r.h.position.copy(r.head); if (down) r.h.position.y = .5; r.h.quaternion.copy(r.q);
    r.body.position.copy(r.h.position); te.setFromQuaternion(r.q, 'YXZ'); r.body.rotation.set(down ? 1.2 : 0, te.y, 0);
    [m.l, m.g].forEach((g, i) => { const o = r.gs[i], ok = nums(g, 7); o.visible = ok && !down; if (ok) { o.position.lerp(tv.fromArray(g), k); o.quaternion.slerp(tq.fromArray(g, 3), k); } });
    r.mat.color.setHex(COLORS[r.c]);
    r.tag.mesh.scale.setScalar(me.screen ? (S.map === 'town' ? 10 : 4.5) : 1);
    r.tag.mesh.position.set(r.h.position.x, r.h.position.y + (me.screen ? .9 : .42), r.h.position.z); r.tag.mesh.lookAt(headPos);
    r.tag.set(r.name + r.c + (down ? 'd' + Math.round(p.rv * 10) : ''), (g, w, h) => { write(g, r.name, w / 2, 20, 30, hex(COLORS[r.c])); if (down) { write(g, 'STAND HERE TO HELP', w / 2, 44, 18, '#ff6b81'); g.fillStyle = '#39ff88'; g.fillRect(0, 57, w * p.rv, 7); } });
  }
}

/* ---------- zombies, beams, sparks, drops ---------- */
const dummy = new THREE.Object3D(), color = new THREE.Color(), base = new THREE.Matrix4(), mat4 = new THREE.Matrix4(), partM = new THREE.Matrix4(), hideM = new THREE.Matrix4().makeScale(0, 0, 0);
const edgeTex = canvasTex(64, 64, (g, w) => { g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, w, w); g.strokeStyle = '#fff'; g.lineWidth = 9; g.strokeRect(0, 0, w, w); });
const inst = (n, mat) => { const m = new THREE.InstancedMesh(unit, mat, n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, color.setHex(0xffffff)); scene.add(m); return m; };
const MAXZ = 32, zBody = inst(MAXZ * 6, new THREE.MeshBasicMaterial({ map: edgeTex })), zEyes = inst(MAXZ * 4, new THREE.MeshBasicMaterial());
const glow = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const beamMesh = inst(48, glow()), sparkMesh = inst(160, new THREE.MeshBasicMaterial());
// town zombies: rotten skin and torn clothes, with a bit of moonlight on them
const arenaLook = { geo: zBody.geometry, mat: zBody.material }, townLook = (() => {
  const geo = new THREE.BoxGeometry(1, 1, 1), c = []; for (const k of [.62, .5, 1.15, .3, 1, .42]) for (let i = 0; i < 4; i++) c.push(k * .9, k, k);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const rot = canvasTex(64, 64, (g, w) => { g.fillStyle = '#d8d8d0'; g.fillRect(0, 0, w, w); for (let i = 0; i < 70; i++) { const r = 2 + Math.random() * 9; g.fillStyle = `rgba(${pick(['30,24,20', '70,20,14', '40,52,30', '235,235,220'])},${Math.random() * .42})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * w, r, 0, 7); g.fill(); } g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 5; g.strokeRect(0, 0, w, w); });
  return { geo, mat: new THREE.MeshBasicMaterial({ map: rot, vertexColors: true }) };
})();
const SKIN = [0x9db37f, 0xb9b58c, 0x9a84a0, 0xb0604c], SHIRTS = [0x6b3b34, 0x3f5669, 0x77705a, 0x4d5b45, 0x5a4a66, 0x82603a], PANTS = [0x2f3640, 0x4a4238, 0x37332f];
const cSkin = new THREE.Color(), cShirt = new THREE.Color(), cPants = new THREE.Color();
const beams = [], sparks = [], drawn = new Map(); // drawn: what this screen shows for each zombie
function beam(a, b, c, wide = 1) { if (beams.length > 47) beams.shift(); beams.push({ a, b, c, w: wide, t: 0 }); }
function burst(x, y, z, c, n) { for (let i = 0; i < n; i++) { if (sparks.length > 159) sparks.shift(); const v = V().randomDirection().multiplyScalar(1.5 + Math.random() * 3); v.y += 2; sparks.push({ p: V(x, y, z), v, c, t: 0, s: .05 + Math.random() * .09 }); } }

function drawZombies(dt, time) {
  const k = 1 - Math.exp(-11 * dt); let b = 0, e = 0;
  for (const [id, d] of drawn) if (!S.Z.has(id)) { drawn.delete(id); if (S.ph !== 'lobby') { burst(d.x, KINDS[d.k].size, d.z, S.map === 'town' ? 0x8fbf3f : KINDS[d.k].color, d.k === 3 ? 60 : 12); sound('noise', 1600, 120, .25, .25, tmpS.clone().set(d.x, 1, d.z)); } }
  for (const z of S.Z.values()) {
    let d = drawn.get(z.id); if (!d) { d = { k: z.k, x: z.x, z: z.z, r: z.r, flash: 0, walk: z.id, up: 0, mx: z.hp }; drawn.set(z.id, d); }
    const K = KINDS[z.k], s = K.size, ox = d.x, oz = d.z;
    d.x += (z.x - d.x) * k; d.z += (z.z - d.z) * k; let dr = z.r - d.r; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); d.r += dr * k;
    d.walk += Math.hypot(d.x - ox, d.z - oz) * 4.5 / s; d.flash = Math.max(0, d.flash - dt); d.up = Math.min(1, d.up + dt * 1.6);
    if (b + 6 > MAXZ * 6) break;
    dummy.position.set(d.x, (d.up - 1) * 1.9 * s, d.z); dummy.rotation.set(0, d.r, Math.sin(d.walk) * .06); dummy.scale.setScalar(s); dummy.updateMatrix(); base.copy(dummy.matrix);
    const town = S.map === 'town'; if (d.flash > 0 || !town) { color.setHex(d.flash > 0 ? 0xffffff : K.color); cSkin.copy(color); cShirt.copy(color); cPants.copy(color); } else { cSkin.setHex(SKIN[z.k]); cShirt.setHex(SHIRTS[z.id % 6]); cPants.setHex(PANTS[z.id % 3]); }
    const sw = Math.sin(d.walk) * .55, put = (mesh, i, x, y, zz, sx, sy, sz, rx = 0) => { dummy.position.set(x, y, zz); dummy.rotation.set(rx, 0, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, mat4.multiplyMatrices(base, dummy.matrix)); };
    const leg = (x, a) => put(zBody, b, x, .75 - Math.cos(a) * .37, -Math.sin(a) * .37, .19, .74, .2, a);
    leg(-.14, sw); zBody.setColorAt(b++, cPants); leg(.14, -sw); zBody.setColorAt(b++, cPants);
    put(zBody, b, 0, 1.07, 0, .52, .66, .28, .08); zBody.setColorAt(b++, cShirt);
    put(zBody, b, 0, 1.6, .05, .34, .34, .34); zBody.setColorAt(b++, cSkin);
    const lift = Math.sin(time * 3 + z.id) * .12;
    put(zBody, b, -.32, 1.28, .33, .13, .13, .62, lift); zBody.setColorAt(b++, cSkin); put(zBody, b, .32, 1.28, .33, .13, .13, .62, -lift); zBody.setColorAt(b++, cSkin);
    color.setHex(0xff2020); put(zEyes, e, -.08, 1.65, .225, .08, .06, .03); zEyes.setColorAt(e++, color); put(zEyes, e, .08, 1.65, .225, .08, .06, .03); zEyes.setColorAt(e++, color);
    if (town) { color.setHex(0x1c0505); put(zEyes, e, 0, 1.52, .222, .16, .05 + .05 * Math.max(0, Math.sin(time * 4 + z.id)), .02); zEyes.setColorAt(e++, color); color.setHex(0xff2020); }
    if (z.k > 1) { d.mx = Math.max(d.mx, z.hp); dummy.position.set(d.x, 2.05 * s, d.z); dummy.rotation.set(0, Math.atan2(headPos.x - d.x, headPos.z - d.z), 0); dummy.scale.set(Math.max(.01, 1.1 * z.hp / d.mx), .08, .02); dummy.updateMatrix(); zEyes.setMatrixAt(e, dummy.matrix); zEyes.setColorAt(e++, color); }
    if (Math.random() < dt * .11) moan(d.x, 1.6 * s, d.z, s);
  }
  zBody.count = b; zEyes.count = e; for (const m of [zBody, zEyes]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
}
const mid = V();
function drawEffects(dt) {
  let i = 0;
  for (let j = beams.length - 1; j >= 0; j--) if ((beams[j].t += dt) > .13) beams.splice(j, 1);
  for (const q of beams) { const f = 1 - q.t / .13, w = .022 * q.w * (.4 + f); dummy.position.copy(mid.addVectors(q.a, q.b).multiplyScalar(.5)); dummy.up.set(0, 1, 0); dummy.lookAt(q.b); dummy.scale.set(w, w, q.a.distanceTo(q.b)); dummy.updateMatrix(); beamMesh.setMatrixAt(i, dummy.matrix); beamMesh.setColorAt(i++, color.setHex(q.c).multiplyScalar(f)); }
  beamMesh.count = i; i = 0;
  for (let j = sparks.length - 1; j >= 0; j--) if ((sparks[j].t += dt) > .8) sparks.splice(j, 1);
  for (const s of sparks) { s.v.y -= 9 * dt; s.p.addScaledVector(s.v, dt); if (s.p.y < .04) { s.p.y = .04; s.v.y *= -.4; } dummy.position.copy(s.p); dummy.rotation.set(s.t * 7, s.t * 5, 0); dummy.scale.setScalar(s.s * (1 - s.t / .8)); dummy.updateMatrix(); sparkMesh.setMatrixAt(i, dummy.matrix); sparkMesh.setColorAt(i++, color.setHex(s.c)); }
  sparkMesh.count = i;
  for (const m of [beamMesh, sparkMesh]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
}
const dropMeshes = new Map(), dropMats = DROPS.map(d => ({ solid: new THREE.MeshBasicMaterial({ color: d.color, map: edgeTex }), ray: new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), sign: new THREE.SpriteMaterial({ map: canvasTex(128, 128, (g, w) => write(g, d.icon, w / 2, w / 2, d.icon.length > 1 ? 72 : 100, hex(d.color))), fog: false }) }));
const rayGeo = new THREE.CylinderGeometry(.1, .3, 14, 8, 1, true);
function drawDrops(time) {
  for (const [id, m] of dropMeshes) if (!S.K.has(id)) { scene.remove(m); dropMeshes.delete(id); }
  for (const d of S.K.values()) {
    let m = dropMeshes.get(d.id);
    if (!m) {
      const M = dropMats[d.k], big = d.k === MEGA ? 1.6 : 1; m = new THREE.Group(); part(m, M.solid, 0, .8, 0, .38 * big, .38 * big, .38 * big);
      const r = new THREE.Mesh(rayGeo, M.ray); r.position.y = 7; const s = new THREE.Sprite(M.sign); s.position.y = 1.55; s.scale.setScalar(.7 * big); m.add(r, s); m.position.set(d.x, 0, d.z); if (S.map === 'town') { m.children[1].scale.y = 2.4; m.children[1].position.y = 16.8; } scene.add(m); dropMeshes.set(d.id, m);
      if (S.ph !== 'lobby') { if (d.k === MEGA) { toast('OP MEGA BLASTER LANDED!\nCheck your map', DROPS[MEGA].color, 3); tune([300, 450, 600, 900]); } else { toast(DROPS[d.k].name + ' landed', DROPS[d.k].color, 1.4); sound('sine', 900, 300, .4, .15, V(d.x, 1, d.z)); } }
    }
    m.children[0].rotation.set(time, time * 1.4, 0);
  }
}

/* ---------- lobby buttons you can shoot ---------- */
const lobby = new THREE.Group(); scene.add(lobby);
const buttons = [];
function shootButton(parent, w, h, text, col, x, y, z, act) {
  const l = makeLabel(w, h, Math.round(w * 400), Math.round(h * 400));
  l.set(text, (g, pw, ph) => { g.fillStyle = '#120c33'; g.fillRect(0, 0, pw, ph); g.strokeStyle = hex(col); g.lineWidth = 10; g.strokeRect(5, 5, pw - 10, ph - 10); write(g, text, pw / 2, ph / 2, Math.min(ph * .55, pw / text.length * 1.5), hex(col)); });
  l.mesh.position.set(x, y, z); l.mesh.userData.act = act; parent.add(l.mesh); buttons.push(l.mesh); return l;
}
const pressStart = () => { if (S.ph !== 'lobby' && S.ph !== 'over') return; if (isHost()) startGame(); else net?.send({ t: 'go' }, true); };
shootButton(lobby, 2.2, .7, 'START', 0x39ff88, 0, 1.5, -4, pressStart);
const lobbySign = makeLabel(3.6, 1.35, 1024, 384); lobbySign.mesh.position.set(0, 2.65, -4); lobby.add(lobbySign.mesh);
const padGroup = new THREE.Group(); padGroup.position.set(-3.1, 0, -2.2); padGroup.rotation.y = .75; lobby.add(padGroup);
const padSign = makeLabel(1.5, .5, 600, 200); padSign.mesh.position.set(0, 2.25, 0); padGroup.add(padSign.mesh);
const typeKey = k => { if (joining) return; if (k === 'X') typed = ''; else if (typed.length < 4) typed += k; refreshMenu(); if (typed.length === 4) joinParty(typed); };
['1', '2', '3', '4', '5', '6', '7', '8', '9', 'X', '0'].forEach((k, i) => shootButton(padGroup, .4, .3, k, k === 'X' ? 0xff5c7a : 0x26e6ff, (i % 3 - 1) * .46, 1.8 - Math.floor(i / 3) * .36, 0, () => typeKey(k)));
shootButton(lobby, 1, .3, 'MUSIC', 0x8c7bff, 0, .85, -4, () => $('music').click());
shootButton(padGroup, 1.35, .26, 'LEAVE PARTY', 0xffd166, 0, .38, 0, () => { if (canLeave()) leaveParty(); });
const mapGroup = new THREE.Group(); mapGroup.position.set(3.1, 0, -2.2); mapGroup.rotation.y = -.75; lobby.add(mapGroup);
const mapSign = makeLabel(1.9, .5, 640, 168); mapSign.mesh.position.set(0, 2.15, 0); mapGroup.add(mapSign.mesh);
shootButton(mapGroup, 1.8, .42, 'NEON ARENA', 0xff3df0, 0, 1.6, 0, () => chooseMap('arena'));
shootButton(mapGroup, 1.8, .42, 'ABANDONED TOWN', 0xc9d08a, 0, 1.08, 0, () => chooseMap('town'));
const caster = new THREE.Raycaster();

/* ---------- shooting ---------- */
const dirV = V(), fromV = V();
function fire(from, dir, muzzle) {
  const p = S.P[myId], pw = p?.pw || 0, playing = S.ph === 'wave' || S.ph === 'rest';
  if (p?.dn && playing) return 0;
  if (!playing) {
    caster.set(from, dir); const hit = caster.intersectObjects(buttons)[0];
    beam(muzzle.clone(), hit ? hit.point.clone() : from.clone().addScaledVector(dir, rayWalls(from, dir)), COLORS[me.c]); sound('sawtooth', 900, 180, .1, .07);
    if (hit) { sound('sine', 700, 1100, .12, .2); hit.object.userData.act(); }
    return .3;
  }
  if (!pw) { if (me.ammo < 1) { sound('square', 140, 100, .06, .08); return .35; } me.ammo--; }
  const mega = pw === MEGA, rays = pw === 3 ? [-.07, 0, .07] : [0];
  for (const a of rays) {
    const d = dir.clone(); if (a) d.applyAxisAngle(camera.up, a);
    const wall = rayWalls(from, d), hits = [];
    for (const z of S.Z.values()) {
      const q = drawn.get(z.id); if (!q) continue; const s = KINDS[z.k].size, fat = mega ? .35 : .06;
      const w = .3 * s + fat, hw = .2 * s + fat;
      const tb = rayBox(from, d, q.x - w, 0, q.z - w, q.x + w, 1.42 * s, q.z + w), th = rayBox(from, d, q.x - hw, 1.42 * s, q.z - hw, q.x + hw, 1.8 * s + fat, q.z + hw), t = Math.min(tb, th);
      if (t < wall) hits.push({ t, z, q, head: th <= tb });
    }
    hits.sort((x, y) => x.t - y.t);
    const end = from.clone().addScaledVector(d, mega || !hits.length ? wall : hits[0].t);
    for (const h of mega ? hits : hits.slice(0, 1)) { hitsOut.push([h.z.id, (mega ? 10 : 1) * (h.head ? 2 : 1)]); h.q.flash = .09; const pt = from.clone().addScaledVector(d, h.t); burst(pt.x, pt.y, pt.z, h.head ? 0xffffff : KINDS[h.z.k].color, h.head ? 6 : 3); sound('square', h.head ? 1300 : 520, 200, .06, .08); }
    const c = pw ? DROPS[pw].color : COLORS[me.c], wide = mega ? 5 : 1;
    beam(muzzle.clone(), end, c, wide); if (shotsOut.length < 12) shotsOut.push([...muzzle.toArray(), ...end.toArray(), wide].map(r2));
  }
  if (mega) { sound('sawtooth', 300, 40, .4, .22); sound('noise', 3000, 100, .3, .2); } else sound('sawtooth', 1100, 160, .11, .09);
  return pw === 2 ? .075 : pw === 3 ? .26 : mega ? .42 : .19;
}

/* ---------- controllers, bare hands, keyboard ---------- */
const hands = [0, 1].map(i => {
  const c = renderer.xr.getController(i), h = { c, src: null, side: -1, down: false, wait: 0, turned: false };
  rig.add(c);
  c.addEventListener('connected', e => { h.src = e.data; h.side = e.data.handedness === 'left' ? 0 : 1; h.down = false; guns[h.side].position.set(0, 0, 0); guns[h.side].rotation.set(0, 0, 0); c.add(guns[h.side]); });
  c.addEventListener('disconnected', () => { if (h.side >= 0 && guns[h.side].parent === c) c.remove(guns[h.side]); h.src = null; h.down = false; h.side = -1; });
  c.addEventListener('selectstart', () => { h.down = true; audioOn(); }); c.addEventListener('selectend', () => { h.down = false; });
  return h;
});
function buzz(power, ms) { for (const h of hands) { try { h.src?.gamepad?.hapticActuators?.[0]?.pulse(power, ms); } catch {} } }
const keys = {}; let yaw = 0, pitch = 0, mouse = false, pcWait = 0, onScreen = false;
const isTyping = () => document.activeElement?.tagName === 'INPUT';
addEventListener('keydown', e => { if (onScreen && !isTyping()) keys[e.code] = true; }); addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse = false; });
$('view').addEventListener('mousedown', () => { if (!onScreen) return; mouse = true; if (!document.pointerLockElement) { try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {} } });
addEventListener('mouseup', () => { mouse = false; });
addEventListener('mousemove', e => { if (onScreen && (document.pointerLockElement || e.buttons)) { yaw -= e.movementX * .0024; pitch = clamp(pitch - e.movementY * .0024, -1.5, 1.5); } });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && onScreen) showMenu(true); });

const fwd = V(), moveV = V(), before = V();
function turnRig(a) { camera.getWorldPosition(before); rig.rotation.y += a; rig.updateMatrixWorld(true); camera.getWorldPosition(tv); rig.position.x += before.x - tv.x; rig.position.z += before.z - tv.z; }
function moveStep(dt) {
  const vr = renderer.xr.isPresenting; let mx = 0, mz = 0; moveV.set(0, 0, 0);
  const down = S.P[myId]?.dn && (S.ph === 'wave' || S.ph === 'rest');
  if (vr) {
    for (const h of hands) {
      if (!h.src) continue;
      if (h.src.hand) { if (h.side === 0 && h.down) { h.c.getWorldDirection(fwd).negate(); fwd.y = 0; if (fwd.lengthSq() > .01) moveV.copy(fwd.normalize()); } continue; }
      const ax = h.src.gamepad?.axes; if (!ax) continue; const x = ax[2] ?? ax[0] ?? 0, y = ax[3] ?? ax[1] ?? 0;
      if (h.side === 0) { if (Math.hypot(x, y) > .15) { mx = x; mz = y; } } else if (Math.abs(x) > .65) { if (!h.turned) { h.turned = true; turnRig(-Math.sign(x) * Math.PI / 6); } } else if (Math.abs(x) < .4) h.turned = false;
    }
  } else if (onScreen) {
    mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0); mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    camera.position.set(0, down ? .6 : 1.65, 0); camera.rotation.set(pitch, yaw, 0);
  }
  if (mx || mz) { camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); moveV.set(-fwd.z * mx - fwd.x * mz, 0, fwd.x * mx - fwd.z * mz); if (moveV.length() > 1) moveV.normalize(); }
  if (down) moveV.set(0, 0, 0);
  me.moving = moveV.length(); rig.position.addScaledVector(moveV, 3 * dt); rig.updateMatrixWorld(true);
  camera.getWorldPosition(headPos); tv.copy(headPos); pushOut(tv, .28);
  rig.position.x += tv.x - headPos.x; rig.position.z += tv.z - headPos.z; rig.updateMatrixWorld(true); headPos.x = tv.x; headPos.z = tv.z; camera.getWorldQuaternion(headQ);
}
const muzzle = V();
function shootStep(dt) {
  if (renderer.xr.isPresenting) {
    for (const h of hands) {
      h.wait -= dt; if (!h.src || !h.down || h.wait > 0 || (h.src.hand && h.side === 0)) continue;
      h.c.getWorldPosition(fromV); h.c.getWorldDirection(dirV).negate(); muzzle.copy(fromV).addScaledVector(dirV, .2);
      const w = fire(fromV, dirV, muzzle); if (!w) continue; h.wait = w; if (S.ph !== 'wave' && S.ph !== 'rest') h.down = false;
      try { h.src.gamepad?.hapticActuators?.[0]?.pulse(.4, 35); } catch {}
    }
  } else if (onScreen) {
    pcWait -= dt; if ((!mouse && !keys.Space) || pcWait > 0) return;
    camera.getWorldDirection(dirV); muzzle.set(.22, -.17, -.7); camera.localToWorld(muzzle); const w = fire(headPos, dirV, muzzle); if (w) pcWait = w;
    if (S.ph !== 'wave' && S.ph !== 'rest') { mouse = false; keys.Space = false; }
  }
}

/* ---------- map, signs and messages ---------- */
const mapC = $('map'), mg = mapC.getContext('2d'), mapTex = new THREE.CanvasTexture(mapC); mapTex.colorSpace = THREE.SRGBColorSpace;
const over = { transparent: true, depthTest: false, depthWrite: false, fog: false };
const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(.3, .3), new THREE.MeshBasicMaterial({ map: mapTex, ...over })); mapMesh.position.set(-.36, -.3, -1); mapMesh.rotation.y = .25;
const statL = makeLabel(.34, .17, 384, 192, over); statL.mesh.position.set(.34, -.33, -1); statL.mesh.rotation.y = -.25;
const toastL = makeLabel(1.1, .28, 1024, 256, over); toastL.mesh.position.set(0, .24, -1.4);
const red = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0xff1030, opacity: 0, ...over })); red.position.z = -.9;
const blink = new THREE.Mesh(new THREE.RingGeometry(.62, 3, 40), new THREE.MeshBasicMaterial({ color: 0, opacity: 0, ...over })); blink.position.z = -.9;
[blink, red, mapMesh, statL.mesh, toastL.mesh].forEach((m, i) => { m.renderOrder = 100 + i; camera.add(m); });
const board = makeLabel(9, 3, 1024, 341); board.mesh.position.set(0, 5.8, -HALF); const board2 = new THREE.Mesh(board.mesh.geometry, board.mesh.material); board2.position.set(0, 5.8, HALF); board2.rotation.y = Math.PI; scene.add(board.mesh, board2);

let toastT = 0, toastText = '', toastColor = 0;
function toast(text, col = 0xffffff, sec = 2) { toastText = text; toastColor = col; toastT = sec; $('toast').textContent = text; $('toast').style.color = hex(col); toastL.set(text + col, (g, w, h) => { const L = text.split('\n'); L.forEach((s, i) => write(g, s, w / 2, h / 2 + (i - (L.length - 1) / 2) * 84, Math.min(80, w / s.length * 1.7), hex(col))); }); }
function drawMap(time) {
  const w = 256, c = w / 2, sc = S.map === 'town' ? 4 : 5.6; te.setFromQuaternion(headQ, 'YXZ');
  mg.clearRect(0, 0, w, w); mg.save(); mg.beginPath(); mg.arc(c, c, 124, 0, 7); mg.fillStyle = '#070418dd'; mg.fill(); mg.clip();
  mg.translate(c, c); mg.rotate(te.y); mg.scale(sc, sc); mg.translate(-headPos.x, -headPos.z);
  mg.strokeStyle = '#8c7bff'; mg.lineWidth = .4; mg.strokeRect(-HALF, -HALF, N, N); mg.fillStyle = '#4b3fa8'; for (const [x0, z0, x1, z1] of walls) mg.fillRect(x0, z0, x1 - x0, z1 - z0);
  mg.fillStyle = '#ff3b4e'; for (const z of S.Z.values()) { mg.beginPath(); mg.arc(z.x, z.z, .55 * KINDS[z.k].size, 0, 7); mg.fill(); }
  mg.restore();
  const cos = Math.cos(te.y), sin = Math.sin(te.y), spot = (x, z, rim) => { const dx = (x - headPos.x) * sc, dz = (z - headPos.z) * sc; let a = dx * cos - dz * sin, b = dx * sin + dz * cos; const l = Math.hypot(a, b); if (l > rim) { a *= rim / l; b *= rim / l; } return [c + a, c + b]; };
  for (const [id, r] of remotes) { if (!live(id)) continue; const [x, y] = spot(r.head.x, r.head.z, 114); mg.fillStyle = S.P[id]?.dn ? '#ffffff' : hex(COLORS[r.c]); mg.beginPath(); mg.arc(x, y, 7, 0, 7); mg.fill(); }
  for (const d of S.K.values()) { const [x, y] = spot(d.x, d.z, 106), D = DROPS[d.k], big = d.k === MEGA ? 16 + Math.sin(time * 8) * 3 : 12; mg.fillStyle = hex(D.color); mg.beginPath(); mg.arc(x, y, big, 0, 7); mg.fill(); write(mg, D.icon, x, y + 1, 17, '#05030f'); }
  mg.fillStyle = '#fff'; mg.beginPath(); mg.moveTo(c, c - 11); mg.lineTo(c + 8, c + 8); mg.lineTo(c - 8, c + 8); mg.fill();
  mg.strokeStyle = '#26e6ff'; mg.lineWidth = 5; mg.beginPath(); mg.arc(c, c, 124, 0, 7); mg.stroke(); mapTex.needsUpdate = true;
}
let signT = 0;
function signs(time) {
  const p = S.P[myId] || newP(), ids = activeIds(), solo = ids.length < 2, playing = S.ph === 'wave' || S.ph === 'rest';
  const gun = p.pw ? `${DROPS[p.pw].name} ${Math.ceil(p.pt)}s` : `Ammo ${Math.floor(me.ammo)}`, left = S.sp + S.boss + S.Z.size;
  statL.set([Math.round(p.hp), gun, playing, S.w, left, p.lv, solo].join(), (g, w) => {
    g.fillStyle = '#070418cc'; g.fillRect(0, 0, w, 192); g.fillStyle = '#33204a'; g.fillRect(14, 14, w - 28, 34); g.fillStyle = p.hp > 35 ? '#39ff88' : '#ff3b4e'; g.fillRect(14, 14, (w - 28) * p.hp / 100, 34);
    write(g, gun, 14, 82, Math.min(42, 620 / gun.length), p.pw ? hex(DROPS[p.pw].color) : me.ammo < 20 ? '#ff6b81' : '#26e6ff', 'left'); write(g, playing ? `Wave ${S.w}   Zombies ${left}` : 'Shoot START', 14, 126, 30, '#fff', 'left'); if (playing && solo) write(g, `Extra lives ${p.lv}`, 14, 166, 28, '#ffd166', 'left');
  });
  $('stats').textContent = playing ? `Health ${Math.round(p.hp)}\n${gun}\nWave ${S.w} · ${left} left${solo ? `\nExtra lives ${p.lv}` : ''}` : 'Shoot START to begin';
  const rows = Object.keys(S.P).filter(live).map(id => ({ n: nameOf(id), c: COLORS[id === myId ? me.c : remotes.get(id)?.c || 0], s: S.P[id].sc, k: S.P[id].ki, d: S.P[id].dn })).sort((a, b) => b.s - a.s).slice(0, 8);
  const code = net ? net.code : '----', title = S.ph === 'over' ? `You got to wave ${S.w}` : S.ph === 'rest' ? `Next wave in ${Math.ceil(S.tm)}` : S.ph === 'wave' ? `Wave ${S.w}` : 'NEON ZOMBIES';
  board.set(JSON.stringify([rows, code, title]), (g, w) => { write(g, title, 30, 50, 60, '#39ff88', 'left'); write(g, 'Party ' + code, w - 30, 50, 48, '#26e6ff', 'right'); rows.forEach((r, i) => { const x = i < 4 ? 30 : w / 2 + 20, y = 125 + (i % 4) * 56; write(g, r.n + (r.d ? ' (down)' : ''), x, y, 38, hex(r.c), 'left'); write(g, String(r.s), x + 440, y, 38, '#fff', 'right'); }); });
  lobby.visible = !playing; board.mesh.visible = playing; // it would sit right behind the party code
  if (lobby.visible) {
    const sub = S.ph === 'over' ? `Wave ${S.w}  ·  Your score ${p.sc}` : ids.length > 1 ? `${ids.length} players in this party` : 'Start alone, or wait for friends';
    lobbySign.set([code, S.ph, sub, netNote].join(), (g, w) => { write(g, S.ph === 'over' ? 'GAME OVER' : 'Party code', w / 2, 60, 70, S.ph === 'over' ? '#ff3b4e' : '#9fb4ff'); write(g, code, w / 2, 190, 170, '#26e6ff'); write(g, net ? sub : netNote, w / 2, 325, 50, '#fff'); });
    const own = !net || net.code === ownCode;
    padSign.set([typed, joining, sayText, own].join(), (g, w) => { write(g, joining ? 'Joining...' : "Friend's code", w / 2, 50, 52, '#ffd166'); write(g, typed.padEnd(4, '_').split('').join(' '), w / 2, 138, 96, '#fff'); });
  }
  if (onScreen || renderer.xr.isPresenting) drawMap(time);
}

/* ---------- menu ---------- */
function refreshMenu() {
  $('code').textContent = net ? net.code : '····'; $('typed').value = typed; $('leave').hidden = !canLeave();
  if (!sayText || netNote) $('msg').textContent = sayText || netNote;
}
let listKey = '';
function people() { const L = [...(me.screen ? [] : [[me.name + ' (you)', me.c]]), ...[...remotes].filter(([id]) => live(id)).map(([, r]) => [r.name, r.c])], k = JSON.stringify(L); if (k === listKey) return; listKey = k; $('people').replaceChildren(...L.map(([n, c]) => { const li = document.createElement('li'); li.textContent = n; li.style.borderColor = hex(COLORS[c]); return li; })); }
function showMenu(on) {
  $('menu').hidden = !on; onScreen = !on && !renderer.xr.isPresenting; $('hud').hidden = !onScreen; $('pc').textContent = S.ph === 'lobby' || S.ph === 'over' ? 'Play on this screen' : 'Keep playing';
  for (const m of [mapMesh, statL.mesh]) m.visible = renderer.xr.isPresenting; toastL.mesh.visible = renderer.xr.isPresenting;
  if (onScreen) { camera.add(guns[1]); guns[1].position.set(.22, -.2, -.5); guns[1].rotation.set(0, 0, 0); } mouse = false;
}
$('pad').append(...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Join'].map(k => { const b = document.createElement('button'); b.textContent = k; b.onclick = () => { audioOn(); if (k === 'Clear') typeKey('X'); else if (k === 'Join') joinParty(typed); else typeKey(k); }; return b; }));
$('typed').oninput = e => { typed = e.target.value.replace(/\D/g, '').slice(0, 4); refreshMenu(); if (typed.length === 4) joinParty(typed); };
$('name').value = me.name; $('name').oninput = e => { me.name = e.target.value.trim().slice(0, 12) || 'Player'; save('name', me.name); };
const musicText = () => { $('music').textContent = musicOn ? 'Music: on' : 'Music: off'; }; musicText();
$('music').onclick = () => { musicOn = !musicOn; save('music', musicOn ? 'on' : 'off'); audioOn(); musicText(); };
$('leave').onclick = leaveParty;
$('pc').onclick = () => { audioOn(); document.activeElement?.blur(); showMenu(false); try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {} };
$('vr').onclick = async () => {
  audioOn();
  try {
    const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] });
    s.addEventListener('end', () => { setTimeout(() => { camera.position.set(0, 1.65, 0); rig.rotation.y = 0; resize(); showMenu(true); }, 50); });
    await renderer.xr.setSession(s); showMenu(false);
  } catch (e) { console.warn(e); say("VR didn't start: " + e.message); }
};
if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(ok => { $('vr').disabled = !ok; if (!ok) $('vr').textContent = 'VR: open on a Quest'; }); else $('vr').textContent = 'VR: open on a Quest';

/* ---------- maps ---------- */
const MAPS = { arena: 'Neon Arena', town: 'Abandoned Town' }, arenaWalls = [...walls];
let town = null;
function setMap(m) {
  if (!MAPS[m] || m === S.map) return;
  if (m === 'town' && !town) { town = buildTown(); scene.add(town.group); }
  S.map = m; const T = m === 'town'; HALF = T ? town.half : 18; walls.length = 0; walls.push(...(T ? town.walls : arenaWalls)); makeGrid();
  arenaG.visible = !T; if (town) town.group.visible = T;
  const look = T ? townLook : arenaLook; zBody.geometry = look.geo; zBody.material = look.mat;
  board.mesh.position.set(0, T ? 8 : 5.8, T ? -19.9 : -18); board2.position.set(0, T ? 8 : 5.8, T ? 20 : 18);
  applyFog(); if (!me.screen) goHome(); mapButtons();
}
function applyFog() { const T = S.map === 'town', c = T ? 0x1a2a31 : 0x05030f; scene.background.setHex(T ? 0x0a1218 : c); scene.fog.color.setHex(c); scene.fog.near = me.screen ? (T ? 110 : 60) : T ? 10 : 18; scene.fog.far = me.screen ? (T ? 260 : 140) : T ? 74 : 60; }
function chooseMap(m) { // anybody can pick, the host changes it for everyone
  if (!MAPS[m] || (S.ph !== 'lobby' && S.ph !== 'over')) return;
  if (isHost()) { setMap(m); save('map', m); } else net?.send({ t: 'map', m }, true);
}
function mapButtons() { for (const b of document.querySelectorAll('[data-map]')) b.setAttribute('aria-pressed', b.dataset.map === S.map); mapSign.set(S.map, (g, w, h) => { write(g, 'Map', w / 2, 40, 48, '#ffd166'); write(g, MAPS[S.map], w / 2, 112, 66, '#fff'); }); }
for (const b of document.querySelectorAll('[data-map]')) b.onclick = () => { audioOn(); chooseMap(b.dataset.map); };

/* ---------- party screen: makes the party, shows the fight from above, doesn't play ---------- */
let awake = null;
function setScreen(on) {
  me.screen = on; showMenu(!on); $('party').hidden = !on; panelKey = '';
  if (on) { onScreen = false; $('hud').hidden = true; delete S.P[myId]; for (const g of guns) g.removeFromParent(); document.exitPointerLock?.(); navigator.wakeLock?.request('screen').then(l => { awake = l; }).catch(() => {}); } else { awake?.release(); awake = null; goHome(); }
  applyFog(); net?.track();
}
function screenView(t) {
  // keep the arena clear of the panel on the left
  const a = Math.sin(t * .08) * .35; rig.position.set(0, 0, 0); rig.rotation.y = 0;
  const T = S.map === 'town'; camera.position.set(Math.sin(a) * (T ? 38 : 25), T ? 76 : 27, Math.cos(a) * (T ? 38 : 25)); camera.lookAt(0, 0, 0); camera.translateX(T ? -15 : -6); rig.updateMatrixWorld(true);
  camera.getWorldPosition(headPos); camera.getWorldQuaternion(headQ);
}
let panelKey = '';
function partyPanel() {
  const ids = Object.keys(S.P).filter(live), playing = S.ph === 'wave' || S.ph === 'rest', left = S.sp + S.boss + S.Z.size;
  const state = S.ph === 'wave' ? `Wave ${S.w}: ${left} zombies left` : S.ph === 'rest' ? `Next wave in ${Math.ceil(S.tm)}` : S.ph === 'over' ? `Game over! You got to wave ${S.w}` : ids.length ? 'Ready to start' : 'Waiting for players';
  const rows = ids.map(id => ({ n: nameOf(id), c: hex(COLORS[id === myId ? me.c : remotes.get(id)?.c || 0]), s: S.P[id].dn && playing ? 'DOWN' : S.ph === 'lobby' ? 'ready' : `${S.P[id].sc} points` }));
  const k = JSON.stringify([state, rows, net?.code, playing]); if (k === panelKey) return; panelKey = k;
  $('pstate').textContent = state; $('pcode').textContent = net ? net.code : '----'; $('pstart').disabled = playing || !ids.length; $('pstart').textContent = S.ph === 'over' ? 'PLAY AGAIN' : 'START';
  $('plist').replaceChildren(...rows.map(r => { const li = document.createElement('li'), s = document.createElement('span'); li.textContent = r.n; li.style.color = r.c; s.textContent = r.s; li.append(s); return li; }));
}
$('screen').onclick = () => { audioOn(); setScreen(true); };
$('pback').onclick = () => setScreen(false);
$('pstart').onclick = pressStart;

/* ---------- control panel: who is online, and naming the headsets ---------- */
const isQuest = /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent), cameAt = Date.now();
let wasVR = false, headsets = null, toldKey = '', panelOpen = false;
const cards = new Map(); // headset -> its row on the panel
function setName(n) { n = n.trim().slice(0, 12); if (!n) return; me.name = n; save('name', n); $('name').value = n; net?.track(); tellHeadsets(); }
openHeadsets(dev, n => { if (n.trim() && n.trim().slice(0, 12) !== me.name) { setName(n); toast('This headset is now called\n' + me.name, 0x39ff88, 3); } }).then(h => { headsets = h; });
async function openPanel() {
  if (panelOpen) return; panelOpen = true;
  // the panel is a normal page with a keyboard, so a headset steps out of VR for it
  if (renderer.xr.isPresenting) { try { await renderer.xr.getSession().end(); } catch {} await new Promise(r => setTimeout(r, 200)); }
  setScreen(true); $('party').hidden = true; $('control').hidden = false; $('control').scrollTop = 0; $('typed').blur(); drawPanel();
}
$('cback').onclick = () => { panelOpen = false; $('control').hidden = true; setScreen(false); };
function tellHeadsets() {
  if (renderer.xr.isPresenting) wasVR = true;
  const doing = asleep() ? 'z' : panelOpen ? 'c' : me.screen ? 's' : S.ph === 'wave' || S.ph === 'rest' ? 'p' : 'l';
  const m = { n: me.name, t: cameAt, q: isQuest || wasVR ? 1 : 0, v: renderer.xr.isPresenting ? 1 : 0, c: net?.code || '', s: doing }, k = JSON.stringify(m);
  if (headsets && k !== toldKey) { toldKey = k; headsets.say(m); }
  if (panelOpen) drawPanel();
}
setInterval(tellHeadsets, 1000); document.addEventListener('visibilitychange', tellHeadsets);
const DOING = { z: 'Asleep or in the background', c: 'Looking at the control panel', s: 'Being the party screen', p: 'Playing', l: 'In the lobby' };
function makeCard(d) {
  const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
  const c = { li: el('li', ''), who: el('span', 'who'), kind: el('span', 'kind'), now: el('div', 'now'), form: el('form', ''), box: el('input', ''), btn: el('button', ''), want: '', until: 0 }, top = el('div', 'top');
  c.box.maxLength = 12; c.box.autocomplete = 'off'; c.box.placeholder = 'New name'; c.btn.textContent = 'Save name';
  c.form.onsubmit = e => { e.preventDefault(); const n = c.box.value.trim(); if (!n) return c.box.focus(); c.want = n; c.until = now() + 6; headsets.rename(d, n); c.box.value = ''; c.box.blur(); drawPanel(); };
  top.append(c.who, c.kind); c.form.append(c.box, c.btn); c.li.append(top, c.now, c.form); return c;
}
function drawPanel() {
  const all = headsets?.on ? headsets.all() : [], q = all.filter(h => h.q).length, rest = all.length - q;
  $('ccount').textContent = !headsets?.on ? 'Connecting...' : `${q} headset${q === 1 ? '' : 's'} online`;
  $('cextra').textContent = !rest ? '' : `and ${rest} computer${rest === 1 ? ' or phone' : 's or phones'}`;
  if (!headsets?.on) return;
  for (const [d, c] of cards) if (!all.some(h => h.d === d)) { c.li.remove(); cards.delete(d); }
  all.forEach((h, i) => {
    let c = cards.get(h.d); if (!c) cards.set(h.d, c = makeCard(h.d));
    const name = String(h.n || 'No name').slice(0, 12), code = /^\d{4}$/.test(h.c) ? ` · Party ${h.c}` : '';
    if (c.want === name) c.want = '';
    c.who.textContent = name + (h.d === dev ? ' (this one)' : ''); c.kind.textContent = h.q ? (h.v ? 'Headset, in VR' : 'Headset') : 'Computer or phone';
    c.now.textContent = c.want ? (now() < c.until ? 'Saving the name...' : "The name didn't get there. Wake that headset up and try again.") : (DOING[h.s] || 'Online') + code;
    c.now.classList.toggle('zz', !!c.want || h.s === 'z'); c.box.setAttribute('aria-label', 'New name for ' + name);
    if ($('clist').children[i] !== c.li) $('clist').insertBefore(c.li, $('clist').children[i] || null);
  });
}

/* ---------- every frame ---------- */
const spot = Math.random() * 6.3; camera.position.set(0, 1.65, 0);
function goHome() { // stand in front of the START button, wherever in the room you really are
  rig.updateMatrixWorld(true); camera.getWorldPosition(tv);
  rig.position.x += Math.cos(spot) * 1.2 - tv.x; rig.position.z += 1.6 + Math.sin(spot) * 1.2 - tv.z;
}
goHome();
// opened as a Quest app: go straight into VR
navigator.xr?.addEventListener?.('sessiongranted', () => { if (!renderer.xr.isPresenting) $('vr').click(); });
let last = now(), lastPh = '', lastWave = 0;
function frame() {
  const t = now(); let dt = t - last; last = t;
  if (dt > 1) heardHost = t; // this headset was asleep: listen before taking over
  dt = Math.min(dt, .1);
  if (me.screen) screenView(t); else { moveStep(dt); shootStep(dt); }
  if (isHost()) hostStep(dt);
  netStep(dt);
  // what happened to me?
  const p = S.P[myId];
  if (p) {
    if (p.hp < me.prevHp - 3) { me.flash = .5; sound('noise', 500, 60, .3, .5); buzz(1, 150); } me.prevHp = p.hp;
    if (p.dn && !me.wasDown) { tune([400, 300, 200]); } if (p.dn && (S.ph === 'wave' || S.ph === 'rest')) toast(activeIds().length > 1 ? "You're down!\nA friend can stand by you" : p.lv > 0 ? 'Getting back up...' : "You're down!", 0xff6b81, .4); me.wasDown = !!p.dn;
  }
  me.ammo = Math.min(MAX_AMMO, me.ammo < 25 ? me.ammo + 1.6 * dt : me.ammo); // never stuck with nothing
  if (S.ph !== lastPh || S.w !== lastWave) {
    if (S.ph === 'wave') { toast(`Wave ${S.w}` + (S.w % 5 === 0 ? '\nBOSS!' : ''), 0x39ff88, 2.5); tune([330, 440, 550]); }
    if (S.ph === 'rest' && lastPh === 'wave') { toast('Wave clear!  +40 ammo', 0x39ff88, 2.5); me.ammo = Math.min(MAX_AMMO, me.ammo + 40); tune([550, 660, 880]); }
    if (S.ph === 'rest' && lastPh !== 'wave') { me.ammo = START_AMMO; me.prevHp = 100; toast('Get ready!', 0xffd166, 2.5); }
    if (S.ph === 'over') { if (!me.screen) goHome(); toast('Game over', 0xff3b4e, 3); tune([400, 350, 300, 200]); }
    lastPh = S.ph; lastWave = S.w;
  }
  if (toastT > 0 && (toastT -= dt) <= 0) { $('toast').textContent = ''; toastL.set('', () => {}); }
  me.flash = Math.max(0, me.flash - dt); red.material.opacity = p?.dn && S.ph !== 'over' ? .3 : me.flash * .7; red.visible = red.material.opacity > 0;
  blink.material.opacity += ((renderer.xr.isPresenting && me.moving > .1 ? .85 : 0) - blink.material.opacity) * Math.min(1, dt * 8); blink.visible = blink.material.opacity > .02;
  if (S.map === 'town') town.update(t);
  drawZombies(dt, t); drawDrops(t); drawRemotes(dt); drawEffects(dt); paintGuns();
  if ((signT -= dt) <= 0) { signT = .14; signs(t); people(); if (me.screen) partyPanel(); }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
addEventListener('pagehide', () => { list?.say(null); headsets?.say(null); net?.close(); }); // leave right away when the page closes
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
mapButtons(); if (load('map') === 'town') setMap('town');
showMenu(true); begin();
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.__nz = { get headsets() { return headsets; }, setMap, chooseMap, voices, drawn, S, me, remotes, rig, camera, frame, addDrop, startGame, joinParty, fire, renderer, hitsOut: () => hitsOut, look: (y, p) => { yaw = y; pitch = p; }, get net() { return net; }, get host() { return hostId; }, get id() { return myId; }, hands };
