// Plays the whole site in VR: the page becomes a giant screen, controllers become the keys and the pointer.
// This has to load before the games, because it takes over their frame clock.
(function () {
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  const testing = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]vrtest/.test(location.search);
  let on = false, inXR = false, T = null;

  /* ---------- the frame clock: a headset stops the page's own one ---------- */
  const nativeFrame = window.requestAnimationFrame.bind(window), waiting = new Map();
  let frameId = 0, armed = false;
  const arm = () => { if (!armed) { armed = true; nativeFrame(t => { armed = false; if (!inXR) runFrames(t); }); } };
  function runFrames(t) {
    for (const [id, fn] of [...waiting]) if (waiting.delete(id)) { try { fn(t); } catch (e) { console.error(e); } }
    if (!inXR && waiting.size) arm();
  }
  window.requestAnimationFrame = fn => { waiting.set(++frameId, fn); if (!inXR) arm(); return frameId; };
  window.cancelAnimationFrame = id => { waiting.delete(id); };

  // Putting the headset in VR can look like leaving the page. Don't let the games pause for that.
  for (const ev of ['blur', 'visibilitychange']) addEventListener(ev, e => { if (inXR && (e.target === window || e.target === document)) e.stopImmediatePropagation(); }, true);

  // Made-up pointers can't be captured by the browser, so remember who asked.
  const pointers = [0, 1].map(i => ({ id: 9001 + i, x: 0, y: 0, el: null, down: null, grab: null, hover: null }));
  const capture = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { const p = pointers.find(p => p.id === id); if (p) p.grab = this; else capture.call(this, id); };

  /* ---------- drawing the page onto a picture ---------- */
  const pic = document.createElement('canvas'), g = pic.getContext('2d');
  let scale = 1, dirty = true, live = null, liveBox = null;
  const seen = c => c && c !== 'transparent' && !/, 0\)$/.test(c);
  function box(r, cs) {
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
    if (seen(cs.backgroundColor)) { g.fillStyle = cs.backgroundColor; g.beginPath(); g.roundRect(r.left, r.top, r.width, r.height, rad); g.fill(); }
    const w = ['Top', 'Right', 'Bottom', 'Left'].map(s => cs['border' + s + 'Style'] === 'none' ? 0 : parseFloat(cs['border' + s + 'Width']) || 0);
    if (w[0] && w.every(n => n === w[0])) { if (seen(cs.borderTopColor)) { g.strokeStyle = cs.borderTopColor; g.lineWidth = w[0]; g.beginPath(); g.roundRect(r.left + w[0] / 2, r.top + w[0] / 2, r.width - w[0], r.height - w[0], Math.max(0, rad - w[0] / 2)); g.stroke(); } }
    else {
      if (w[0]) { g.fillStyle = cs.borderTopColor; g.fillRect(r.left, r.top, r.width, w[0]); }
      if (w[2]) { g.fillStyle = cs.borderBottomColor; g.fillRect(r.left, r.bottom - w[2], r.width, w[2]); }
      if (w[3]) { g.fillStyle = cs.borderLeftColor; g.fillRect(r.left, r.top, w[3], r.height); }
    }
  }
  function pen(cs) { g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; g.fillStyle = cs.color; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; }
  function line(text, r, cs) {
    const m = g.measureText(text), up = m.fontBoundingBoxAscent, dn = m.fontBoundingBoxDescent, y = r.top + (r.height - up - dn) / 2 + up;
    g.fillText(text, r.left, y);
    if (cs.textDecorationLine.includes('underline')) g.fillRect(r.left, y + 2, r.width, 1.5);
  }
  const range = document.createRange();
  function words(node, cs) {
    if (!node.data.trim()) return;
    pen(cs); range.selectNodeContents(node);
    const all = range.getClientRects();
    if (!all.length) return;
    if (all.length === 1) return line(node.data.replace(/\s+/g, ' ').trim(), all[0], cs);
    let row = null; // more than one line: put the words back together line by line
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const r = range.getClientRects()[0]; if (!r) continue;
      if (row && Math.abs(row.r.top - r.top) < 3) row.text += ' ' + m[0];
      else { if (row) line(row.text, row.r, cs); row = { text: m[0], r }; }
    }
    if (row) line(row.text, row.r, cs);
  }
  function control(el, r, cs) {
    const kind = el.tagName === 'INPUT' ? el.type : el.tagName.toLowerCase();
    if (kind === 'checkbox') {
      g.fillStyle = el.checked ? '#1f49d8' : '#fff'; g.strokeStyle = '#525a80'; g.lineWidth = 2; g.beginPath(); g.roundRect(r.left + 1, r.top + 1, r.width - 2, r.height - 2, 4); g.fill(); g.stroke();
      if (el.checked) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(r.left + r.width * .24, r.top + r.height * .52); g.lineTo(r.left + r.width * .44, r.top + r.height * .72); g.lineTo(r.left + r.width * .78, r.top + r.height * .3); g.stroke(); }
      return;
    }
    if (kind === 'range') {
      const lo = +el.min || 0, hi = el.max === '' ? 100 : +el.max, k = (el.value - lo) / (hi - lo || 1), y = r.top + r.height / 2, x = r.left + 9 + k * (r.width - 18);
      g.fillStyle = '#c3cff2'; g.fillRect(r.left, y - 3, r.width, 6); g.fillStyle = '#1f49d8'; g.fillRect(r.left, y - 3, x - r.left, 6); g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); return;
    }
    box(r, cs);
    if (kind === 'color') { g.fillStyle = el.value; g.fillRect(r.left + 5, r.top + 5, r.width - 10, r.height - 10); return; }
    let text = kind === 'select' ? (el.selectedOptions[0] || {}).text || '' : kind === 'password' ? '•'.repeat(el.value.length) : kind === 'file' ? 'Pick a file outside VR' : el.value;
    pen(cs); if (!text) { text = el.placeholder || ''; g.globalAlpha *= .55; }
    const typing = el === document.activeElement && isText(el), pad = parseFloat(cs.paddingLeft) || 0, room = r.width - pad * 2, h = parseFloat(cs.fontSize) * 1.35;
    g.beginPath(); g.rect(r.left, r.top, r.width, r.height); g.clip();
    if (kind === 'textarea') { let y = r.top + h, row = ''; for (const w of text.split(/\s+/)) { if (row && g.measureText(row + ' ' + w).width > room) { g.fillText(row, r.left + pad, y); y += h; row = w; } else row = row ? row + ' ' + w : w; } g.fillText(row, r.left + pad, y); return; }
    const wide = g.measureText(text).width, x = cs.textAlign === 'center' ? r.left + (r.width - wide) / 2 : r.left + pad - (typing ? Math.max(0, wide - room) : 0);
    g.textBaseline = 'middle'; g.fillText(text, x, r.top + r.height / 2 + 1);
    if (typing) { g.globalAlpha = 1; g.fillRect((el.value ? x + wide : x) + 2, r.top + 7, 2, r.height - 14); }
    if (kind === 'select') { g.textAlign = 'right'; g.fillText('▾', r.right - pad, r.top + r.height / 2); }
  }
  let tops = [];
  function draw(el, clip) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.clipPath !== 'none') return;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && (r.right <= clip.l || r.left >= clip.r || r.bottom <= clip.t || r.top >= clip.b)) return;
    g.save(); g.globalAlpha *= +cs.opacity;
    const tag = el.tagName;
    if (tag === 'CANVAS' || tag === 'IMG') {
      if (el === live) { // the game itself has its own picture, so leave a window for it
        const l = Math.max(r.left, clip.l), t = Math.max(r.top, clip.t), rr = Math.min(r.right, clip.r), b = Math.min(r.bottom, clip.b);
        liveBox = { l, t, r: rr, b, u0: (l - r.left) / r.width, u1: (rr - r.left) / r.width, v0: (t - r.top) / r.height, v1: (b - r.top) / r.height }; g.clearRect(l, t, rr - l, b - t);
      } else {
        const w = el.width, h = el.height; box(r, cs);
        if (w && h && r.width && r.height) {
          g.beginPath(); g.roundRect(r.left, r.top, r.width, r.height, Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2)); g.clip(); g.imageSmoothingEnabled = cs.imageRendering !== 'pixelated';
          const k = cs.objectFit === 'cover' ? Math.max(r.width / w, r.height / h) : 0, sw = k ? r.width / k : w, sh = k ? r.height / k : h;
          try { g.drawImage(el, (w - sw) / 2, (h - sh) / 2, sw, sh, r.left, r.top, r.width, r.height); } catch { }
        }
      }
    } else if (tag === 'IFRAME') {
      g.fillStyle = '#1d1b3a'; g.fillRect(r.left, r.top, r.width, r.height); g.fillStyle = '#fff'; g.font = '800 26px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('This game came from another site, so it can\'t show in VR.', r.left + r.width / 2, r.top + r.height / 2 - 18); g.fillText('Leave VR to play it.', r.left + r.width / 2, r.top + r.height / 2 + 18);
    } else if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) control(el, r, cs);
    else {
      if (el !== document.body) box(r, cs);
      let inside = clip;
      if (el !== document.body && cs.overflowY !== 'visible') { inside = { l: Math.max(clip.l, r.left), t: Math.max(clip.t, r.top), r: Math.min(clip.r, r.right), b: Math.min(clip.b, r.bottom) }; g.beginPath(); g.rect(inside.l, inside.t, Math.max(0, inside.r - inside.l), Math.max(0, inside.b - inside.t)); g.clip(); }
      for (const k of el.childNodes) {
        if (k.nodeType === 3) words(k, cs);
        else if (k.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(k.tagName)) { if (k.tagName === 'DIALOG' || k.id === 'toast') { if (k.tagName !== 'DIALOG' || k.open) tops.push(k); } else draw(k, inside); }
      }
    }
    g.restore();
  }
  function findLive() {
    const all = document.querySelectorAll('canvas.screen'), c = all[all.length - 1] || null;
    return c && c.getClientRects().length ? c : null;
  }
  function paintPage() {
    dirty = false; const W = innerWidth, H = innerHeight; scale = Math.min(2, 2048 / W);
    const w = Math.round(W * scale), h = Math.round(H * scale), resized = pic.width !== w || pic.height !== h;
    if (resized) { pic.width = w; pic.height = h; }
    live = findLive(); liveBox = null; tops = [];
    g.setTransform(scale, 0, 0, scale, 0, 0); g.globalAlpha = 1; g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, W, H);
    const all = { l: 0, t: 0, r: W, b: H };
    draw(document.body, all);
    for (const d of tops.splice(0).sort((a, b) => (a.id === 'toast') - (b.id === 'toast'))) { if (d.tagName === 'DIALOG') { g.fillStyle = 'rgba(20, 24, 70, .65)'; g.fillRect(0, 0, W, H); } draw(d, all); }
    for (const p of pointers) if (p.hover && p.hover.isConnected) { const r = p.hover.getBoundingClientRect(); g.strokeStyle = '#ffd23f'; g.lineWidth = 4; g.beginPath(); g.roundRect(r.left - 3, r.top - 3, r.width + 6, r.height + 6, 12); g.stroke(); }
    return resized;
  }

  /* ---------- pressing things on the page ---------- */
  const isText = el => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|range|color|file|radio|button|submit)$/.test(el.type)));
  let typingIn = null;
  const say = (el, name) => el.dispatchEvent(new Event(name, { bubbles: true }));
  const COLORS = ['#ff5d3c', '#ff8a3c', '#ffd23f', '#8fdc4b', '#2fa84f', '#4fd6e0', '#2b6fe8', '#7a4be0', '#ff7ac0', '#ffffff', '#8a8fa8', '#1d1b3a'];
  function send(p, type, el) {
    const o = { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button: type.endsWith('move') ? -1 : 0, buttons: p.down ? 1 : 0, pointerId: p.id, pointerType: 'mouse', isPrimary: true, view: window };
    return el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, o) : new MouseEvent(type, { ...o, button: 0 }));
  }
  function slide(p, el) { const r = el.getBoundingClientRect(), lo = +el.min || 0, hi = el.max === '' ? 100 : +el.max; el.value = lo + Math.max(0, Math.min(1, (p.x - r.left - 9) / (r.width - 18))) * (hi - lo); say(el, 'input'); }
  function movePointer(p, x, y) { // x and y are page spots, or null when pointing away
    const away = x == null; if (!away) { p.x = x; p.y = y; }
    p.el = away ? null : document.elementFromPoint(x, y);
    const to = p.grab || p.down || p.el;
    if (to) { send(p, 'pointermove', to); if (p.down && p.down.type === 'range') slide(p, p.down); }
    const h = p.el && p.el.closest('button:not(:disabled), a[href], input, select, textarea, label'); if (h !== p.hover) { p.hover = h; dirty = true; }
  }
  function press(p) {
    if (!p.el) return;
    const el = p.el, field = el.closest('input, select, textarea'); p.down = field || el; dirty = true;
    if (el.closest(':disabled')) return;
    send(p, 'pointerdown', el); send(p, 'mousedown', el);
    const old = document.activeElement; if (isText(old) && old !== field) { say(old, 'change'); old.blur(); }
    const f = el.closest('input, select, textarea, button, a[href], canvas[tabindex]'); if (f) f.focus({ preventScroll: true });
    typingIn = isText(f) ? f : null; // the keyboard only comes out when a typing box is clicked
    if (field && field.type === 'range') slide(p, field);
  }
  function release(p) {
    const start = p.down; if (!start) return;
    const to = p.grab || p.el || start; p.down = null; send(p, 'pointerup', to); send(p, 'mouseup', to); p.grab = null; dirty = true;
    if (start.type === 'range') return void say(start, 'change');
    const end = p.el; if (!end || start.closest(':disabled')) return;
    const a = start.closest('button, a, label') || start; if (!a.contains(end) && !end.contains(start)) return;
    if (start.tagName === 'SELECT') { start.selectedIndex = (start.selectedIndex + 1) % start.options.length; say(start, 'input'); return void say(start, 'change'); }
    if (start.type === 'color') { start.value = COLORS[(COLORS.indexOf(start.value) + 1) % COLORS.length]; say(start, 'input'); return void say(start, 'change'); }
    if (start.type === 'file') return void (window.UG && UG.toast && UG.toast('Leave VR to pick a file.'));
    const link = start.closest('a[href]');
    if (link && (link.pathname !== location.pathname || link.origin !== location.origin)) { const go = () => { location.href = link.href; }; return void leave().then(go, go); }
    send(p, 'click', start);
  }
  function scrollAt(p, dx, dy) {
    for (let el = p.el; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el), can = (a, b, o) => a > b + 2 && /auto|scroll/.test(o);
      if (can(el.scrollHeight, el.clientHeight, cs.overflowY) || can(el.scrollWidth, el.clientWidth, cs.overflowX)) { el.scrollBy(dx, dy); dirty = true; return; }
    }
    scrollBy(0, dy); dirty = true;
  }

  /* ---------- controllers to keys ---------- */
  const down = new Set(), KEYNAME = { Space: ' ', KeyP: 'p', KeyR: 'r', KeyX: 'x', KeyB: 'b' };
  function key(code, isDown) {
    if (isDown === down.has(code)) return;
    isDown ? down.add(code) : down.delete(code);
    const to = live && live.isConnected ? live : document.body;
    to.dispatchEvent(new KeyboardEvent(isDown ? 'keydown' : 'keyup', { code, key: KEYNAME[code] || code, bubbles: true, cancelable: true }));
  }
  const letGo = () => { for (const c of [...down]) key(c, false); };
  const dialogOpen = () => !!document.querySelector('dialog[open]');
  function playingNow() {
    if (!live || !live.isConnected || dialogOpen()) return false;
    const over = live.parentElement && live.parentElement.querySelector('.over'); return !over || over.hidden;
  }
  const was = {};
  function pads(list, dt) { // list: [{ side, x, y, a, b }]
    const game = playingNow(), label = live ? live.getAttribute('aria-label') : '', race = label === 'Game: Race', rush = label === 'Game: Bolt Rush';
    let x = 0, y = 0; const want = new Set(), fresh = (k, v) => { const f = v && !was[k]; was[k] = v; return f; };
    for (const s of list) {
      if (Math.abs(s.x) > Math.abs(x)) x = s.x; if (Math.abs(s.y) > Math.abs(y)) y = s.y;
      const i = s.side === 'left' ? 0 : 1, p = pointers[i], a = fresh('a' + i, s.a), b = fresh('b' + i, s.b);
      if (game) {
        if (i === 1) { if (s.a) want.add(race ? 'ArrowUp' : 'Space'); if (s.b) want.add(race ? 'ArrowDown' : rush ? 'KeyB' : 'KeyX'); }
        else { if (a) want.add('KeyR'); if (b) want.add('KeyP'); }
      } else {
        if (a) { press(p); release(p); }
        if (b && live && !dialogOpen()) { down.delete('KeyP'); key('KeyP', true); key('KeyP', false); }
        if (b && rush) { key('KeyB', true); key('KeyB', false); }
        if (Math.abs(s.y) > .2 || Math.abs(s.x) > .2) scrollAt(p, s.x * 900 * dt, s.y * 900 * dt);
      }
    }
    if (game) {
      if (x < -.45) want.add('ArrowLeft'); if (x > .45) want.add('ArrowRight');
      if (Math.abs(y) > .6 && Math.abs(y) > Math.abs(x) * .8) want.add(y < 0 ? 'ArrowUp' : 'ArrowDown');
    }
    for (const c of [...down]) if (!want.has(c)) key(c, false);
    for (const c of want) key(c, true);
  }

  /* ---------- the room ---------- */
  let R = null;
  function card(w, h, res) { // a flat picture you can draw on
    const cv = document.createElement('canvas'); cv.width = Math.round(w * res); cv.height = Math.round(h * res);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = T.LinearFilter;
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    return { cv, tex, mesh, c: cv.getContext('2d'), w, h };
  }
  function keysOn(c, list, W, H, hot) {
    c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const k of list) { c.fillStyle = k.id === hot ? '#ffd23f' : '#1636a8'; c.beginPath(); c.roundRect(k.x, k.y, k.w, k.h, 14); c.fill(); c.fillStyle = k.id === hot ? '#1d1b3a' : '#fff'; c.font = `800 ${k.size || 38}px Nunito, sans-serif`; c.fillText(k.label, k.x + k.w / 2, k.y + k.h / 2 + 2); }
  }
  function build() {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, innerWidth / innerHeight, .05, 100), gl = new T.WebGLRenderer({ antialias: true });
    scene.background = new T.Color('#0c1033'); camera.position.set(0, 1.5, 0); gl.xr.enabled = true; gl.setSize(innerWidth, innerHeight, false);
    const spots = []; for (let i = 0; i < 260; i++) { const a = Math.random() * 6.283, u = Math.random() * .95 + .04, d = 30, q = Math.sqrt(1 - u * u); spots.push(Math.cos(a) * q * d, u * d, Math.sin(a) * q * d); }
    const starG = new T.BufferGeometry(); starG.setAttribute('position', new T.Float32BufferAttribute(spots, 3)); scene.add(new T.Points(starG, new T.PointsMaterial({ color: '#c3cff2', size: .12 })));
    const floor = new T.Mesh(new T.CircleGeometry(5, 48), new T.MeshBasicMaterial({ color: '#141a4d' })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const wall = new T.Group(); scene.add(wall);
    const flat = () => { const t = new T.CanvasTexture(document.createElement('canvas')); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; };
    const pageT = flat(); pageT.image = pic; pageT.premultiplyAlpha = true;
    const page = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: pageT, transparent: true, premultipliedAlpha: true, toneMapped: false })); page.renderOrder = 2;
    const gameT = flat(), game = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: gameT, toneMapped: false })); game.position.z = -.004; game.renderOrder = 1;
    const rim = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: '#ffd23f' })); rim.position.z = -.02;
    wall.add(rim, game, page);
    const bar = card(2.5, .32, 560), kb = card(2, .84, 640); kb.mesh.visible = false; wall.add(bar.mesh, kb.mesh);
    bar.keys = [['games', 'All games', 250], ['back', 'Back', 150], ['here', 'Move screen here', 370], ['out', 'Leave VR', 240]]; let x = 175;
    bar.keys = bar.keys.map(([id, label, w]) => { const k = { id, label, x, y: 12, w, h: 80 }; x += w + 14; return k; });
    kb.keys = []; ['1234567890', 'qwertyuiop', 'asdfghjkl\'', 'zxcvbnm.-@'].forEach((row, j) => [...row].forEach((ch, i) => kb.keys.push({ id: ch, label: ch, x: 8 + i * 126, y: 8 + j * 104, w: 118, h: 96, size: 46 })));
    kb.keys.push(...[['shift', 'ABC', 8, 244], ['space', 'Space', 260, 496], ['del', 'Delete', 764, 244], ['done', 'Done', 1016, 244]].map(([id, label, x, w]) => ({ id, label, x, y: 424, w, h: 96, size: 42 })));
    const hands = [0, 1].map(i => {
      const c = gl.xr.getController(i), ray = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1)]), new T.LineBasicMaterial({ color: '#ffd23f' })), dot = new T.Mesh(new T.SphereGeometry(.014, 12, 8), new T.MeshBasicMaterial({ color: '#fff' }));
      dot.renderOrder = 5; dot.visible = false; ray.visible = false; c.add(ray); scene.add(c, dot);
      const h = { c, ray, dot, side: i ? 'right' : 'left', src: null, on: null };
      c.addEventListener('connected', e => { h.src = e.data; h.side = e.data.handedness === 'left' ? 'left' : 'right'; h.ray.visible = true; });
      c.addEventListener('disconnected', () => { letPointer(h); h.src = null; h.ray.visible = false; h.dot.visible = false; });
      c.addEventListener('selectstart', () => trigger(h, true)); c.addEventListener('selectend', () => trigger(h, false)); c.addEventListener('squeezestart', place);
      return h;
    });
    R = { scene, camera, gl, wall, page, pageT, game, gameT, rim, bar, kb, hands, ray: new T.Raycaster(), need: true, w: 1, h: 1, last: 0, painted: 0, shift: false, gw: 0, gh: 0 };
  }
  const pointerOf = h => pointers[h.side === 'left' ? 0 : 1];
  function letPointer(h) { const p = pointerOf(h); p.el = null; release(p); movePointer(p, null); }
  function place() { // put the screen in front of wherever you are looking
    const cam = R.gl.xr.isPresenting ? R.gl.xr.getCamera() : R.camera, at = new T.Vector3(), look = new T.Vector3(); cam.getWorldPosition(at); cam.getWorldDirection(look); look.y = 0;
    if (look.lengthSq() < .001) look.set(0, 0, -1); look.normalize();
    R.wall.position.set(at.x + look.x * 2.5, Math.max(1.15, at.y), at.z + look.z * 2.5); R.wall.rotation.y = Math.atan2(-look.x, -look.z);
  }
  function size() {
    const k = innerWidth / innerHeight; let w = 3.2, h = w / k; if (h > 2) { h = 2; w = h * k; } R.w = w; R.h = h;
    R.page.scale.set(w, h, 1); R.rim.scale.set(w + .05, h + .05, 1);
    R.bar.mesh.position.set(0, -h / 2 - .24, .04); R.kb.mesh.position.set(0, -h / 2 - .2, .45); R.kb.mesh.rotation.x = -.5;
  }
  function drawBar() {
    const b = R.bar, hot = R.hands.map(h => h.on && h.on.card === b && h.on.key).find(Boolean); keysOn(b.c, b.keys, b.cv.width, b.cv.height, hot);
    b.c.fillStyle = '#c3cff2'; b.c.font = '700 32px Nunito, sans-serif'; b.c.fillText('Stick: move    A: jump or gas    B: shoot, shop or brake    X: restart    Y: pause    Trigger: click', b.cv.width / 2, 138, b.cv.width - 20); b.tex.needsUpdate = true;
  }
  function drawKeys() { const b = R.kb, hot = R.hands.map(h => h.on && h.on.card === b && h.on.key).find(Boolean); keysOn(b.c, b.keys.map(k => ({ ...k, label: R.shift && k.label.length === 1 ? k.label.toUpperCase() : k.label })), b.cv.width, b.cv.height, hot); b.tex.needsUpdate = true; }
  function type(id) {
    const el = document.activeElement; if (!isText(el)) return;
    const done = () => { say(el, 'change'); el.blur(); };
    if (id === 'shift') { R.shift = !R.shift; return drawKeys(); }
    if (id === 'done') { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); if (el.form && el.isConnected && el.tagName === 'INPUT') { const f = el.form; done(); if (f.method !== 'dialog') f.requestSubmit(); } else done(); dirty = true; return; }
    let v = el.value; if (id === 'del') v = v.slice(0, -1); else { v += id === 'space' ? ' ' : R.shift ? id.toUpperCase() : id; if (el.maxLength > 0) v = v.slice(0, el.maxLength); }
    el.value = v; say(el, 'input'); dirty = true;
  }
  function trigger(h, isDown) {
    const p = pointerOf(h);
    if (!isDown) return release(p);
    if (!h.on) return;
    if (h.on.card === R.kb) return h.on.key && type(h.on.key);
    if (h.on.card === R.bar) { const k = h.on.key; if (k === 'out') leave(); else if (k === 'here') place(); else if (k === 'back') history.back(); else if (k === 'games') location.hash = '#/'; return; }
    press(p);
  }
  function aim(h, from, dir) {
    R.ray.set(from, dir); const p = pointerOf(h), things = [R.page, R.kb.mesh.visible ? R.kb.mesh : R.bar.mesh], hit = R.ray.intersectObjects(things, false)[0], old = h.on && h.on.key;
    h.on = null; h.dot.visible = !!hit; h.ray.scale.z = hit ? hit.distance : 4;
    if (!hit) movePointer(p, null);
    else {
      h.dot.position.copy(hit.point);
      if (hit.object === R.page) { h.on = { page: true }; movePointer(p, Math.min(innerWidth - 1, hit.uv.x * innerWidth), Math.min(innerHeight - 1, (1 - hit.uv.y) * innerHeight)); }
      else { movePointer(p, null); const c = hit.object === R.kb.mesh ? R.kb : R.bar, x = hit.uv.x * c.cv.width, y = (1 - hit.uv.y) * c.cv.height, k = c.keys.find(k => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h); h.on = { card: c, key: k && k.id }; }
    }
    if ((h.on && h.on.key) !== old) { drawBar(); if (R.kb.mesh.visible) drawKeys(); }
  }
  function showGame() {
    const m = R.game, b = liveBox; m.visible = !!(live && live.isConnected && b && b.r > b.l && b.b > b.t && live.width); if (!m.visible) return;
    if (R.gameT.image !== live || R.gw !== live.width || R.gh !== live.height) { R.gameT.dispose(); R.gameT.image = live; R.gw = live.width; R.gh = live.height; }
    R.gameT.offset.set(b.u0, 1 - b.v1); R.gameT.repeat.set(b.u1 - b.u0, b.v1 - b.v0); R.gameT.needsUpdate = true;
    m.scale.set((b.r - b.l) / innerWidth * R.w, (b.b - b.t) / innerHeight * R.h, 1); m.position.x = ((b.l + b.r) / 2 / innerWidth - .5) * R.w; m.position.y = (.5 - (b.t + b.b) / 2 / innerHeight) * R.h;
  }
  const from = { v: null, d: null, q: null };
  function tick() {
    const t = performance.now(), dt = Math.min(.1, (t - R.last) / 1000); R.last = t;
    if (inXR) runFrames(t);
    if (!on) return;
    if (R.need) { size(); place(); drawBar(); R.need = inXR && R.gl.xr.getCamera().position.lengthSq() < .01; } // the headset may not know where you are yet
    if (inXR) {
      const list = []; let bare = false;
      for (const h of R.hands) {
        if (!h.src) continue;
        h.c.updateWorldMatrix(true, false); from.v.setFromMatrixPosition(h.c.matrixWorld); from.d.set(0, 0, -1).applyQuaternion(h.c.getWorldQuaternion(from.q)); aim(h, from.v, from.d);
        const pad = h.src.gamepad; if (h.src.hand) bare = true;
        else if (pad) { const ax = pad.axes, bt = pad.buttons, on = i => !!(bt[i] && bt[i].pressed); list.push({ side: h.side, x: ax.length > 2 ? ax[2] : ax[0] || 0, y: ax.length > 2 ? ax[3] : ax[1] || 0, a: on(4), b: on(5) }); }
      }
      pads(list, dt); if (document.documentElement.classList.toggle('vr-hands', bare) !== R.bare) { R.bare = bare; dirty = true; }
    }
    const kb = !!typingIn && typingIn === document.activeElement && typingIn.isConnected; if (!kb) typingIn = null; if (kb !== R.kb.mesh.visible) { R.kb.mesh.visible = kb; R.bar.mesh.visible = !kb; R.shift = false; if (kb) drawKeys(); }
    if (findLive() !== live) dirty = true;
    const gap = t - R.painted; if ((dirty && gap > 90) || gap > 1000 || (gap > 90 && document.querySelector('.sq-view'))) { R.painted = t; try { if (paintPage()) { R.pageT.dispose(); size(); } R.pageT.needsUpdate = true; } catch (e) { console.error(e); } }
    showGame(); R.gl.render(R.scene, R.camera);
  }

  /* ---------- going in and out ---------- */
  const eyes = new MutationObserver(() => { dirty = true; });
  const mark = () => { dirty = true; };
  function start() {
    document.documentElement.classList.add('vr-on'); on = true; R.need = true; dirty = true; R.last = performance.now(); R.painted = 0;
    eyes.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); addEventListener('scroll', mark, true); addEventListener('resize', mark);
    if (window.UG && UG.sound) UG.sound.wake();
  }
  function stop() {
    if (!on) return; on = inXR = false; letGo(); for (const p of pointers) { p.el = null; release(p); p.hover = p.grab = null; }
    eyes.disconnect(); removeEventListener('scroll', mark, true); removeEventListener('resize', mark); document.documentElement.classList.remove('vr-hands', 'vr-on'); R.gl.setAnimationLoop(null); if (waiting.size) arm();
  }
  const leave = async () => { const s = R && R.gl.xr.getSession(); if (s) await s.end(); };
  async function enter(btn) {
    btn.disabled = true;
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
      if (!R) build();
      s.addEventListener('end', stop); await R.gl.xr.setSession(s); inXR = true; start(); R.gl.setAnimationLoop(tick);
    } catch (e) { console.warn(e); stop(); const s = R && R.gl.xr.getSession(); if (s) s.end().catch(() => { }); if (window.UG && UG.toast) UG.toast('VR didn\'t start. Try again.'); }
    btn.disabled = false;
  }
  async function load() { if (!T) { T = await import(THREE_URL); from.v = new T.Vector3(); from.d = new T.Vector3(); from.q = new T.Quaternion(); } }
  async function ready() {
    const style = document.createElement('style'); style.textContent = '.vr-hands .pads { display: flex !important; } .go-vr { margin-right: auto; } .vr-on .on-play .top { display: none; } .vr-on .play { padding-top: 8px; width: min(100% - 32px, (100vh - 62px) * 1.786); } .vr-on.vr-hands .play { width: min(100% - 32px, (100vh - 150px) * 1.786); }'; document.head.append(style);
    if (testing) { // shows the VR room on a normal screen, only on the maker's own computer
      await load(); build(); Object.assign(R.gl.domElement.style, { position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: 99999, pointerEvents: 'none' }); document.documentElement.append(R.gl.domElement); start(); R.gl.setAnimationLoop(tick);
      const v = new T.Vector3(), point = (i, x, y) => { const h = R.hands[i]; v.set((x / innerWidth - .5) * R.w, (.5 - y / innerHeight) * R.h, 0); R.wall.updateMatrixWorld(); v.applyMatrix4(R.wall.matrixWorld); aim(h, R.camera.position.clone(), v.sub(R.camera.position).normalize()); };
      const hitKey = (c, id) => { R.hands[1].on = { card: c, key: id }; trigger(R.hands[1], true); };
      window.__vr = { R, point, tick, pads, playingNow, trigger: d => trigger(R.hands[1], d), click(x, y) { point(1, x, y); trigger(R.hands[1], true); trigger(R.hands[1], false); }, clickOn(el) { const r = el.getBoundingClientRect(); this.click(r.left + r.width / 2, r.top + r.height / 2); }, type: id => hitKey(R.kb, id), bar: id => hitKey(R.bar, id), paintPage, pic, pointers, xrClock(v) { inXR = v; if (!v && waiting.size) arm(); } };
      return;
    }
    if (!navigator.xr || !await navigator.xr.isSessionSupported('immersive-vr').catch(() => false)) return;
    await load();
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn main go-vr'; b.textContent = 'Play in VR'; b.onclick = () => enter(b); document.querySelector('.top .brand').after(b);
  }
  addEventListener('DOMContentLoaded', () => { ready().catch(e => console.warn('VR is not available', e)); });
})();
