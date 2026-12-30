// Parties. Supabase Realtime introduces the headsets to each other, then they talk
// directly (WebRTC). If two headsets can't connect directly, messages go through
// Supabase instead, just less often.
const URL_ = 'https://cmomztchpvhufgcmbzfm.supabase.co';
const KEY = 'sb_publishable_kF-ENrGs2FpKlg_5NHb5SQ_bgY5eZ4r'; // safe to be public
export const MAX_PLAYERS = 8; // 5 friends, plus room for somebody whose headset dropped out and came back

let db = null;
const client = () => db || (db = window.supabase.createClient(URL_, KEY, {
  auth: { persistSession: false, autoRefreshToken: false, storageKey: 'neon-zombies' },
  realtime: { params: { eventsPerSecond: 40 } },
}));
const wait = ms => new Promise(r => setTimeout(r, ms));
export const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

// The list of parties that are open right now. Each party's host puts it on the list.
export async function openList() {
  if (!window.supabase) return null;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname); // tests stay off the real list
  const ch = client().channel('neon-zombies-parties' + (local ? '-test' : ''), { config: { presence: { key: rnd(10) } } });
  let mine = null, joined = false, seen = false;
  ch.on('presence', { event: 'sync' }, () => { seen = true; });
  ch.subscribe(s => { joined = s === 'SUBSCRIBED'; if (joined && mine) ch.track(mine); });
  for (let i = 0; i < 50 && !seen; i++) await wait(120);
  return {
    say(m) { mine = m; if (joined) m ? ch.track(m) : ch.untrack(); },
    all() { // newest first
      const by = {}; for (const a of Object.values(ch.presenceState())) { const m = a[a.length - 1]; if (/^\d{4}$/.test(m.c) && Number.isFinite(m.t) && !(by[m.c]?.t > m.t)) by[m.c] = m; }
      return Object.values(by).sort((a, b) => b.t - a.t);
    },
  };
}

// Every headset or computer that has the game open right now, for the control panel.
export async function openHeadsets(dev, onName) {
  if (!window.supabase) return null;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const ch = client().channel('neon-zombies-headsets' + (local ? '-test' : ''), { config: { broadcast: { self: true }, presence: { key: dev } } });
  let mine = null, joined = false;
  ch.on('presence', { event: 'sync' }, () => {});
  ch.on('broadcast', { event: 'name' }, ({ payload: m }) => { if (m && m.d === dev && typeof m.n === 'string') onName(m.n); });
  ch.subscribe(s => { joined = s === 'SUBSCRIBED'; if (joined && mine) ch.track(mine); });
  return {
    get on() { return joined; },
    say(m) { mine = m; if (joined) m ? ch.track(m) : ch.untrack(); },
    rename(d, n) { ch.send({ type: 'broadcast', event: 'name', payload: { d, n } }); },
    all() { // the one that opened the game first is on top
      return Object.entries(ch.presenceState()).map(([d, a]) => ({ ...a[a.length - 1], d })).sort((a, b) => (b.q || 0) - (a.q || 0) || (a.t || 0) - (b.t || 0) || (a.d < b.d ? -1 : 1));
    },
  };
}

export class Net {
  // mode 'own' = open my party, 'join' = go into a friend's party
  static async open(code, mode, me, dev, on) {
    if (!window.supabase) throw new Error('No internet');
    const n = new Net(code, me, dev, on);
    try { await n.start(mode); } catch (e) { n.close(); throw e; }
    return n;
  }
  constructor(code, me, dev, on) {
    Object.assign(this, { code, me, dev, on, id: rnd(10), peers: new Map(), t: Date.now(), closed: false, relayed: {}, ready: false });
  }
  async start(mode) {
    for (const c of client().getChannels()) if (c.topic === 'realtime:neon-zombies-' + this.code) await client().removeChannel(c); // still closing from last time
    this.ch = client().channel('neon-zombies-' + this.code, { config: { broadcast: { self: false }, presence: { key: this.id } } });
    this.ch.on('presence', { event: 'sync' }, () => this.sync());
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.heard(payload));
    await new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error("Can't reach the internet")), 12000);
      this.ch.subscribe(s => {
        if (this.closed) return;
        if (s === 'SUBSCRIBED') { clearTimeout(timer); this.track(); ok(); }
      });
    });
    // wait until we can see who is here
    for (let i = 0; i < 30 && !this.here()[this.id]; i++) await wait(150);
    if (mode === 'join') for (let i = 0; i < 12 && !this.others().length; i++) await wait(150);
    const o = this.others();
    if (mode === 'own' && o.some(p => p.d !== this.dev)) throw new Error('taken');
    if (mode === 'join' && !o.length) throw new Error('No party with that code');
    if (mode === 'join' && !this.me.screen && o.filter(p => !p.w).length >= MAX_PLAYERS) throw new Error('That party is full');
    this.ready = true;
    this.sync();
    this.timer = setInterval(() => this.check(), 1000);
  }
  // w = a party screen, which doesn't use up a player spot
  track() { this.ch.track({ n: this.me.name, t: this.t, d: this.dev, w: this.me.screen ? 1 : 0 }); }
  here() { const out = {}; const st = this.ch.presenceState(); for (const k in st) out[k] = st[k][st[k].length - 1]; return out; }
  others() { const h = this.here(); return Object.keys(h).filter(k => k !== this.id).map(k => h[k]); }

  sync() {
    if (!this.ready || this.closed) return;
    const h = this.here();
    for (const id in h) if (id !== this.id && !this.peers.has(id)) {
      const p = { id, t: h[id].t || 0, open: false, tried: 0, gone: 0 };
      this.peers.set(id, p);
      if (this.id > id) this.connect(p);
    }
  }
  check() {
    if (this.closed) return;
    const h = this.here(), now = Date.now();
    for (const p of [...this.peers.values()]) {
      if (!h[p.id] && !p.open) {
        // give a wobbly connection a few seconds before saying goodbye
        if (++p.gone > 4) { this.peers.delete(p.id); p.pc && p.pc.close(); this.on.leave(p.id); }
        continue;
      }
      p.gone = 0;
      if (!p.open && this.id > p.id && now - p.tried > 9000) this.connect(p);
    }
  }
  makePc(p) {
    if (p.pc) { p.pc.onconnectionstatechange = null; p.pc.close(); }
    p.open = false;
    const pc = p.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const u = pc.createDataChannel('u', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
    const r = pc.createDataChannel('r', { negotiated: true, id: 1 });
    const state = () => { if (p.pc === pc) p.open = u.readyState === 'open' && r.readyState === 'open'; };
    for (const c of [u, r]) {
      c.onopen = c.onclose = state;
      c.onmessage = e => { try { this.on.msg(p.id, JSON.parse(e.data)); } catch (err) { console.error(err); } };
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { p.open = false; pc.close(); } };
    p.u = u; p.r = r;
    return pc;
  }
  gathered(pc) {
    return new Promise(ok => {
      if (pc.iceGatheringState === 'complete') return ok();
      pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && ok();
      setTimeout(ok, 1500);
    });
  }
  async connect(p) {
    p.tried = Date.now();
    const n = p.n = rnd(6), pc = this.makePc(p);
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await this.gathered(pc);
      if (p.n === n && !this.closed) this.cast({ k: 'o', to: [p.id], n, d: pc.localDescription.sdp });
    } catch (e) { console.warn('connect', e); }
  }
  cast(m) { if (this.ch && !this.closed) this.ch.send({ type: 'broadcast', event: 'm', payload: { ...m, f: this.id } }); }
  async heard(m) {
    if (this.closed || !this.ready || !m || !Array.isArray(m.to) || !m.to.includes(this.id)) return;
    this.sync();
    const p = this.peers.get(m.f);
    if (!p) return;
    try {
      if (m.k === 'x') this.on.msg(p.id, m.d);
      else if (m.k === 'o') {
        const pc = this.makePc(p);
        await pc.setRemoteDescription({ type: 'offer', sdp: m.d });
        await pc.setLocalDescription(await pc.createAnswer());
        await this.gathered(pc);
        this.cast({ k: 'a', to: [p.id], n: m.n, d: pc.localDescription.sdp });
      } else if (m.k === 'a' && m.n === p.n && p.pc.signalingState === 'have-local-offer') {
        await p.pc.setRemoteDescription({ type: 'answer', sdp: m.d });
      }
    } catch (e) { console.warn('net', e); }
  }
  // sure = must arrive. Everything else is sent again a moment later anyway.
  send(msg, sure, only) {
    const text = JSON.stringify(msg), far = [];
    for (const p of this.peers.values()) {
      if (only && p.id !== only) continue;
      if (p.open) {
        try { if (sure) p.r.send(text); else if (p.u.bufferedAmount < 60000) p.u.send(text); } catch { p.open = false; }
      } else far.push(p.id);
    }
    if (far.length) {
      const now = Date.now();
      if (sure || now - (this.relayed[msg.t] || 0) > 330) { if (!sure) this.relayed[msg.t] = now; this.cast({ k: 'x', to: far, d: msg }); }
    }
  }
  close() {
    this.closed = true;
    clearInterval(this.timer);
    for (const p of this.peers.values()) p.pc && p.pc.close();
    this.peers.clear();
    if (this.ch) client().removeChannel(this.ch);
  }
}
