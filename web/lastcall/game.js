// Last Call — a bartending game for the Mocon phone controller (or mouse / keyboard).
// Hold the phone upright like a bottle by the neck, screen facing you, and tip it to the right to pour.
import { Mocon } from '../mocon.js?v=20261114-2350';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('lastcall.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('lastcall.' + k, JSON.stringify(v)); } catch {} },
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3;
const sumMl = (c) => Object.values(c).reduce((a, v) => a + v, 0);

// ---------------------------------------------------------------- Bottles, glasses, drinks, nights
// The four bottles are the first four phone buttons, in this order.
// size: ml in a full bottle. flow: ml/s once the bottle is tipped well past its lip.
// liquid: [r, g, b, alpha] as it looks in a glass.
const BOTTLES = [
  { id: 'gin',   name: 'Gin',   size: 700,  flow: 40, glass: 'rgba(196,228,224,0.30)', liquid: [214, 232, 240, 0.42], label: '#1d3a5f', ink: '#f4efe2' },
  { id: 'rum',   name: 'Rum',   size: 700,  flow: 40, glass: 'rgba(110,58,22,0.55)',   liquid: [178, 98, 32, 0.85],   label: '#f1e3c2', ink: '#4a2410' },
  { id: 'tonic', name: 'Tonic', size: 1000, flow: 70, glass: 'rgba(58,138,88,0.45)',   liquid: [226, 240, 232, 0.38], label: '#f6f3ea', ink: '#2f6b46' },
  { id: 'lime',  name: 'Lime',  size: 500,  flow: 30, glass: 'rgba(222,236,200,0.35)', liquid: [168, 204, 76, 0.85],  label: '#2e4d12', ink: '#e8f3c8' },
];
const BOTTLE = Object.fromEntries(BOTTLES.map((b) => [b.id, b]));

// w, h in stage pixels; cap = ml to the brim. A shaker tin is steel, so you can't see how full it is.
const VESSELS = {
  rocks:    { name: 'rocks glass', w: 132, h: 112, cap: 200, ice: [[-30, 0], [8, 0], [-12, 30]] },
  highball: { name: 'highball',    w: 104, h: 232, cap: 300, ice: [[-18, 0], [-4, 34], [-20, 68], [-6, 102]] },
  tin:      { name: 'shaker tin',  w: 118, h: 236, cap: 500, opaque: true },
};

// parts: ml of each bottle. shake: built in the tin, then shaken before it's served.
const DRINKS = {
  ginSingle: { name: 'Single gin',   glass: 'rocks',    parts: { gin: 25 } },
  rumSingle: { name: 'Single rum',   glass: 'rocks',    parts: { rum: 25 } },
  ginDouble: { name: 'Double gin',   glass: 'rocks',    parts: { gin: 50 } },
  rumDouble: { name: 'Double rum',   glass: 'rocks',    parts: { rum: 50 } },
  gt:        { name: 'Gin & Tonic',  glass: 'highball', parts: { gin: 50, tonic: 150 } },
  rt:        { name: 'Rum & Tonic',  glass: 'highball', parts: { rum: 50, tonic: 150 } },
  limeTonic: { name: 'Lime & Tonic', glass: 'highball', parts: { lime: 25, tonic: 150 } },
  gimlet:    { name: 'Gimlet',       glass: 'tin', shake: true, parts: { gin: 60, lime: 30 } },
  daiquiri:  { name: 'Daiquiri',     glass: 'tin', shake: true, parts: { rum: 60, lime: 30 } },
};

// lines: draw fill lines on clear glasses. patience: multiplies how long customers wait.
// stock: how full each bottle starts (a low one runs out mid-shift, and the fresh one pours sooner).
const NIGHTS = [
  { name: 'Quiet Monday', lines: true, patience: 1.3, stock: { gin: 0.9, rum: 0.9, tonic: 0.9, lime: 0.8 },
    orders: ['ginDouble', 'gt', 'rumDouble', 'rt', 'gt'],
    hint: 'Pick a bottle, tip it until it pours, and stop at the line. Fuller bottles pour sooner.' },
  { name: 'Regulars', lines: true, patience: 1.15, stock: { gin: 0.5, rum: 0.8, tonic: 0.6, lime: 0.7 },
    orders: ['gt', 'rumSingle', 'limeTonic', 'rt', 'ginSingle', 'gt'],
    hint: 'Half-empty bottles need tipping further before they pour.' },
  { name: 'Cocktail Hour', lines: true, patience: 1.1, stock: { gin: 0.85, rum: 0.2, tonic: 0.7, lime: 0.9 },
    orders: ['gimlet', 'gt', 'daiquiri', 'rumDouble', 'gimlet', 'rt'],
    hint: "Cocktails go in the steel tin, and you can't see inside. Count the glugs: one per 10 ml. Then Serve and shake." },
  { name: 'No Lines', lines: false, patience: 1.0, stock: { gin: 0.12, rum: 0.7, tonic: 0.8, lime: 0.6 },
    orders: ['gt', 'daiquiri', 'ginSingle', 'limeTonic', 'rt', 'gimlet', 'rumSingle'],
    hint: 'No fill lines tonight. Pour by eye and by glug.' },
  { name: 'Last Call', lines: false, patience: 0.85, stock: { gin: 0.6, rum: 0.45, tonic: 0.35, lime: 0.5 },
    orders: ['gt', 'gimlet', 'rt', 'ginDouble', 'daiquiri', 'limeTonic', 'rumSingle', 'gt', 'gimlet'],
    hint: 'Busiest night of the week. Customers will not wait long.' },
];

const NAMES = ['Priya', 'Tom', 'Ana', 'Kofi', 'Mei', 'Luca', 'Sara', 'Dev', 'Noor', 'Jack', 'Ines', 'Raj', 'Femi', 'Hana', 'Olu', 'Greta'];
const SKIN = ['#f1c7a5', '#d9a57c', '#a86b47', '#6e4429', '#e8b98f'];
const SHIRT = ['#3c6e8f', '#8f3c5a', '#4f7d4a', '#7a5ba8', '#b0753a', '#2f4858', '#a34a3a'];
const HAIR = ['#1d1410', '#4a2c1a', '#8a5a2b', '#d8b46a', '#2b2b2b', '#a33b2a', '#c9c3b8'];

// ---------------------------------------------------------------- Tuning

const MAX_TILT = 170;        // degrees
const LIP_EMPTY = 118;       // tilt at which a nearly empty bottle starts to pour…
const LIP_FULL = 38;         // …and a full one
const FULL_FLOW_AT = 45;     // degrees past the lip for full flow
const GLUG_ML = 10;          // one buzz and one glug sound per this many ml
const TOL_ML = 3;            // within this many ml of the recipe counts as exact
const STAR_AT = [0.5, 0.7, 0.88]; // share of the night's possible tips for 1, 2, 3 stars
const TIP_MAX = 10;          // dollars for a perfect, quick drink
const SWAP_T = 0.35;         // seconds to put one bottle down and pick up another
const FETCH_T = 2.2;         // seconds to fetch a fresh bottle when one runs dry
const KEY_TIP = 70, KEY_BACK = 140, RETURN = 260; // deg/s for keyboard tipping and the bottle standing itself back up
const DRAG_RANGE = 0.35;     // fraction of the screen width that a drag needs for 150° of tilt
const LEAVE_AT = 0.9, ENTER_AT = 1.5, READY_AT = 2.1; // seconds into the change-over between customers

// Scene layout, in stage units (a 1600 × 900 stage scaled to fit the window).
const STAGE_W = 1600, STAGE_H = 900;
const COUNTER_Y = 690;
const GLASS_X = 880;
const CUST_X = 1090;
const REST = { x: 640, y: 520 }; // the bottle's neck while it waits upright beside the glass
const POUR = { x: 830, y: 384 }; // the neck once the bottle is over the glass
const SPOUT_R = 48;              // neck grip to the spout's tip
const GRAV = 2200;               // stage px/s² for the falling stream
const BASE = 12;                 // glass base thickness

// ---------------------------------------------------------------- Rules

/** Tilt (degrees) where the liquid reaches the spout, for a bottle that is `fill` (0–1) full. */
function lipAngle(fill) { return LIP_EMPTY - (LIP_EMPTY - LIP_FULL) * clamp01(fill); }

/** ml/s pouring out of a bottle tipped `tilt` degrees. */
function flowRate(bottle, fill, tilt) {
  if (fill <= 0) return 0;
  const past = tilt - lipAngle(fill);
  return past <= 0 ? 0 : bottle.flow * Math.sqrt(Math.min(1, past / FULL_FLOW_AT));
}

function patienceFor(drink, night) {
  return (16 + 8 * Object.keys(drink.parts).length + (drink.shake ? 8 : 0)) * night.patience;
}

/**
 * Grades a served drink. Each ingredient scores 1 within TOL_ML of the recipe, falling to 0 at 40% off.
 * Accuracy blends the average and the worst ingredient. Anything not in the recipe and anything spilled takes points away. Speed only matters past 40% of the
 * customer's patience. Accuracy under 0.35 gets the drink sent back.
 */
function scoreDrink(drink, contents, spilled, seconds, patience) {
  const parts = Object.entries(drink.parts).map(([id, want]) => {
    const got = contents[id] || 0;
    const err = Math.abs(got - want);
    return { id, want, got, s: clamp01(1 - Math.max(0, err - TOL_ML) / (0.4 * want)) };
  });
  const extra = Object.entries(contents).filter(([id]) => !(id in drink.parts)).reduce((a, [, v]) => a + v, 0);
  // Half the average, half the worst ingredient, so one bad pour can't hide behind a good one.
  let accuracy = 0.5 * (parts.reduce((a, p) => a + p.s, 0) / parts.length) + 0.5 * Math.min(...parts.map((p) => p.s));
  accuracy -= extra / 25;
  accuracy -= Math.min(0.3, Math.max(0, spilled - 3) / 50);
  accuracy = clamp01(accuracy);
  const speed = clamp01(1 - Math.max(0, seconds - 0.4 * patience) / (0.6 * patience));
  const sentBack = accuracy < 0.35;
  const score = sentBack ? 0 : Math.round(100 * accuracy * (0.6 + 0.4 * speed));
  const rating = sentBack ? 'Sent back' : accuracy >= 0.95 ? 'Perfect pour' : accuracy >= 0.8 ? 'Lovely' : accuracy >= 0.6 ? 'Fine' : 'Close enough';
  return { score, tip: Math.round((score / 100) * TIP_MAX), accuracy, speed, sentBack, rating, parts, extra, spilled, seconds };
}

function starsFor(tips, max) { return STAR_AT.filter((f) => tips >= Math.ceil(f * max)).length; }

// ---------------------------------------------------------------- Sound

const sfx = {
  ctx: null, master: null, pourGain: null, pourFilter: null, noise: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // A looping hiss whose volume follows the flow: the sound of a pour.
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      this.pourFilter = ctx.createBiquadFilter();
      this.pourFilter.type = 'bandpass';
      this.pourFilter.frequency.value = 900;
      this.pourFilter.Q.value = 0.9;
      this.pourGain = ctx.createGain();
      this.pourGain.gain.value = 0;
      src.connect(this.pourFilter);
      this.pourFilter.connect(this.pourGain);
      this.pourGain.connect(this.master);
      src.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  },
  burst(dur, type, freq, vol, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  },
  setPour(level) {
    if (!this.pourGain) return;
    this.pourGain.gain.setTargetAtTime(Math.min(0.32, level * 0.32), this.ctx.currentTime, 0.04);
    this.pourFilter.frequency.setTargetAtTime(700 + level * 700, this.ctx.currentTime, 0.05);
  },
  glug() { this.tone('sine', 230, 110, 0.08, 0.32); this.tone('sine', 170, 90, 0.06, 0.18, 0.04); },
  clink() { this.tone('sine', 2400, 2380, 0.18, 0.12); this.tone('sine', 3620, 3600, 0.12, 0.06); },
  rattle() { this.burst(0.035, 'highpass', 2600, 0.35); },
  splash() { this.burst(0.3, 'lowpass', 900, 0.35); },
  serve(rating) {
    const notes = rating === 'Perfect pour' ? [784, 988, 1319] : rating === 'Lovely' ? [659, 784] : [523];
    notes.forEach((f, i) => this.tone('triangle', f, f, 0.25, 0.2, i * 0.08));
  },
  bad() { this.tone('square', 180, 110, 0.35, 0.08); },
  night() { [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.22, i * 0.09)); },
};

// ---------------------------------------------------------------- State

const pad = new Mocon();
const S = {
  mode: 'menu', // menu | calibrate | between | play | shake | paused | done
  input: null,
  night: 0,
  held: 'gin', swapT: 0,
  stock: {}, fetch: {},           // ml left in each bottle; seconds until a fresh bottle arrives
  tilt: 0, manual: 0, manualReturn: false, drag: null,
  flow: 0, run: 0, dryT: 1, glugAcc: 0,
  parts: [], fx: [],              // stream droplets; ripples and splats
  orderIdx: -1, order: null, cust: null, orderT: 0, patience: 1,
  contents: {}, spilled: 0, shaken: false, vesselOn: false,
  results: [], tips: 0,
  shake: 0, shakeIn: 0, shakeAmp: 0, shakeAmpVis: 0, wiggle: 0, lastRattle: 0,
  betweenT: 0, nextDone: true, out: null,
  flatT: 0, lastSpill: 0,
};
const progress = store.get('progress', {}); // { [nightIdx]: { best, stars } }

const night = () => NIGHTS[S.night];

function makeCustomer(seed) {
  const pick = (arr, k) => arr[(seed * k + 3) % arr.length];
  return { name: pick(NAMES, 7), skin: pick(SKIN, 3), shirt: pick(SHIRT, 5), hair: pick(HAIR, 11), style: seed % 3, mood: 1 };
}

function stockUp(i) {
  S.stock = Object.fromEntries(BOTTLES.map((b) => [b.id, Math.round(b.size * (NIGHTS[i].stock[b.id] ?? 0.9))]));
  S.fetch = {};
}

function startNight(i) {
  S.night = i;
  const N = NIGHTS[i];
  stockUp(i);
  S.results = [];
  S.tips = 0;
  S.orderIdx = -1;
  S.order = null;
  S.cust = null;
  S.parts = [];
  S.fx = [];
  S.held = 'gin';
  S.swapT = 0;
  S.manual = 0;
  S.tilt = 0;
  S.flatT = 0;
  S.vesselOn = false;
  S.out = null;
  S.mode = 'between';
  S.betweenT = 0.6;
  S.nextDone = false;
  ['menu', 'done', 'pause'].forEach((id) => $(id).classList.remove('show'));
  $('result').classList.remove('show');
  banner(`Night ${i + 1} · ${N.name}`, 1.8);
  hint(N.hint, 7);
  renderBar();
}

function nextOrder() {
  S.orderIdx++;
  S.order = DRINKS[night().orders[S.orderIdx]];
  S.cust = makeCustomer(S.night * 11 + S.orderIdx);
  S.contents = {};
  S.spilled = 0;
  S.shaken = false;
  S.vesselOn = true;
  S.patience = patienceFor(S.order, night());
  S.orderT = 0;
  renderTicket();
}

function startBetween(served, mood) {
  S.out = { cust: { ...S.cust, mood }, glass: S.order.glass, contents: { ...S.contents }, served };
  S.vesselOn = false;
  S.mode = 'between';
  S.betweenT = 0;
  S.nextDone = false;
  $('ticket').classList.add('hide');
}

function betweenStep(dt) {
  S.betweenT += dt;
  if (!S.nextDone && S.betweenT >= ENTER_AT) {
    S.nextDone = true;
    S.out = null;
    if (S.orderIdx + 1 >= night().orders.length) { finishNight(); return; }
    nextOrder();
  }
  if (S.nextDone && S.betweenT >= READY_AT) {
    S.mode = 'play';
    S.orderT = 0;
  }
}

function pick(id) {
  if (!['play', 'between', 'shake', 'calibrate'].includes(S.mode) || S.held === id) return;
  S.held = id;
  S.swapT = SWAP_T;
  S.glugAcc = 0;
  sfx.clink();
  buzz(25, 90);
  renderBar();
}

function serve() {
  if (S.mode === 'calibrate') { beginFromCalibrate(); return; }
  if (S.mode !== 'play') return;
  if (sumMl(S.contents) < 1) { hint('Pour something first.', 2); return; }
  if (S.order.shake && !S.shaken) {
    S.mode = 'shake';
    S.shake = 0;
    S.shakeIn = 0;
    S.wiggle = 0;
    banner('Shake it!', 99);
    $('shakeMeter').classList.add('show');
    hint(S.input === 'phone' ? 'Shake the phone hard, and keep a good grip.' : 'Wiggle the mouse fast, or tap Space.', 0);
    return;
  }
  finishOrder();
}

function finishOrder() {
  const r = scoreDrink(S.order, S.contents, S.spilled, S.orderT, S.patience);
  S.results.push({ name: S.order.name, ...r });
  S.tips += r.tip;
  showResult(r);
  if (r.sentBack) { sfx.bad(); buzz(300, 255); } else {
    sfx.serve(r.rating);
    buzz(50, 200);
    if (r.rating === 'Perfect pour') setTimeout(() => buzz(50, 255), 140);
  }
  const mood = r.sentBack ? -1 : r.accuracy >= 0.95 ? 1.3 : r.accuracy >= 0.8 ? 0.9 : r.accuracy >= 0.6 ? 0.4 : 0;
  startBetween(!r.sentBack, mood);
  hint('', 0);
}

function walkOut() {
  const r = { name: S.order.name, score: 0, tip: 0, rating: 'Walked out', walked: true, sentBack: false, accuracy: 0,
    parts: Object.entries(S.order.parts).map(([id, want]) => ({ id, want, got: S.contents[id] || 0, s: 0 })), spilled: S.spilled, seconds: S.orderT };
  S.results.push(r);
  showResult(r);
  sfx.bad();
  buzz(300, 255);
  startBetween(false, -1);
}

function dump() {
  if (S.mode !== 'play' && S.mode !== 'shake') return;
  if (sumMl(S.contents) < 0.5 && S.mode === 'play') return;
  S.contents = {};
  S.spilled = 0;
  S.shaken = false;
  if (S.mode === 'shake') { S.mode = 'play'; banner('', 0); $('shakeMeter').classList.remove('show'); }
  S.fx.push({ kind: 'drain', t: 0 });
  sfx.splash();
  buzz(40, 120);
  hint('Glass emptied. Start again.', 2);
}

function finishNight() {
  S.mode = 'done';
  S.vesselOn = false;
  S.cust = null;
  sfx.setPour(0);
  sfx.night();
  buzz(80, 255);
  setTimeout(() => buzz(160, 255), 160);
  const N = night();
  const max = N.orders.length * TIP_MAX;
  const stars = starsFor(S.tips, max);
  const prev = progress[S.night] || {};
  const best = Math.max(prev.best ?? 0, S.tips);
  if (stars > 0 || prev.stars) progress[S.night] = { best, stars: Math.max(prev.stars || 0, stars) };
  store.set('progress', progress);
  const last = S.night === NIGHTS.length - 1;
  $('doneTitle').textContent = stars === 0 ? 'Not this time' : last ? 'Last orders served. Every night cleared!' : 'Night complete';
  $('doneStars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? '' : 'off'}">★</span>`).join('');
  const perfect = S.results.filter((r) => r.rating === 'Perfect pour').length;
  const unhappy = S.results.filter((r) => r.sentBack || r.walked).length;
  $('doneText').textContent = `Tips $${S.tips} of $${max} · ${perfect} perfect pour${perfect === 1 ? '' : 's'}` +
    (unhappy ? ` · ${unhappy} unhappy customer${unhappy === 1 ? '' : 's'}` : '');
  const need = STAR_AT.map((f) => Math.ceil(f * max)).find((v) => S.tips < v);
  $('doneBest').textContent = stars === 0
    ? `You need $${Math.ceil(STAR_AT[0] * max)} in tips for a star${last ? '' : ' and the next night'}. Pour within ${TOL_ML} ml and serve quickly.`
    : (prev.best == null || S.tips > prev.best ? 'New best! ' : `Best $${prev.best}. `) +
      (need != null ? `$${need} for the next star. Pour within ${TOL_ML} ml and serve quickly for bigger tips.` : '');
  $('doneList').innerHTML = S.results.map((r) => `<li><span>${r.name} · ${r.rating}</span><span>$${r.tip}</span></li>`).join('');
  $('btnNext').style.display = !last && stars > 0 ? '' : 'none';
  setTimeout(() => { if (S.mode === 'done') $('done').classList.add('show'); }, 700);
}

// ---------------------------------------------------------------- Simulation

/** Where the bottle is for a given tilt: its neck slides over the glass as you start to tip. */
function pose(tilt) {
  const k = smoothstep(4, 26, tilt);
  const px = lerp(REST.x, POUR.x, k), py = lerp(REST.y, POUR.y, k);
  const a = (tilt * Math.PI) / 180;
  const dir = { x: Math.sin(a), y: -Math.cos(a) };
  return { px, py, a, dir, sx: px + dir.x * SPOUT_R, sy: py + dir.y * SPOUT_R };
}

function vesselGeom(v, x = GLASS_X) {
  return { left: x - v.w / 2, right: x + v.w / 2, rim: COUNTER_Y - v.h, floor: COUNTER_Y - BASE, maxH: v.h - BASE - 6 };
}
function levelY(v, total, x = GLASS_X) {
  const g = vesselGeom(v, x);
  return g.floor - clamp01(total / v.cap) * g.maxH;
}

function tick(dt) {
  if (S.mode === 'menu' || S.mode === 'paused' || S.mode === 'done') { S.flow = 0; sfx.setPour(0); return; }
  const want = S.mode === 'shake' ? 0 : readTilt(dt);
  S.tilt += (want - S.tilt) * (1 - Math.exp(-dt * 25));
  if (S.swapT > 0) S.swapT = Math.max(0, S.swapT - dt);
  for (const id of Object.keys(S.fetch)) {
    if ((S.fetch[id] -= dt) > 0) continue;
    delete S.fetch[id];
    S.stock[id] = BOTTLE[id].size;
    if (id === S.held) S.swapT = SWAP_T;
    sfx.clink();
    hint(`Fresh bottle of ${BOTTLE[id].name.toLowerCase()}. A full bottle pours sooner.`, 3);
    renderBar();
  }
  pour(dt);
  stepParticles(dt);
  for (const f of S.fx) f.t += dt;
  S.fx = S.fx.filter((f) => f.t < 0.6);
  if (S.mode === 'play') {
    S.orderT += dt;
    if (S.orderT >= S.patience) walkOut();
    else checkFlat(dt);
  } else if (S.mode === 'shake') {
    shakeStep(dt);
  } else if (S.mode === 'between') {
    betweenStep(dt);
    checkFlat(dt);
  }
}

function pour(dt) {
  const b = BOTTLE[S.held];
  let rate = 0;
  if ((S.mode === 'play' || S.mode === 'between') && S.swapT === 0 && !S.fetch[b.id] && S.stock[b.id] > 0) {
    rate = flowRate(b, S.stock[b.id] / b.size, S.tilt);
  }
  S.flow = rate;
  sfx.setPour(rate / 70);
  if (rate <= 0) {
    S.dryT += dt;
    if (S.dryT > 0.15) S.glugAcc = 0; // every pour counts its glugs from zero
    return;
  }
  if (S.dryT > 0) { S.run++; S.dryT = 0; }
  const head = Math.min(1, (S.tilt - lipAngle(S.stock[b.id] / b.size)) / FULL_FLOW_AT);
  const ml = Math.min(rate * dt, S.stock[b.id]);
  S.stock[b.id] -= ml;
  const p = pose(S.tilt);
  const v0 = 40 + 70 * Math.sqrt(Math.max(0, head));
  S.parts.push({ x: p.sx, y: p.sy, vx: p.dir.x * v0, vy: p.dir.y * v0, ml, id: b.id, r: rate / 70, run: S.run, st: 'air' });
  S.glugAcc += ml;
  if (S.glugAcc >= GLUG_ML) { S.glugAcc -= GLUG_ML; sfx.glug(); buzz(16, 150); }
  if (S.stock[b.id] <= 0.01) {
    S.stock[b.id] = 0;
    S.fetch[b.id] = FETCH_T;
    hint(`The ${b.name.toLowerCase()} is empty. Fetching a fresh bottle…`, FETCH_T);
    buzz(150, 120);
  }
}

function stepParticles(dt) {
  const v = S.vesselOn ? VESSELS[S.order.glass] : null;
  const g = v && vesselGeom(v);
  const surf = v ? levelY(v, sumMl(S.contents)) : 0;
  let landed = false;
  for (const p of S.parts) {
    const y0 = p.y;
    p.vy += GRAV * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.st === 'air' && g && y0 < g.rim && p.y >= g.rim) p.st = p.x > g.left + 5 && p.x < g.right - 5 ? 'in' : 'out';
    if (p.st === 'in' && p.y >= surf) {
      S.contents[p.id] = (S.contents[p.id] || 0) + p.ml;
      p.dead = true;
      landed = true;
      if (Math.random() < 0.15) S.fx.push({ kind: 'ripple', x: p.x, y: surf, t: 0 });
    } else if (p.y >= COUNTER_Y) {
      p.dead = true;
      if (S.mode === 'play' || S.mode === 'shake') spill(p.ml, p.x);
    }
  }
  S.parts = S.parts.filter((p) => !p.dead);
  if (landed && v) {
    const total = sumMl(S.contents);
    if (total > v.cap) {
      const keep = v.cap / total;
      for (const id of Object.keys(S.contents)) S.contents[id] *= keep;
      spill(total - v.cap, GLASS_X + v.w / 2);
    }
  }
}

function spill(ml, x) {
  S.spilled += ml;
  if (Math.random() < 0.3) S.fx.push({ kind: 'splat', x, y: COUNTER_Y, t: 0 });
  const now = performance.now();
  if (now - S.lastSpill > 600) {
    S.lastSpill = now;
    buzz(60, 220);
    hint('Spilling!', 1.2);
  }
}

function shakeStep(dt) {
  let rate = S.shakeIn;
  S.shakeIn = 0;
  let intensity = S.input === 'phone' ? S.shakeAmp : 0;
  if (S.input !== 'phone') {
    const a = (S.wiggle / Math.max(dt, 1e-3) / innerWidth) * 16; // mouse speed in "m/s²"
    S.wiggle = 0;
    rate += (Math.max(0, a - 6) / 28) * dt;
    intensity = a;
  }
  S.shake = Math.min(1, S.shake + rate);
  const now = performance.now();
  if (intensity > 12 && now - S.lastRattle > 110) { S.lastRattle = now; sfx.rattle(); buzz(10, 200); }
  if (S.shake >= 1) {
    S.shaken = true;
    S.mode = 'play';
    banner('', 0);
    $('shakeMeter').classList.remove('show');
    finishOrder();
  }
}

function shakeKey() {
  if (S.mode !== 'shake') return;
  S.shakeIn += 0.07;
  sfx.rattle();
  buzz(10, 200);
}

/** Lay the phone flat on the table to pause. */
function checkFlat(dt) {
  if (S.input !== 'phone' || !phoneSeen) return;
  const q = pad.state.quaternion;
  const up = 2 * (q.y * q.z - q.w * q.x); // vertical part of the screen's normal
  S.flatT = Math.abs(up) > 0.85 ? S.flatT + dt : 0;
  if (S.flatT > 1.5) pause('flat');
}

// ---------------------------------------------------------------- Input

let phoneSeen = false;
let lastPhoneT = null;
pad.addEventListener('motion', (e) => {
  phoneSeen = true;
  const t = e.detail.timeMs;
  const dtp = lastPhoneT == null ? 1 / 60 : Math.min(0.1, ((t - lastPhoneT) & 0xffff) / 1000);
  lastPhoneT = t;
  const a = Mocon.speed(e.detail.accel);
  S.shakeAmp = S.shakeAmp * 0.8 + a * 0.2;
  if (S.mode === 'shake') S.shakeIn += (Math.max(0, a - 6) / 28) * dtp;
});

/** Degrees the bottle is tipped toward the glass. */
function readTilt(dt) {
  if (S.input === 'phone') {
    if (!phoneSeen) return 0;
    // Recentred upright with the screen facing you, so the phone's top in those axes says how far it leans right.
    const q = pad.state.quaternion;
    const tx = 2 * (q.x * q.y - q.w * q.z);
    const ty = 1 - 2 * (q.x * q.x + q.z * q.z);
    const deg = (Math.atan2(tx, ty) * 180) / Math.PI;
    return deg < -120 ? MAX_TILT : clamp(deg, 0, MAX_TILT); // past upside down still counts as fully tipped
  }
  const standUp = S.mode !== 'play';
  if (!S.drag) {
    if (keys.has('fwd') && !standUp) S.manual += KEY_TIP * dt;
    else if (keys.has('back')) S.manual -= KEY_BACK * dt;
    else if (S.manualReturn || standUp) S.manual -= RETURN * dt;
  }
  S.manual = clamp(S.manual, 0, MAX_TILT);
  return S.manual;
}

const canvas = $('stage');
canvas.addEventListener('pointerdown', (e) => {
  if (S.input === 'phone') return;
  sfx.ensure();
  S.drag = { x0: e.clientX, t0: S.manual };
  S.manualReturn = false;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});
canvas.addEventListener('pointermove', (e) => {
  if (S.drag) S.manual = clamp(S.drag.t0 + ((e.clientX - S.drag.x0) / (innerWidth * DRAG_RANGE)) * 150, 0, MAX_TILT);
});
const endDrag = () => { if (S.drag) { S.drag = null; S.manualReturn = true; } };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
addEventListener('pointermove', (e) => { S.wiggle += Math.hypot(e.movementX || 0, e.movementY || 0); });

const keys = new Set();
addEventListener('keydown', (e) => {
  const playing = ['play', 'between', 'shake'].includes(S.mode);
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.add('fwd'); S.manualReturn = false; if (playing) e.preventDefault(); return; }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.add('back'); S.manualReturn = false; if (playing) e.preventDefault(); return; }
  if (e.repeat) { if (e.code === 'Space' && playing) e.preventDefault(); return; }
  if (/^[1-4]$/.test(e.key)) pick(BOTTLES[Number(e.key) - 1].id);
  else if (e.code === 'Enter' && (playing || S.mode === 'calibrate')) { serve(); e.preventDefault(); }
  else if ((e.code === 'KeyX' || e.code === 'Backspace') && playing) { dump(); e.preventDefault(); }
  else if (e.code === 'Space' && playing) { shakeKey(); e.preventDefault(); }
  else if (e.code === 'Escape' || e.code === 'KeyP') S.mode === 'paused' ? resume() : pause();
});
addEventListener('keyup', (e) => {
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.delete('fwd');
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.delete('back');
});

function buzz(ms, amp) {
  if (S.input === 'phone' && pad.connected) pad.vibrate(ms, amp).catch(() => {});
}

// ---------------------------------------------------------------- Drawing

const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1, SC = 1, OX = 0, OY = 0;
function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  SC = Math.min(W / STAGE_W, H / STAGE_H);
  OX = (W - STAGE_W * SC) / 2;
  OY = (H - STAGE_H * SC) / 2;
}
addEventListener('resize', resize);
resize();
const stageXform = () => ctx.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY);

// Back-bar bottles, generated once.
const shelf = [];
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tints = ['#6b3a1f', '#2f5d3a', '#7d6a2a', '#3a4f6b', '#8a2f3a', '#c9c2a8', '#4a3a2a'];
  for (const y of [300, 470]) {
    for (let x = -600; x < 2200; x += 34 + rnd() * 18) {
      shelf.push({ x, y, w: 26 + rnd() * 14, h: 70 + rnd() * 70, c: tints[Math.floor(rnd() * tints.length)], neck: rnd() > 0.3 });
    }
  }
}

function drawBackground(t) {
  const x0 = -OX / SC - 2, x1 = (W - OX) / SC + 2, y0 = -OY / SC - 2, y1 = (H - OY) / SC + 2;
  const wall = ctx.createLinearGradient(0, y0, 0, COUNTER_Y);
  wall.addColorStop(0, '#0b1418');
  wall.addColorStop(1, '#1b2d31');
  ctx.fillStyle = wall;
  ctx.fillRect(x0, y0, x1 - x0, COUNTER_Y - y0);
  // Pendant lights.
  for (const lx of [380, 800, 1220]) {
    const glow = ctx.createRadialGradient(lx, 90, 10, lx, 90, 420);
    glow.addColorStop(0, 'rgba(255,196,120,0.28)');
    glow.addColorStop(1, 'rgba(255,196,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 420, y0, 840, COUNTER_Y - y0);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, y0); ctx.lineTo(lx, 70); ctx.stroke();
    ctx.fillStyle = '#2a2016';
    ctx.beginPath(); ctx.moveTo(lx - 30, 96); ctx.lineTo(lx + 30, 96); ctx.lineTo(lx + 12, 70); ctx.lineTo(lx - 12, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(lx - 14, 96, 28, 4);
  }
  // Shelves and bottles.
  for (const sy of [300, 470]) {
    ctx.fillStyle = '#3a2616';
    ctx.fillRect(x0, sy, x1 - x0, 12);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x0, sy + 12, x1 - x0, 10);
  }
  for (const b of shelf) {
    if (b.x + b.w < x0 || b.x > x1) continue;
    ctx.fillStyle = b.c;
    ctx.globalAlpha = 0.75;
    const top = b.y - b.h;
    ctx.fillRect(b.x, top + (b.neck ? b.h * 0.35 : 0), b.w, b.h * (b.neck ? 0.65 : 1));
    if (b.neck) ctx.fillRect(b.x + b.w * 0.35, top, b.w * 0.3, b.h * 0.36);
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x + 3, top + b.h * 0.45, 3, b.h * 0.45);
    ctx.globalAlpha = 1;
  }
  // Neon sign, between the two right-hand lamps and above the top shelf.
  ctx.save();
  ctx.font = "400 60px 'DM Serif Display', Georgia, serif";
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(224,148,63,0.9)';
  ctx.shadowBlur = 24 + Math.sin(t * 3) * 3;
  ctx.fillStyle = '#ffcf8f';
  ctx.fillText('Last Call', 1010, 146);
  ctx.restore();
}

function drawCounter() {
  const x0 = -OX / SC - 2, x1 = (W - OX) / SC + 2, y1 = (H - OY) / SC + 2;
  const top = ctx.createLinearGradient(0, COUNTER_Y, 0, COUNTER_Y + 26);
  top.addColorStop(0, '#8a5530');
  top.addColorStop(1, '#5a3319');
  ctx.fillStyle = top;
  ctx.fillRect(x0, COUNTER_Y, x1 - x0, 26);
  ctx.fillStyle = 'rgba(255,220,180,0.25)';
  ctx.fillRect(x0, COUNTER_Y, x1 - x0, 2);
  ctx.fillStyle = '#3b2010';
  ctx.fillRect(x0, COUNTER_Y + 26, x1 - x0, y1 - COUNTER_Y - 26);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  for (let x = Math.floor(x0 / 160) * 160; x < x1; x += 160) {
    ctx.beginPath(); ctx.moveTo(x, COUNTER_Y + 40); ctx.lineTo(x, y1); ctx.stroke();
  }
  // Rubber bar mat under the glass.
  ctx.fillStyle = '#151515';
  ctx.fillRect(GLASS_X - 120, COUNTER_Y - 6, 240, 8);
}

function drawCustomer(c, x) {
  if (!c) return;
  const headY = 405;
  ctx.fillStyle = c.shirt;
  ctx.beginPath();
  ctx.moveTo(x - 125, COUNTER_Y + 10);
  ctx.quadraticCurveTo(x - 128, 500, x - 60, 488);
  ctx.lineTo(x + 60, 488);
  ctx.quadraticCurveTo(x + 128, 500, x + 125, COUNTER_Y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = c.skin;
  ctx.fillRect(x - 18, 450, 36, 44);
  // Hair behind the head for long styles.
  ctx.fillStyle = c.hair;
  if (c.style === 1) { ctx.beginPath(); ctx.ellipse(x, headY + 20, 66, 78, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = c.skin;
  ctx.beginPath(); ctx.arc(x, headY, 56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.hair;
  ctx.beginPath(); ctx.arc(x, headY - 8, 58, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  if (c.style === 2) { ctx.beginPath(); ctx.arc(x, headY - 66, 22, 0, Math.PI * 2); ctx.fill(); }
  // Face.
  ctx.fillStyle = '#1b1210';
  ctx.beginPath(); ctx.arc(x - 19, headY + 2, 5, 0, Math.PI * 2); ctx.arc(x + 19, headY + 2, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#1b1210';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const m = clamp(c.mood, -1, 1.3);
  ctx.beginPath();
  ctx.moveTo(x - 17, headY + 26);
  ctx.quadraticCurveTo(x, headY + 26 + 16 * m, x + 17, headY + 26);
  ctx.stroke();
}

function mixColor(contents, alphaBoost = 0) {
  let t = 0, r = 0, g = 0, b = 0, a = 0;
  for (const [id, ml] of Object.entries(contents)) {
    if (ml <= 0) continue;
    const c = BOTTLE[id].liquid;
    r += c[0] * ml; g += c[1] * ml; b += c[2] * ml; a += c[3] * ml; t += ml;
  }
  if (!t) return null;
  return `rgba(${Math.round(r / t)},${Math.round(g / t)},${Math.round(b / t)},${Math.min(1, a / t + alphaBoost).toFixed(2)})`;
}

function drawVessel(type, x, contents, alpha, o = {}) {
  const v = VESSELS[type];
  const g = vesselGeom(v, x);
  const total = sumMl(contents);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (o.dx || o.dy) ctx.translate(o.dx || 0, o.dy || 0);
  if (v.opaque) {
    const steel = ctx.createLinearGradient(g.left, 0, g.right, 0);
    steel.addColorStop(0, '#6f7980');
    steel.addColorStop(0.35, '#e6ecf0');
    steel.addColorStop(0.6, '#a9b3bb');
    steel.addColorStop(1, '#58626a');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(g.left, g.rim); ctx.lineTo(g.right, g.rim); ctx.lineTo(g.right - 12, COUNTER_Y); ctx.lineTo(g.left + 12, COUNTER_Y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(g.left - 2, g.rim, v.w + 4, 7);
    if (o.lid) {
      // The smaller tin, upside down on top.
      ctx.fillStyle = steel;
      ctx.beginPath();
      ctx.moveTo(g.left + 8, g.rim); ctx.lineTo(g.right - 8, g.rim); ctx.lineTo(g.right - 20, g.rim - 96); ctx.lineTo(g.left + 20, g.rim - 96);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    if (total > 0.2) {
      const y = levelY(v, total, x);
      ctx.fillStyle = mixColor(contents);
      ctx.fillRect(g.left + 4, y, v.w - 8, g.floor - y);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(g.left + 4, y, v.w - 8, 2);
      if (contents.tonic > 5) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        const span = g.floor - y;
        for (let k = 0; k < 7; k++) {
          const bx = g.left + 12 + ((k * 37) % (v.w - 24));
          const by = g.floor - ((o.t * 70 + k * 53) % Math.max(1, span));
          ctx.beginPath(); ctx.arc(bx, by, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // Ice.
    const s = type === 'rocks' ? 38 : 32;
    for (const [ix, iy] of v.ice) {
      const cx = x + ix, cy = g.floor - iy - s;
      ctx.fillStyle = 'rgba(235,248,255,0.22)';
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(cx, cy, s, s, 6); ctx.fill(); ctx.stroke();
    }
    // Glass.
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(g.left, g.rim, v.w, v.h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(g.left, g.floor, v.w, BASE);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(g.left, g.rim); ctx.lineTo(g.left, COUNTER_Y); ctx.lineTo(g.right, COUNTER_Y); ctx.lineTo(g.right, g.rim); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(g.left + 12, g.rim + 14); ctx.lineTo(g.left + 12, g.floor - 10); ctx.stroke();
    if (o.lines && o.order) {
      let cum = 0;
      ctx.font = '600 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const [id, ml] of Object.entries(o.order.parts)) {
        cum += ml;
        const y = levelY(v, cum, x);
        ctx.strokeStyle = 'rgba(255,207,143,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.moveTo(g.left - 8, y); ctx.lineTo(g.right + 8, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,207,143,0.95)';
        ctx.fillText(`${cum} ml ${BOTTLE[id].name.toLowerCase()}`, g.right + 14, y);
      }
    }
  }
  ctx.restore();
}

function bottlePath() {
  ctx.beginPath();
  ctx.moveTo(-12, -20);
  ctx.lineTo(-12, 30);
  ctx.quadraticCurveTo(-42, 40, -42, 80);
  ctx.lineTo(-42, 254);
  ctx.quadraticCurveTo(-42, 262, -34, 262);
  ctx.lineTo(34, 262);
  ctx.quadraticCurveTo(42, 262, 42, 254);
  ctx.lineTo(42, 80);
  ctx.quadraticCurveTo(42, 40, 12, 30);
  ctx.lineTo(12, -20);
  ctx.closePath();
}
const BOTTLE_PTS = [[-42, 80], [42, 80], [-42, 262], [42, 262], [-12, -20], [12, -20]];

function drawBottle(b, p, fill, alpha, yOff) {
  const cos = Math.cos(p.a), sin = Math.sin(p.a);
  const ox = p.px, oy = p.py + yOff;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(ox, oy);
  ctx.rotate(p.a);
  // Liquid stays level while the bottle tips: clip to the bottle, then fill below a flat surface.
  if (fill > 0.002) {
    let minY = Infinity, maxY = -Infinity;
    for (const [lx, ly] of BOTTLE_PTS) {
      const wy = oy + lx * sin + ly * cos;
      minY = Math.min(minY, wy);
      maxY = Math.max(maxY, wy);
    }
    const surface = maxY - clamp01(fill) * (maxY - minY);
    ctx.save();
    bottlePath();
    ctx.clip();
    stageXform();
    const c = b.liquid;
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, c[3] + 0.25)})`;
    ctx.fillRect(ox - 320, surface, 640, maxY - surface + 20);
    ctx.restore();
  }
  bottlePath();
  ctx.fillStyle = b.glass;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = b.label;
  ctx.fillRect(-36, 128, 72, 84);
  ctx.fillStyle = b.ink;
  ctx.font = '800 21px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.name.toUpperCase(), 0, 162);
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  ctx.fillText(`${b.size} ml`, 0, 188);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(-32, 90, 7, 160);
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(-14, -30, 28, 10);
  ctx.fillStyle = '#c9d1d8';
  ctx.beginPath(); ctx.moveTo(-4, -30); ctx.lineTo(4, -30); ctx.lineTo(2.5, -SPOUT_R); ctx.lineTo(-2.5, -SPOUT_R); ctx.closePath(); ctx.fill();
  // The hand on the neck.
  ctx.fillStyle = '#d9a57c';
  ctx.beginPath(); ctx.roundRect(-22, -10, 44, 32, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(80,40,20,0.35)';
  ctx.lineWidth = 2;
  for (const ky of [-1, 7, 15]) { ctx.beginPath(); ctx.moveTo(-14, ky); ctx.lineTo(14, ky); ctx.stroke(); }
  ctx.restore();
}

function drawStream() {
  const P = S.parts;
  ctx.lineCap = 'round';
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i];
    if (a.run !== b.run) continue;
    const c = BOTTLE[b.id].liquid;
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0.6, c[3])})`;
    ctx.lineWidth = 2 + 7 * b.r;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

function drawFx() {
  for (const f of S.fx) {
    const k = f.t / 0.6;
    if (f.kind === 'ripple') {
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 6 + 26 * k, 2 + 4 * k, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (f.kind === 'splat') {
      ctx.fillStyle = `rgba(200,220,230,${0.5 * (1 - k)})`;
      ctx.beginPath(); ctx.ellipse(f.x, f.y + 2, 10 + 18 * k, 3, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function render(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  stageXform();
  drawBackground(t);

  const mode = S.mode === 'paused' ? resumeMode : S.mode;
  // Customers: the one leaving, then the one arriving.
  if (mode === 'between' && S.out) {
    const k = smoothstep(LEAVE_AT, ENTER_AT, S.betweenT);
    drawCustomer(S.out.cust, CUST_X + 640 * k * k);
  } else if (S.cust) {
    const k = mode === 'between' ? easeOut((S.betweenT - ENTER_AT) / (READY_AT - ENTER_AT)) : 1;
    const c = S.cust;
    if (mode === 'play' || mode === 'shake') c.mood = lerp(1, -0.8, clamp01(S.orderT / S.patience));
    drawCustomer(c, CUST_X + (1 - k) * 560);
  }
  drawCounter();

  // A served drink slides over to the customer and leaves with them.
  if (mode === 'between' && S.out) {
    const slide = S.out.served ? easeOut(S.betweenT / 0.5) : 0;
    const leave = smoothstep(LEAVE_AT, ENTER_AT, S.betweenT);
    const x = lerp(GLASS_X, CUST_X - 130, slide) + (S.out.served ? 640 * leave * leave : 0);
    drawVessel(S.out.glass, x, S.out.contents, S.out.served ? 1 : 1 - leave, { t });
  }
  if (S.vesselOn && S.order) {
    const fadeIn = mode === 'between' ? smoothstep(ENTER_AT, ENTER_AT + 0.3, S.betweenT) : 1;
    const jitter = S.mode === 'shake' ? { dx: Math.sin(t * 60) * 6 * S.shakeAmpVis, dy: Math.cos(t * 47) * 4 * S.shakeAmpVis } : {};
    const drain = S.fx.find((f) => f.kind === 'drain');
    drawVessel(S.order.glass, GLASS_X, S.contents, fadeIn * (drain ? Math.min(1, 0.4 + drain.t) : 1),
      { lines: night().lines, order: S.order, lid: S.mode === 'shake', t, ...jitter });
  }
  drawStream();
  drawFx();

  // The bottle in your hand.
  const b = BOTTLE[S.held];
  if (S.mode !== 'menu') {
    const fetching = S.fetch[b.id] != null;
    const yOff = S.swapT > 0 ? 300 * (S.swapT / SWAP_T) ** 2 : 0;
    drawBottle(b, pose(S.tilt), S.stock[b.id] / b.size, fetching ? 0.45 : 1, yOff);
  }
}

// ---------------------------------------------------------------- HUD

let bannerT = 0;
let hintT = 0;
let resultT = 0;
function banner(text, s = 1.4) { $('banner').textContent = text; $('banner').classList.toggle('show', !!text); bannerT = s; }
function hint(text, s = 0) { $('hint').textContent = text; hintT = s; }

function renderTicket() {
  const d = S.order;
  const v = VESSELS[d.glass];
  $('ticket').innerHTML = `<small>${S.cust.name} would like</small><b>${d.name}</b><ul>` +
    Object.entries(d.parts).map(([id, ml]) => `<li><span>${BOTTLE[id].name}</span><span>${ml} ml</span></li>`).join('') +
    `</ul><div class="tags"><span>in a ${v.name}</span>${d.shake ? '<span class="shake">Shake</span>' : ''}</div><div id="patience"><i></i></div>`;
  $('ticket').classList.remove('hide');
}

function showResult(r) {
  const parts = r.parts.map((p) => {
    const off = Math.abs(p.got - p.want) > TOL_ML;
    return `<li class="${off ? 'off' : ''}"><span>${BOTTLE[p.id].name}</span><span>${Math.round(p.got)} of ${p.want} ml</span></li>`;
  }).join('');
  const notes = [];
  if (r.walked) notes.push(`${S.cust.name} gave up after ${Math.round(r.seconds)} s.`);
  else notes.push(`Served in ${Math.round(r.seconds)} s.`);
  if (r.extra >= 1) notes.push(`${Math.round(r.extra)} ml of something that isn't in it.`);
  if (r.spilled >= 3) notes.push(`${Math.round(r.spilled)} ml spilled.`);
  $('result').innerHTML = `<div class="head"><b>${r.rating}</b><span class="tip ${r.tip ? '' : 'zero'}">+$${r.tip}</span></div>` +
    `<ul>${parts}</ul><small>${notes.join(' ')}</small>`;
  $('result').classList.add('show');
  resultT = 3;
}

function renderBar() {
  const el = $('bar');
  if (!el.childElementCount) {
    BOTTLES.forEach((b, i) => {
      const btn = document.createElement('button');
      btn.className = 'well';
      btn.dataset.id = b.id;
      btn.innerHTML = `<span class="fill"><i></i></span>${b.name}<small>${i + 1}</small>`;
      btn.onclick = (e) => { sfx.ensure(); pick(b.id); e.currentTarget.blur(); };
      el.appendChild(btn);
    });
    el.insertAdjacentHTML('beforeend', '<span class="sep"></span><button class="primary" id="btnServe">Serve<small>Enter</small></button>' +
      '<button id="btnDump">Dump<small>X</small></button><button id="btnPause">Pause<small>Esc</small></button>');
    $('btnServe').onclick = (e) => { serve(); e.currentTarget.blur(); };
    $('btnDump').onclick = (e) => { dump(); e.currentTarget.blur(); };
    $('btnPause').onclick = (e) => { pause(); e.currentTarget.blur(); };
  }
  for (const btn of el.querySelectorAll('.well')) {
    const id = btn.dataset.id;
    btn.classList.toggle('on', id === S.held);
    btn.classList.toggle('away', S.fetch[id] != null);
    btn.querySelector('i').style.height = `${Math.round(100 * (S.stock[id] ?? 0) / BOTTLE[id].size)}%`;
  }
}

let barT = 0;
const shown = {};
function setHTML(id, html) { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } }
function hud(dt) {
  const N = night();
  const playing = S.mode !== 'menu';
  $('bar').style.display = playing ? '' : 'none';
  setHTML('night', playing ? `Night ${S.night + 1} · ${N.name}<small>${S.order ? `Order ${S.orderIdx + 1} of ${N.orders.length}` : 'Opening up'}</small>` : '');
  const max = N.orders.length * TIP_MAX;
  const need = STAR_AT.map((f) => Math.ceil(f * max)).find((v) => S.tips < v);
  const stars = starsFor(S.tips, max);
  setHTML('tips', playing ? `$${S.tips}<small>${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${need != null ? ` · next star at $${need}` : ''}</small>` : '');
  const pb = $('patience')?.firstElementChild;
  if (pb && S.order) {
    const left = 1 - clamp01(S.orderT / S.patience);
    pb.style.width = (left * 100).toFixed(1) + '%';
    pb.style.background = left > 0.5 ? '#4f9a4a' : left > 0.25 ? '#d08a2e' : '#c0453a';
  }
  $('shakeMeter').firstElementChild.style.width = (S.shake * 100).toFixed(1) + '%';
  S.shakeAmpVis = S.mode === 'shake' ? clamp01((S.input === 'phone' ? S.shakeAmp : 14) / 20) : 0;
  if ((barT += dt) > 0.2) { barT = 0; renderBar(); }
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').classList.remove('show');
  if (hintT > 0 && (hintT -= dt) <= 0) $('hint').textContent = '';
  if (resultT > 0 && (resultT -= dt) <= 0) $('result').classList.remove('show');
}

// ---------------------------------------------------------------- Menus, pause, phone

const LAYOUT = { title: 'Last Call', buttons: BOTTLES.map((b) => b.name).concat(['Serve', 'Dump']) };
const SERVE = BOTTLES.length, DUMP = BOTTLES.length + 1;

function unlocked(i) { return i === 0 || (progress[i - 1]?.stars ?? 0) > 0; }
function renderMenu() {
  const el = $('nights');
  el.innerHTML = '';
  NIGHTS.forEach((N, i) => {
    const b = document.createElement('button');
    const p = progress[i];
    b.className = 'nt' + (i === S.night ? ' on' : '');
    b.disabled = !unlocked(i);
    b.innerHTML = `<b>${i + 1}. ${N.name}</b><span class="stars">${p ? '★'.repeat(p.stars) + '☆'.repeat(3 - p.stars) : '☆☆☆'}</span>` +
      `<small>${p ? `best $${p.best} of $${N.orders.length * TIP_MAX}` : unlocked(i) ? `${N.orders.length} customers` : 'locked'}</small>`;
    b.onclick = () => { S.night = i; renderMenu(); };
    el.appendChild(b);
  });
  $('btnPhone').textContent = pad.connected ? 'Play with phone' : 'Connect phone';
}

function showMenu() {
  S.mode = 'menu';
  sfx.setPour(0);
  ['done', 'pause'].forEach((id) => $(id).classList.remove('show'));
  $('menu').classList.add('show');
  $('ticket').classList.add('hide');
  $('result').classList.remove('show');
  $('shakeMeter').classList.remove('show');
  banner('', 0);
  hint('');
  renderMenu();
}

function calibrate() {
  S.mode = 'calibrate';
  S.tilt = 0;
  stockUp(S.night);
  ['menu', 'done', 'pause'].forEach((id) => $(id).classList.remove('show'));
  banner('Hold it like a bottle', 99);
  hint('Hold your phone upright by its top, screen facing you, like a bottle by the neck. Then press Serve on your phone to open the bar.');
  renderBar();
}

function beginFromCalibrate() {
  pad.recenter().catch(() => {});
  banner('', 0);
  hint('');
  startNight(S.night);
}

function play() { S.input === 'phone' ? calibrate() : startNight(S.night); }

$('btnPhone').onclick = async () => {
  sfx.ensure();
  try {
    if (!pad.connected) {
      $('menuStatus').textContent = 'Choose your phone in the browser\'s list…';
      await pad.connect();
      await pad.setLayout(LAYOUT);
      $('menuStatus').textContent = `Connected: ${pad.info?.model ?? 'phone'}`;
    }
    S.input = 'phone';
    calibrate();
  } catch (err) {
    $('menuStatus').textContent = err.name === 'NotFoundError' ? 'No phone chosen.' : err.message;
  }
};
$('btnMouse').onclick = () => { sfx.ensure(); S.input = 'mouse'; startNight(S.night); };
$('btnNext').onclick = () => { S.night = Math.min(S.night + 1, NIGHTS.length - 1); play(); };
$('btnRetry').onclick = play;
$('btnNights').onclick = showMenu;
$('btnNights2').onclick = showMenu;
$('btnResume').onclick = resume;
$('btnReconnect').onclick = async () => {
  try {
    await pad.reconnect();
    await pad.setLayout(LAYOUT);
    resume();
  } catch (err) { $('pauseText').textContent = `Couldn't reconnect: ${err.message}`; }
};

let resumeMode = 'play';
function pause(reason) {
  if (!['play', 'between', 'shake'].includes(S.mode)) return;
  resumeMode = S.mode;
  S.mode = 'paused';
  S.flatT = 0;
  sfx.setPour(0);
  const lost = reason === 'disconnect';
  $('pauseTitle').textContent = lost ? 'Phone disconnected' : reason === 'flat' ? 'Phone laid down' : 'Paused';
  $('pauseText').textContent = lost ? 'Open the Mocon app on your phone, then reconnect.'
    : reason === 'flat' ? 'Pick the phone up and press Serve to carry on. To pour, tip it to the right rather than forward.'
    : S.input === 'phone' ? 'Press Serve on your phone, Esc, or Resume.' : 'Press Esc or Resume.';
  $('btnResume').style.display = lost ? 'none' : '';
  $('btnReconnect').style.display = lost ? '' : 'none';
  $('pause').classList.add('show');
}
function resume() {
  if (S.mode !== 'paused') return;
  $('pause').classList.remove('show');
  S.mode = resumeMode;
  S.flatT = 0;
}

pad.addEventListener('buttondown', (e) => {
  const i = e.detail.index;
  if (i < BOTTLES.length) pick(BOTTLES[i].id);
  else if (i === SERVE) {
    if (S.mode === 'paused') resume();
    else if (S.mode === 'done') $('btnNext').style.display !== 'none' ? $('btnNext').click() : $('btnRetry').click();
    else serve();
  } else if (i === DUMP) dump();
});
pad.addEventListener('disconnect', () => { renderMenu(); if (S.input === 'phone') pause('disconnect'); });
if (!Mocon.isSupported()) {
  $('btnPhone').disabled = true;
  $('menuStatus').textContent = 'This browser can\'t use Bluetooth. Use Chrome or Edge for phone play, or play with mouse / keys.';
}

// ---------------------------------------------------------------- Frame loop

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(dt);
  render(now / 1000);
  hud(dt);
  requestAnimationFrame(frame);
}
renderMenu();
requestAnimationFrame(frame);

// For automated checks only.
window.__lastcall = { S, BOTTLES, DRINKS, NIGHTS, VESSELS, lipAngle, flowRate, scoreDrink, starsFor, patienceFor, pose, vesselGeom,
  startNight, tick, serve, dump, pick, render, hud, pause, resume, keys };
