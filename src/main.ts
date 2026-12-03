// The Little Tank: a cozy fishtank that keeps living while you are away.
// Fish get hungry in real time, the glass slowly grows algae, and the lights follow your clock.
// Everything is saved in localStorage, so the fish are still there (and hungry) when you come back.
import './style.css';

// ---------- tuning ----------
const HOUR = 3_600_000;
const HUNGER_PER_MS = 1 / (8 * HOUR); // full to starving in about 8 hours
const DIRT_PER_MS = 1 / (72 * HOUR); // glass fully murky in about 3 days
const MAX_FISH = 8;
const MAX_PELLETS = 80;
const PELLET_FOOD = 0.12;
const STORAGE_KEY = 'living-fishtank-v1';
const GW = 32; // algae grid
const GH = 20;

// ---------- species ----------
type SpeciesId = 'goldfish' | 'tetra' | 'betta' | 'clown' | 'guppy' | 'hammerhead' | 'whale';

interface Species {
  label: string;
  body: string;
  belly: string;
  fin: string;
  length: number;
  girth: number;
  speed: number;
}

const SPECIES: Record<SpeciesId, Species> = {
  goldfish: { label: 'Fancy goldfish', body: '#f08a24', belly: '#ffd07a', fin: 'rgba(255,160,70,0.75)', length: 70, girth: 0.27, speed: 55 },
  tetra: { label: 'Neon tetra', body: '#7f9aa6', belly: '#dfe9ec', fin: 'rgba(220,235,240,0.5)', length: 40, girth: 0.19, speed: 85 },
  betta: { label: 'Betta', body: '#5b3fc4', belly: '#a25bd6', fin: 'rgba(190,70,200,0.7)', length: 64, girth: 0.23, speed: 45 },
  clown: { label: 'Clownfish', body: '#f2701d', belly: '#ff9d4d', fin: 'rgba(240,110,30,0.85)', length: 56, girth: 0.26, speed: 60 },
  guppy: { label: 'Guppy', body: '#9fb3a0', belly: '#e6efe0', fin: 'rgba(255,90,140,0.8)', length: 42, girth: 0.2, speed: 75 },
  // Not to scale. Very much not to scale.
  hammerhead: { label: 'Hammerhead shark (pocket size)', body: '#7d8c99', belly: '#e9eef2', fin: '#6b7a87', length: 68, girth: 0.15, speed: 70 },
  whale: { label: 'Great whale (pocket size)', body: '#5b8fc4', belly: '#e3edf5', fin: '#4d7fb3', length: 74, girth: 0.22, speed: 38 },
};
const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];

const NAMES = [
  'Bubbles', 'Noodle', 'Captain Fin', 'Mochi', 'Sir Gloop', 'Pickle', 'Biscuit', 'Wobble', 'Marmalade', 'Dot',
  'Ziggy', 'Pudding', 'Squiggle', 'Nemo-ish', 'Toast', 'Pip', 'Gordon', 'Lady Splash', 'Beans', 'Kevin',
];

// ---------- saved state ----------
interface FishData {
  id: string;
  name: string;
  species: SpeciesId;
  born: number;
  hunger: number;
  size: number;
  meals: number;
}

interface SaveData {
  v: 1;
  fish: FishData[];
  bigFriends?: boolean; // the shark and the whale have moved in
  algae: number[];
  lastSeen: number;
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)] as T;

function freshName(taken: Set<string>): string {
  const free = NAMES.filter((n) => !taken.has(n));
  return free.length > 0 ? pick(free) : `${pick(NAMES)} ${taken.size + 1}`;
}

function newFish(taken: Set<string>, species?: SpeciesId): FishData {
  return {
    id: Math.random().toString(36).slice(2, 10),
    name: freshName(taken),
    species: species ?? pick(SPECIES_IDS),
    born: Date.now(),
    hunger: rand(0.45, 0.65),
    size: rand(0.88, 1.12),
    meals: 0,
  };
}

function load(): { data: SaveData; away: number; first: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const data = JSON.parse(raw) as SaveData;
      if (data.v === 1 && Array.isArray(data.fish)) {
        if (!Array.isArray(data.algae) || data.algae.length !== GW * GH) data.algae = new Array<number>(GW * GH).fill(0);
        const away = Math.max(0, Date.now() - data.lastSeen);
        return { data, away, first: false };
      }
    }
  } catch {
    // corrupt save: start over
  }
  const taken = new Set<string>();
  const fish: FishData[] = [];
  for (const s of ['goldfish', 'tetra', 'clown'] as SpeciesId[]) {
    const f = newFish(taken, s);
    taken.add(f.name);
    fish.push(f);
  }
  return { data: { v: 1, fish, algae: new Array<number>(GW * GH).fill(0.02), lastSeen: Date.now() }, away: 0, first: true };
}

// Each algae cell grows at its own pace, so the murk comes in blotches.
const algaeRate = Array.from({ length: GW * GH }, (_, i) => {
  const x = i % GW;
  const y = Math.floor(i / GW);
  const n = Math.sin(x * 0.7) * Math.cos(y * 0.9) + Math.sin((x + y) * 0.35) + Math.sin(x * 1.9 + y * 1.3) * 0.4;
  const edge = Math.min(x, GW - 1 - x, y, GH - 1 - y) < 2 ? 0.4 : 0;
  return clamp(0.75 + n * 0.3 + edge, 0.3, 1.6);
});

const { data: save, away, first } = load();

function ageWorld(ms: number): void {
  for (const f of save.fish) f.hunger = clamp(f.hunger + ms * HUNGER_PER_MS, 0, 1);
  for (let i = 0; i < save.algae.length; i++) {
    save.algae[i] = clamp((save.algae[i] ?? 0) + ms * DIRT_PER_MS * (algaeRate[i] ?? 1), 0, 1);
  }
}
ageWorld(away);

function persist(): void {
  save.lastSeen = Date.now();
  save.algae = save.algae.map((a) => Math.round(a * 1000) / 1000);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // storage full or blocked: the tank still works, it just forgets
  }
}

const murk = (): number => save.algae.reduce((s, a) => s + a, 0) / save.algae.length;

// ---------- DOM ----------
const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <canvas aria-label="A fishtank. Click the water to drop food, click a fish to meet it."></canvas>
  <div class="hud"><h1>The Little Tank</h1><p class="status"></p></div>
  <div class="toolbar" role="toolbar">
    <button data-mode="feed" aria-pressed="true" title="Click the water to drop food">🍤 Feed</button>
    <button data-mode="tap" aria-pressed="false" title="Tap the glass (they will not love it)">👆 Tap glass</button>
    <button data-mode="clean" aria-pressed="false" title="Drag to wipe algae off the glass">🧽 Clean</button>
    <button class="add" title="Bring home a new fish">＋ Fish</button>
    <button class="lights" title="Turn the tank light on or off">💡 Lights</button>
  </div>
  <section class="card" hidden aria-live="polite">
    <input class="name" maxlength="24" aria-label="Fish name" />
    <div class="species"></div>
    <div class="row"><span>Fullness</span><span class="full-text"></span></div>
    <div class="bar"><span class="full-bar"></span></div>
    <div class="row"><span>Mood</span><span class="mood"></span></div>
    <div class="row"><span>Age</span><span class="age"></span></div>
    <div class="row"><span>Meals eaten</span><span class="meals"></span></div>
    <div class="actions">
      <button class="feed-one">🍤 Feed</button>
      <button class="rehome">Rehome</button>
      <button class="close" aria-label="Close">✕</button>
    </div>
  </section>
  <div class="toast" role="status"></div>
`;

const $ = <T extends Element>(sel: string): T => {
  const el = app.querySelector<T>(sel);
  if (el === null) throw new Error(`Missing ${sel}`);
  return el;
};

const canvas = $<HTMLCanvasElement>('canvas');
const ctxOrNull = canvas.getContext('2d');
if (ctxOrNull === null) throw new Error('No 2D canvas');
const ctx = ctxOrNull;
const statusEl = $<HTMLElement>('.status');
const card = $<HTMLElement>('.card');
const nameInput = $<HTMLInputElement>('.card .name');
const toastEl = $<HTMLElement>('.toast');
const addBtn = $<HTMLButtonElement>('.toolbar .add');
const lightsBtn = $<HTMLButtonElement>('.toolbar .lights');
const rehomeBtn = $<HTMLButtonElement>('.card .rehome');

let toastTimer = 0;
function toast(msg: string, ms = 4200): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---------- world ----------
let W = 0;
let H = 0;
let surfaceY = 0;
let sandY = 0;
let scale = 1;

interface Fish {
  d: FishData;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  facing: number;
  phase: number;
  wander: number;
  startle: number;
  chomp: number;
}

interface Pellet { x: number; y: number; vy: number; settled: number; drift: number }
interface Bubble { x: number; y: number; r: number; vy: number; wob: number }
interface Ripple { x: number; y: number; age: number }
interface Particle { x: number; y: number; vx: number; vy: number; age: number; life: number; kind: 'heart' | 'zzz' | 'sparkle' | 'spout' }
interface Plant { x: number; h: number; blades: number; color: string; phase: number; front: boolean; kind: 'grass' | 'kelp' }
interface Rock { x: number; w: number; h: number; color: string }
interface Pebble { x: number; y: number; r: number; color: string }

const fishes: Fish[] = [];
const pellets: Pellet[] = [];
const bubbles: Bubble[] = [];
const ripples: Ripple[] = [];
const particles: Particle[] = [];
let plants: Plant[] = [];
let rocks: Rock[] = [];
let pebbles: Pebble[] = [];

function spawn(d: FishData): Fish {
  const x = rand(W * 0.15, W * 0.85);
  const y = rand(surfaceY + 40, sandY - 40);
  return { d, x, y, vx: rand(-20, 20), vy: 0, tx: x, ty: y, facing: Math.random() < 0.5 ? -1 : 1, phase: rand(0, 6), wander: 0, startle: 0, chomp: 0 };
}

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  surfaceY = Math.max(48, H * 0.1);
  sandY = H - Math.max(70, H * 0.13);
  scale = clamp(Math.min(W, H) / 640, 0.65, 1.4);

  const r = mulberry(42);
  const greens = ['#2f8f4e', '#3aa35a', '#1f7a4a', '#4bb36b', '#5c9e3a', '#2b6e3f'];
  plants = [];
  const count = Math.max(5, Math.round(W / 85));
  for (let i = 0; i < count; i++) {
    const kelp = r() < 0.3;
    plants.push({
      x: (i + 0.2 + r() * 0.6) * (W / count),
      h: (sandY - surfaceY) * (kelp ? 0.55 + r() * 0.3 : 0.18 + r() * 0.25),
      blades: kelp ? 2 + Math.floor(r() * 2) : 4 + Math.floor(r() * 4),
      color: greens[Math.floor(r() * greens.length)] ?? '#3aa35a',
      phase: r() * 6,
      front: r() < 0.3,
      kind: kelp ? 'kelp' : 'grass',
    });
  }
  rocks = [];
  for (let i = 0; i < Math.max(3, Math.round(W / 260)); i++) {
    const g = 90 + Math.floor(r() * 50);
    rocks.push({ x: r() * W, w: (40 + r() * 70) * scale, h: (22 + r() * 35) * scale, color: `rgb(${g},${g - 8},${g - 20})` });
  }
  pebbles = [];
  for (let i = 0; i < W / 3; i++) {
    const c = ['#c9a86a', '#b48f55', '#e0c387', '#9c7b4a', '#d8b98a'][Math.floor(r() * 5)] ?? '#c9a86a';
    pebbles.push({ x: r() * W, y: sandY + 8 + r() * (H - sandY - 8), r: 1 + r() * 2.6, color: c });
  }
  for (const f of fishes) {
    f.x = clamp(f.x, 30, W - 30);
    f.y = clamp(f.y, surfaceY + 30, sandY - 30);
  }
}

// ---------- lights ----------
let lightOverride: boolean | null = null;

function naturalLight(): number {
  const d = new Date();
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 7.5 && h < 21) return 1;
  if (h >= 22 || h < 6.5) return 0.2;
  if (h < 7.5) return 0.2 + (h - 6.5) * 0.8; // sunrise
  return 1 - (h - 21) * 0.8; // dusk
}

const targetLight = (): number => (lightOverride === null ? naturalLight() : lightOverride ? 1 : 0.2);
let light = targetLight();

function updateLightsButton(): void {
  const on = targetLight() >= 0.5;
  lightsBtn.textContent = on ? '🌙 Lights off' : '💡 Lights on';
}

// ---------- interaction ----------
type Mode = 'feed' | 'tap' | 'clean';
let mode: Mode = 'feed';
let selected: Fish | null = null;
let wiping = false;
let lastWipe: { x: number; y: number } | null = null;
let taps: number[] = [];

function setMode(m: Mode): void {
  mode = m;
  canvas.className = m;
  for (const b of app?.querySelectorAll<HTMLButtonElement>('[data-mode]') ?? []) {
    b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  }
}
setMode('feed');

function dropFood(x: number, y: number, n = 4): void {
  const top = clamp(y, surfaceY + 2, sandY - 10);
  for (let i = 0; i < n && pellets.length < MAX_PELLETS; i++) {
    pellets.push({ x: x + rand(-14, 14), y: top + rand(-6, 6), vy: rand(18, 30), settled: 0, drift: rand(0, 6) });
  }
  ripples.push({ x, y: Math.min(y, surfaceY + 2), age: 0 });
}

function tapGlass(x: number, y: number): void {
  ripples.push({ x, y, age: 0 }, { x, y, age: -0.15 });
  const now = performance.now();
  taps = taps.filter((t) => now - t < 10_000);
  taps.push(now);
  for (const f of fishes) {
    const dx = f.x - x;
    const dy = f.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 320 * scale + 60) {
      const push = (1 - dist / (320 * scale + 60)) * 260 + 80;
      f.vx += (dx / dist) * push;
      f.vy += (dy / dist) * push;
      f.startle = 1.4;
      f.wander = 0;
    }
  }
}

function fishLen(f: Fish): number {
  return SPECIES[f.d.species].length * f.d.size * scale;
}

function fishAt(x: number, y: number): Fish | null {
  let best: Fish | null = null;
  let bestD = Infinity;
  for (const f of fishes) {
    const L = fishLen(f);
    const dx = (x - f.x) / (L * 0.6);
    const dy = (y - f.y) / (L * 0.4);
    const d = dx * dx + dy * dy;
    if (d < 1 && d < bestD) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

function wipe(x: number, y: number): void {
  const from = lastWipe ?? { x, y };
  const dist = Math.hypot(x - from.x, y - from.y);
  lastWipe = { x, y };
  const radius = 70 * scale + 20;
  const cw = W / GW;
  const ch = H / GH;
  const strength = clamp(0.05 + dist / 120, 0.05, 0.5);
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      const d = Math.hypot((gx + 0.5) * cw - x, (gy + 0.5) * ch - y);
      if (d < radius) {
        const i = gy * GW + gx;
        save.algae[i] = clamp((save.algae[i] ?? 0) - strength * (1 - d / radius), 0, 1);
      }
    }
  }
  if (Math.random() < 0.5) {
    particles.push({ x: x + rand(-20, 20), y: y + rand(-20, 20), vx: rand(-10, 10), vy: rand(-30, -10), age: 0, life: 0.7, kind: 'sparkle' });
  }
  algaeDirty = true;
}

canvas.addEventListener('pointerdown', (e) => {
  const x = e.clientX;
  const y = e.clientY;
  if (mode === 'clean') {
    wiping = true;
    lastWipe = null;
    canvas.setPointerCapture(e.pointerId);
    wipe(x, y);
    return;
  }
  const f = fishAt(x, y);
  if (f !== null) {
    select(f);
    return;
  }
  if (mode === 'feed') dropFood(x, y);
  else tapGlass(x, y);
});

canvas.addEventListener('pointermove', (e) => {
  if (wiping) wipe(e.clientX, e.clientY);
});
const stopWipe = (): void => {
  if (wiping) {
    wiping = false;
    persist();
  }
};
canvas.addEventListener('pointerup', stopWipe);
canvas.addEventListener('pointercancel', stopWipe);

for (const b of app.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  b.addEventListener('click', () => setMode(b.dataset.mode as Mode));
}

addBtn.addEventListener('click', () => {
  if (save.fish.length >= MAX_FISH) return;
  const d = newFish(new Set(save.fish.map((f) => f.name)));
  d.hunger = 0.35;
  save.fish.push(d);
  const f = spawn(d);
  f.y = surfaceY + 10;
  f.vy = 60;
  fishes.push(f);
  persist();
  toast(`Welcome, ${d.name} the ${SPECIES[d.species].label.toLowerCase()}!`);
  select(f);
});

lightsBtn.addEventListener('click', () => {
  const on = targetLight() >= 0.5;
  lightOverride = !on;
  // Going back to what the clock says forgets the override.
  if ((naturalLight() >= 0.5) === lightOverride) lightOverride = null;
  updateLightsButton();
});

// ---------- card ----------
let rehomeArmed = false;

function select(f: Fish | null): void {
  selected = f;
  rehomeArmed = false;
  rehomeBtn.textContent = 'Rehome';
  card.hidden = f === null;
  if (f !== null) {
    nameInput.value = f.d.name;
    renderCard();
  }
}

nameInput.addEventListener('input', () => {
  if (selected === null) return;
  const n = nameInput.value.trim();
  if (n.length > 0) {
    selected.d.name = n;
    persist();
  }
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') nameInput.blur();
});

$<HTMLButtonElement>('.card .close').addEventListener('click', () => select(null));
$<HTMLButtonElement>('.card .feed-one').addEventListener('click', () => {
  if (selected !== null) dropFood(selected.x + rand(-30, 30), surfaceY + 2, 5);
});
rehomeBtn.addEventListener('click', () => {
  if (selected === null) return;
  if (!rehomeArmed) {
    rehomeArmed = true;
    rehomeBtn.textContent = 'Sure? 🥺';
    return;
  }
  const gone = selected;
  save.fish = save.fish.filter((d) => d !== gone.d);
  fishes.splice(fishes.indexOf(gone), 1);
  persist();
  toast(`${gone.d.name} went to live with a nice family upstream.`);
  select(null);
});

function isAsleep(f: Fish): boolean {
  return light < 0.5 && f.startle <= 0;
}

function moodOf(f: Fish): string {
  const h = f.d.hunger;
  if (f.startle > 0) return 'Startled! 😱';
  if (isAsleep(f)) return 'Asleep 💤';
  if (h > 0.85) return 'Starving, feed me! 😫';
  if (taps.length >= 4) return 'Grumpy about the tapping 😤';
  if (h > 0.55) return 'Hungry 🥺';
  if (murk() > 0.55) return "Can't see through the algae 😒";
  if (h < 0.08) return 'Stuffed 🫃';
  return h < 0.3 ? 'Very happy 😊' : 'Content 🙂';
}

function ageText(born: number): string {
  const ms = Date.now() - born;
  const days = Math.floor(ms / (24 * HOUR));
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.floor(ms / HOUR);
  if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'}`;
  return 'Just arrived';
}

function renderCard(): void {
  if (selected === null) return;
  const f = selected;
  const full = 1 - f.d.hunger;
  $<HTMLElement>('.card .species').textContent = SPECIES[f.d.species].label;
  $<HTMLElement>('.card .full-text').textContent = `${Math.round(full * 100)}%`;
  const bar = $<HTMLElement>('.card .full-bar');
  bar.style.width = `${full * 100}%`;
  bar.style.background = full > 0.45 ? '#7fd88f' : full > 0.15 ? '#f1c75b' : '#ef6a5a';
  $<HTMLElement>('.card .mood').textContent = moodOf(f);
  $<HTMLElement>('.card .age').textContent = ageText(f.d.born);
  $<HTMLElement>('.card .meals').textContent = String(f.d.meals);
  if (document.activeElement !== nameInput) nameInput.value = f.d.name;
}

function renderHud(): void {
  const hungry = save.fish.filter((f) => f.hunger > 0.55);
  const m = Math.round(murk() * 100);
  const parts = [save.fish.length === 0 ? 'An empty tank' : `${save.fish.length} fish`];
  if (hungry.length > 0) parts.push(`${hungry.length} hungry`);
  parts.push(m < 8 ? 'sparkling glass' : `glass ${m}% algae`);
  parts.push(targetLight() >= 0.5 ? 'lights on' : 'night');
  statusEl.textContent = parts.join(' · ');
  addBtn.disabled = save.fish.length >= MAX_FISH;
}

// ---------- simulation ----------
function updateFish(f: Fish, dt: number, t: number): void {
  const sp = SPECIES[f.d.species];
  const L = fishLen(f);
  const asleep = isAsleep(f);
  f.startle = Math.max(0, f.startle - dt);
  f.chomp = Math.max(0, f.chomp - dt);
  f.wander -= dt;

  let maxSpeed = sp.speed * scale * (0.6 + 0.4 * scale);
  let food: Pellet | null = null;
  if (!asleep && f.d.hunger > 0.06 && pellets.length > 0) {
    let bestD = Infinity;
    for (const p of pellets) {
      const d = Math.hypot(p.x - f.x, p.y - f.y) + (p.settled > 0 ? 80 : 0);
      if (d < bestD) {
        bestD = d;
        food = p;
      }
    }
  }

  if (food !== null) {
    f.tx = food.x;
    f.ty = food.y;
    maxSpeed *= 1.7;
    if (Math.hypot(food.x - (f.x + Math.sign(f.facing) * L * 0.4), food.y - f.y) < L * 0.35 + 6) {
      pellets.splice(pellets.indexOf(food), 1);
      const wasHungry = f.d.hunger > 0.5;
      f.d.hunger = clamp(f.d.hunger - PELLET_FOOD, 0, 1);
      f.d.meals += 1;
      f.chomp = 0.25;
      if (wasHungry || Math.random() < 0.3) {
        particles.push({ x: f.x, y: f.y - L * 0.3, vx: rand(-8, 8), vy: -28, age: 0, life: 1.6, kind: 'heart' });
      }
    }
  } else if (asleep) {
    if (f.wander <= 0) {
      f.tx = clamp(f.x + rand(-60, 60), 40, W - 40);
      f.ty = rand(sandY - 110 * scale, sandY - 30 * scale);
      f.wander = rand(6, 12);
    }
    maxSpeed *= 0.18;
    if (Math.random() < dt * 0.25) {
      particles.push({ x: f.x + L * 0.3 * Math.sign(f.facing), y: f.y - L * 0.25, vx: 4, vy: -12, age: 0, life: 2.4, kind: 'zzz' });
    }
  } else {
    if (f.wander <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < 20) {
      f.tx = rand(L, W - L);
      f.ty = rand(surfaceY + L * 0.6, sandY - L * 0.5);
      f.wander = rand(3, 9);
    }
    // The whale goes up for air now and then.
    if (f.d.species === 'whale' && f.wander > 0 && Math.random() < 0.0006) {
      f.ty = surfaceY + L * 0.4;
      f.wander = 6;
    }
    // Hungry fish hang around near the surface, hoping.
    if (f.d.hunger > 0.6) f.ty = Math.min(f.ty, surfaceY + (sandY - surfaceY) * 0.3);
    if (f.d.hunger > 0.85) maxSpeed *= 0.7;
  }

  const dx = f.tx - f.x;
  const dy = f.ty - f.y;
  const dist = Math.hypot(dx, dy) || 1;
  const arrive = Math.min(1, dist / 80);
  const want = maxSpeed * arrive;
  const steer = f.startle > 0 ? 0.6 : 2.2;
  f.vx += ((dx / dist) * want - f.vx) * Math.min(1, dt * steer);
  f.vy += ((dy / dist) * want * 0.6 - f.vy) * Math.min(1, dt * steer);
  f.vy += Math.sin(t * 1.3 + f.phase) * 4 * dt;

  // soft walls
  const m = L * 0.6;
  if (f.x < m) f.vx += (m - f.x) * 6 * dt;
  if (f.x > W - m) f.vx -= (f.x - (W - m)) * 6 * dt;
  if (f.y < surfaceY + L * 0.3) f.vy += 200 * dt;
  if (f.y > sandY - L * 0.25) f.vy -= 200 * dt;

  f.x = clamp(f.x + f.vx * dt, 4, W - 4);
  f.y = clamp(f.y + f.vy * dt, surfaceY + 6, sandY - 6);

  const want_face = Math.abs(f.vx) > 4 ? Math.sign(f.vx) : Math.sign(f.facing) || 1;
  f.facing += (want_face - f.facing) * Math.min(1, dt * 5);
  const speed = Math.hypot(f.vx, f.vy);
  f.phase += dt * (asleep ? 1.5 : 3 + speed * 0.06);

  if (f.d.species === 'whale' && !asleep && f.y < surfaceY + L * 0.55 && Math.random() < dt * 0.35) {
    const hx = f.x + Math.sign(f.facing) * L * 0.2;
    for (let i = 0; i < 14; i++) {
      particles.push({ x: hx + rand(-3, 3), y: surfaceY, vx: rand(-25, 25), vy: rand(-140, -70) * scale, age: 0, life: rand(0.7, 1.1), kind: 'spout' });
    }
  }

  if (!asleep && Math.random() < dt * 0.08) {
    bubbles.push({ x: f.x + Math.sign(f.facing) * L * 0.5, y: f.y, r: rand(1.5, 3), vy: rand(25, 40), wob: rand(0, 6) });
  }
}

function update(dt: number, t: number): void {
  light += (targetLight() - light) * Math.min(1, dt * 0.8);

  for (const p of pellets) {
    if (p.settled > 0) {
      p.settled += dt;
      continue;
    }
    p.y += p.vy * dt;
    p.x += Math.sin(t * 2 + p.drift) * 6 * dt;
    if (p.y >= sandY + 4) {
      p.y = sandY + 4 + rand(0, 6);
      p.settled = 0.001;
    }
  }
  // Uneaten food rots into algae.
  for (let i = pellets.length - 1; i >= 0; i--) {
    const p = pellets[i];
    if (p !== undefined && p.settled > 40) {
      pellets.splice(i, 1);
      const gx = clamp(Math.floor((p.x / W) * GW), 0, GW - 1);
      for (let gy = GH - 4; gy < GH; gy++) {
        const k = gy * GW + gx;
        save.algae[k] = clamp((save.algae[k] ?? 0) + 0.05, 0, 1);
      }
      algaeDirty = true;
    }
  }

  for (const f of fishes) updateFish(f, dt, t);

  // bubbler
  if (Math.random() < dt * 9) {
    bubbles.push({ x: W * 0.87 + rand(-4, 4), y: sandY - 4, r: rand(2, 5.5) * scale, vy: rand(50, 90), wob: rand(0, 6) });
  }
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    if (b === undefined) continue;
    b.y -= b.vy * dt;
    b.vy += 20 * dt;
    b.x += Math.sin(t * 3 + b.wob) * 12 * dt;
    if (b.y < surfaceY) bubbles.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    if (r === undefined) continue;
    r.age += dt;
    if (r.age > 1.1) ripples.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (p === undefined) continue;
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'spout') p.vy += 220 * dt;
    if (p.age > p.life) particles.splice(i, 1);
  }
}

// ---------- drawing ----------
const algaeCanvas = document.createElement('canvas');
algaeCanvas.width = GW;
algaeCanvas.height = GH;
const actxOrNull = algaeCanvas.getContext('2d');
if (actxOrNull === null) throw new Error('No 2D canvas');
const actx = actxOrNull;
let algaeDirty = true;

function paintAlgae(): void {
  const img = actx.createImageData(GW, GH);
  for (let i = 0; i < GW * GH; i++) {
    const a = save.algae[i] ?? 0;
    const k = i * 4;
    img.data[k] = 70 + a * 30;
    img.data[k + 1] = 115 + a * 20;
    img.data[k + 2] = 40;
    img.data[k + 3] = Math.round(Math.min(1, a * 1.1) * 190);
  }
  actx.putImageData(img, 0, 0);
  algaeDirty = false;
}

function drawBackground(t: number): void {
  const g = ctx.createLinearGradient(0, surfaceY, 0, sandY);
  g.addColorStop(0, '#2aa3b8');
  g.addColorStop(0.5, '#147a92');
  g.addColorStop(1, '#0a4a62');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // air above the water
  const air = ctx.createLinearGradient(0, 0, 0, surfaceY);
  air.addColorStop(0, '#0b1f26');
  air.addColorStop(1, '#1d3e48');
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, W, surfaceY + 2);

  // light rays
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = ((i + 0.5) / 6) * W + Math.sin(t * 0.15 + i * 1.7) * 40;
    const w = 40 + Math.sin(t * 0.3 + i) * 15 + 30;
    const a = (0.05 + Math.sin(t * 0.4 + i * 2.1) * 0.025) * light;
    const ray = ctx.createLinearGradient(0, surfaceY, 0, sandY);
    ray.addColorStop(0, `rgba(220,255,240,${a})`);
    ray.addColorStop(1, 'rgba(220,255,240,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.3, surfaceY);
    ctx.lineTo(x + w * 0.3, surfaceY);
    ctx.lineTo(x + w * 1.4 + 60, sandY);
    ctx.lineTo(x - w * 0.2 + 60, sandY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPlant(p: Plant, t: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = p.color;
  for (let i = 0; i < p.blades; i++) {
    const off = (i - (p.blades - 1) / 2) * 7 * scale;
    const bx = p.x + off;
    const h = p.h * (0.7 + ((i * 37) % 10) / 30);
    const sway = Math.sin(t * 0.7 + p.phase + i * 0.6) * (p.kind === 'kelp' ? 26 : 12) * scale + off * 1.5;
    ctx.lineWidth = (p.kind === 'kelp' ? 9 : 5) * scale;
    ctx.beginPath();
    ctx.moveTo(bx, sandY + 6);
    ctx.quadraticCurveTo(bx - sway * 0.4, sandY - h * 0.55, bx + sway, sandY - h);
    ctx.stroke();
    if (p.kind === 'kelp') {
      ctx.fillStyle = p.color;
      for (let k = 1; k < 5; k++) {
        const s = k / 5;
        const lx = bx + (sway - sway * 0.4) * s * s + -sway * 0.4 * 2 * s * (1 - s) * 0.5;
        const ly = sandY - h * s;
        ctx.beginPath();
        ctx.ellipse(lx + (k % 2 ? 8 : -8) * scale, ly, 9 * scale, 4 * scale, k % 2 ? -0.5 : 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawSand(t: number): void {
  const g = ctx.createLinearGradient(0, sandY, 0, H);
  g.addColorStop(0, '#d9bb83');
  g.addColorStop(1, '#a8834d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, sandY + Math.sin(x * 0.012) * 6 + Math.sin(x * 0.031) * 3);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  for (const p of pebbles) {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // caustics on the sand
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(255,255,230,${0.06 * light})`;
  for (let i = 0; i < 14; i++) {
    const x = ((i * 97 + t * 18 * ((i % 3) + 1)) % (W + 100)) - 50;
    const y = sandY + 10 + ((i * 53) % Math.max(10, H - sandY - 15));
    ctx.beginPath();
    ctx.ellipse(x, y, 26 + (i % 4) * 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  for (const r of rocks) {
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.ellipse(r.x, sandY + 8, r.w / 2, r.h, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(r.x - r.w * 0.12, sandY + 8 - r.h * 0.6, r.w * 0.2, r.h * 0.18, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // bubbler stone
  ctx.fillStyle = '#6f7d86';
  ctx.beginPath();
  ctx.ellipse(W * 0.87, sandY + 2, 16 * scale, 8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawEye(x: number, y: number, r: number, asleep: boolean, startled: boolean): void {
  if (asleep) {
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.8, 0.2, Math.PI - 0.2);
    ctx.stroke();
    return;
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(x + r * 0.2, y, r * (startled ? 0.35 : 0.62), 0, Math.PI * 2);
  ctx.fill();
}

function paleIfStarving(f: Fish, L: number): void {
  if (f.d.hunger > 0.75) {
    ctx.fillStyle = `rgba(200,210,215,${(f.d.hunger - 0.75) * 1.6})`;
    ctx.fillRect(-L, -L, L * 2, L * 2);
  }
}

// Side view, head to the right. Sharks swish their tail side to side, which from the side looks like a flex.
function drawHammerhead(f: Fish, L: number, wag: number, asleep: boolean): void {
  const sp = SPECIES.hammerhead;
  const ry = L * sp.girth;
  const sw = wag * L * 0.12;

  // tall tail, top lobe longer
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-L * 0.4, -ry * 0.2);
  ctx.lineTo(-L * 0.68, -ry * 2.1 + sw);
  ctx.quadraticCurveTo(-L * 0.6, -ry * 0.4, -L * 0.58, sw * 0.5);
  ctx.lineTo(-L * 0.62, ry * 1.1 + sw);
  ctx.lineTo(-L * 0.4, ry * 0.25);
  ctx.closePath();
  ctx.fill();

  // big triangular dorsal fin
  ctx.beginPath();
  ctx.moveTo(L * 0.08, -ry * 0.8);
  ctx.lineTo(-L * 0.06, -ry * 2.6);
  ctx.quadraticCurveTo(-L * 0.08, -ry * 1.3, -L * 0.2, -ry * 0.7);
  ctx.closePath();
  ctx.fill();
  // small rear fins
  ctx.beginPath();
  ctx.moveTo(-L * 0.24, ry * 0.7);
  ctx.lineTo(-L * 0.32, ry * 1.5);
  ctx.lineTo(-L * 0.34, ry * 0.5);
  ctx.closePath();
  ctx.fill();

  // torpedo body
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(L * 0.42, -ry * 0.25);
  ctx.bezierCurveTo(L * 0.25, -ry * 1.2, -L * 0.2, -ry * 1.05, -L * 0.44, -ry * 0.15);
  ctx.lineTo(-L * 0.44, ry * 0.2);
  ctx.bezierCurveTo(-L * 0.2, ry * 1.0, L * 0.25, ry * 1.1, L * 0.42, ry * 0.25);
  ctx.closePath();
  const body = ctx.createLinearGradient(0, -ry, 0, ry);
  body.addColorStop(0, sp.body);
  body.addColorStop(0.55, sp.body);
  body.addColorStop(0.62, sp.belly);
  body.addColorStop(1, sp.belly);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();
  // gill slits
  ctx.strokeStyle = 'rgba(40,50,60,0.45)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const gx = L * (0.2 - i * 0.035);
    ctx.beginPath();
    ctx.moveTo(gx, -ry * 0.35);
    ctx.lineTo(gx - 2, ry * 0.25);
    ctx.stroke();
  }
  paleIfStarving(f, L);
  ctx.restore();

  // pectoral fin
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(L * 0.16, ry * 0.5);
  ctx.lineTo(L * 0.0, ry * (1.9 + Math.sin(f.phase * 1.5) * 0.2));
  ctx.lineTo(L * 0.06, ry * 0.6);
  ctx.closePath();
  ctx.fill();

  // the hammer: a flat wing across the front of the head, eyes on the tips
  const hx = L * 0.45;
  const hw = ry * 1.25; // half its width, top to bottom in side view it is mostly seen edge on
  ctx.fillStyle = sp.body;
  ctx.beginPath();
  ctx.ellipse(hx, 0, L * 0.07, hw, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath();
  ctx.ellipse(hx - L * 0.01, -hw * 0.3, L * 0.03, hw * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const er = Math.max(2, L * 0.04);
  drawEye(hx + L * 0.02, -hw + er * 1.1, er, asleep, f.startle > 0);
  drawEye(hx + L * 0.02, hw - er * 1.1, er * 0.85, asleep, f.startle > 0);
  // mouth: a little grin under the hammer
  ctx.strokeStyle = '#3a2a2a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  if (f.chomp > 0) ctx.arc(L * 0.36, ry * 0.55, er * 0.8, 0, Math.PI * 2);
  else ctx.arc(L * 0.36, ry * 0.3, er * 0.9, 0.3, Math.PI - 0.3);
  ctx.stroke();
}

// A whale's flukes are horizontal, so from the side they bob up and down.
function drawWhale(f: Fish, L: number, asleep: boolean): void {
  const sp = SPECIES.whale;
  const ry = L * sp.girth;
  const bob = Math.sin(f.phase * 1.6) * L * (asleep ? 0.02 : 0.07);

  // tail stock and flukes
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-L * 0.3, -ry * 0.5);
  ctx.quadraticCurveTo(-L * 0.5, -ry * 0.25 + bob * 0.5, -L * 0.6, bob);
  ctx.quadraticCurveTo(-L * 0.5, ry * 0.3 + bob * 0.5, -L * 0.3, ry * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-L * 0.56, bob);
  ctx.quadraticCurveTo(-L * 0.68, bob - ry * 0.7, -L * 0.8, bob - ry * 0.35);
  ctx.quadraticCurveTo(-L * 0.7, bob, -L * 0.8, bob + ry * 0.35);
  ctx.quadraticCurveTo(-L * 0.68, bob + ry * 0.7, -L * 0.56, bob);
  ctx.fill();

  // small dorsal fin far back
  ctx.beginPath();
  ctx.moveTo(-L * 0.12, -ry * 0.9);
  ctx.quadraticCurveTo(-L * 0.2, -ry * 1.35, -L * 0.26, -ry * 0.75);
  ctx.closePath();
  ctx.fill();

  // big round-headed body
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(L * 0.48, 0);
  ctx.bezierCurveTo(L * 0.48, -ry * 1.25, L * 0.05, -ry * 1.15, -L * 0.34, -ry * 0.45);
  ctx.lineTo(-L * 0.34, ry * 0.45);
  ctx.bezierCurveTo(L * 0.0, ry * 1.2, L * 0.48, ry * 1.25, L * 0.48, 0);
  ctx.closePath();
  const body = ctx.createLinearGradient(0, -ry, 0, ry);
  body.addColorStop(0, '#4677ab');
  body.addColorStop(0.5, sp.body);
  body.addColorStop(1, '#7aa6d1');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.clip();
  // pale throat with grooves
  ctx.fillStyle = sp.belly;
  ctx.beginPath();
  ctx.ellipse(L * 0.18, ry * 0.95, L * 0.3, ry * 0.55, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,85,115,0.45)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(L * 0.42, ry * (0.42 + i * 0.13));
    ctx.quadraticCurveTo(L * 0.15, ry * (0.6 + i * 0.13), -L * 0.08, ry * (0.62 + i * 0.12));
    ctx.stroke();
  }
  // barnacle freckles
  ctx.fillStyle = 'rgba(230,240,250,0.35)';
  for (const [bx, by] of [[0.32, -0.55], [0.36, -0.35], [0.28, -0.7], [0.1, -0.6]] as const) {
    ctx.beginPath();
    ctx.arc(L * bx, ry * by, Math.max(1, L * 0.012), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath();
  ctx.ellipse(L * 0.12, -ry * 0.65, L * 0.25, ry * 0.15, -0.05, 0, Math.PI * 2);
  ctx.fill();
  paleIfStarving(f, L);
  ctx.restore();

  // long flipper
  ctx.fillStyle = sp.fin;
  ctx.save();
  ctx.translate(L * 0.12, ry * 0.45);
  ctx.rotate(0.55 + Math.sin(f.phase) * (asleep ? 0.05 : 0.18));
  ctx.beginPath();
  ctx.ellipse(-L * 0.12, 0, L * 0.15, ry * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // small eye low on the head, and a long smile
  drawEye(L * 0.22, ry * 0.12, Math.max(1.8, L * 0.035), asleep, f.startle > 0);
  ctx.strokeStyle = '#1f3350';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (f.chomp > 0) {
    ctx.moveTo(L * 0.47, ry * 0.15);
    ctx.lineTo(L * 0.3, ry * 0.4);
  } else {
    ctx.moveTo(L * 0.47, ry * 0.2);
    ctx.quadraticCurveTo(L * 0.38, ry * 0.42, L * 0.26, ry * 0.36);
  }
  ctx.stroke();
}

function drawFish(f: Fish, t: number): void {
  const sp = SPECIES[f.d.species];
  const L = fishLen(f);
  const asleep = isAsleep(f);
  const wag = Math.sin(f.phase * 2) * (asleep ? 0.08 : 0.28);
  ctx.save();
  ctx.translate(f.x, f.y);
  const tilt = Math.atan2(f.vy, Math.abs(f.vx) + 20) * 0.5;
  ctx.scale(clamp(Math.abs(f.facing), 0.15, 1) * Math.sign(f.facing || 1), 1);
  ctx.rotate(tilt);

  if (selected === f) {
    ctx.strokeStyle = 'rgba(255,240,200,0.55)';
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, L * 0.75, L * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (f.d.species === 'hammerhead' || f.d.species === 'whale') {
    if (f.d.species === 'hammerhead') drawHammerhead(f, L, wag, asleep);
    else drawWhale(f, L, asleep);
    ctx.restore();
    return;
  }

  const ry = L * sp.girth;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  const tx = -L * 0.42;
  if (f.d.species === 'betta' || f.d.species === 'guppy') {
    const len = f.d.species === 'betta' ? L * 0.62 : L * 0.42;
    const spread = f.d.species === 'betta' ? L * 0.42 : L * 0.28;
    ctx.moveTo(tx, -ry * 0.3);
    ctx.quadraticCurveTo(tx - len * 0.5, -spread + wag * L * 0.4, tx - len, -spread * 0.8 + wag * L * 0.6);
    ctx.quadraticCurveTo(tx - len * 1.1, wag * L * 0.5, tx - len, spread * 0.8 + wag * L * 0.6);
    ctx.quadraticCurveTo(tx - len * 0.5, spread + wag * L * 0.4, tx, ry * 0.3);
    if (f.d.species === 'guppy') {
      const g = ctx.createLinearGradient(tx, 0, tx - len, 0);
      g.addColorStop(0, '#ff7aa8');
      g.addColorStop(0.5, '#ffb347');
      g.addColorStop(1, '#5ad1ff');
      ctx.fillStyle = g;
    }
  } else {
    const tl = L * (f.d.species === 'goldfish' ? 0.36 : 0.26);
    ctx.moveTo(tx + 4, 0);
    ctx.lineTo(tx - tl, -ry * 1.1 + wag * L * 0.3);
    ctx.quadraticCurveTo(tx - tl * 0.6, wag * L * 0.2, tx - tl, ry * 1.1 + wag * L * 0.3);
    ctx.closePath();
  }
  ctx.fill();

  // dorsal fin
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  const dh = f.d.species === 'betta' ? ry * 1.5 : ry * 0.9;
  ctx.moveTo(L * 0.12, -ry * 0.85);
  ctx.quadraticCurveTo(-L * 0.05, -ry - dh, -L * 0.28, -ry * 0.6);
  ctx.closePath();
  ctx.fill();
  if (f.d.species === 'betta') {
    ctx.beginPath();
    ctx.moveTo(L * 0.05, ry * 0.8);
    ctx.quadraticCurveTo(-L * 0.15, ry * 2.4 + wag * L * 0.3, -L * 0.36, ry * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  // body
  const body = ctx.createLinearGradient(0, -ry, 0, ry);
  body.addColorStop(0, sp.body);
  body.addColorStop(1, sp.belly);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.5, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // patterns
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.5, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  if (f.d.species === 'tetra') {
    ctx.fillStyle = '#e0303a';
    ctx.fillRect(-L * 0.5, ry * 0.05, L * 0.55, ry);
    const neon = ctx.createLinearGradient(-L * 0.5, 0, L * 0.4, 0);
    neon.addColorStop(0, '#29d3ff');
    neon.addColorStop(1, '#3a7bff');
    ctx.fillStyle = neon;
    ctx.fillRect(-L * 0.5, -ry * 0.35, L * 0.85, ry * 0.32);
  } else if (f.d.species === 'clown') {
    for (const bx of [L * 0.22, -L * 0.05, -L * 0.34]) {
      ctx.fillStyle = '#1b1b1b';
      ctx.fillRect(bx - L * 0.075, -ry, L * 0.15, ry * 2);
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(bx - L * 0.055, -ry, L * 0.11, ry * 2);
    }
  } else if (f.d.species === 'goldfish') {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-L * 0.25 + i * L * 0.11, -ry * 0.1 + (i % 2) * ry * 0.3, L * 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (f.d.species === 'betta') {
    ctx.fillStyle = 'rgba(120,200,255,0.25)';
    ctx.fillRect(-L * 0.5, -ry, L, ry * 0.7);
  }
  // shine
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(L * 0.05, -ry * 0.55, L * 0.28, ry * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  // starving fish look washed out
  if (f.d.hunger > 0.75) {
    ctx.fillStyle = `rgba(200,210,215,${(f.d.hunger - 0.75) * 1.6})`;
    ctx.fillRect(-L, -ry * 2, L * 2, ry * 4);
  }
  ctx.restore();

  // side fin
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.ellipse(L * 0.08, ry * 0.35, L * 0.12, ry * 0.3, 0.6 + Math.sin(f.phase * 1.5) * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // eye
  const ex = L * 0.3;
  const ey = -ry * 0.18;
  const er = Math.max(2.2, L * 0.065);
  if (asleep) {
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 0.8, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(ex + er * 0.25, ey, er * (f.startle > 0 ? 0.35 : 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // mouth
  ctx.fillStyle = '#5a2a1a';
  ctx.beginPath();
  if (f.chomp > 0) ctx.arc(L * 0.49, ry * 0.12, er * 0.6, 0, Math.PI * 2);
  else ctx.arc(L * 0.48, ry * 0.15, er * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  void t;
}

function drawSurface(t: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(210,250,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 12) {
    const y = surfaceY + Math.sin(x * 0.02 + t * 1.6) * 2.5 + Math.sin(x * 0.05 - t * 2.2) * 1.2;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function draw(t: number): void {
  drawBackground(t);
  for (const p of plants) if (!p.front) drawPlant(p, t);
  drawSand(t);

  ctx.fillStyle = '#8a4b22';
  for (const p of pellets) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.8 * scale + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const order = [...fishes].sort((a, b) => fishLen(a) - fishLen(b));
  for (const f of order) drawFish(f, t);
  ctx.globalAlpha = 0.85;
  for (const p of plants) if (p.front) drawPlant(p, t);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(230,250,255,0.6)';
  ctx.lineWidth = 1.2;
  for (const b of bubbles) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const r of ripples) {
    if (r.age < 0) continue;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - r.age / 1.1)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 8 + r.age * 90, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawSurface(t);

  // algae on the glass
  if (algaeDirty) paintAlgae();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(algaeCanvas, 0, 0, W, H);

  // night
  if (light < 0.99) {
    ctx.fillStyle = `rgba(4,10,35,${(1 - light) * 0.72})`;
    ctx.fillRect(0, 0, W, H);
  }

  // glass vignette
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of particles) {
    const a = 1 - p.age / p.life;
    if (p.kind === 'heart') {
      ctx.font = `${16 * scale + 6}px system-ui`;
      ctx.fillStyle = `rgba(255,120,150,${a})`;
      ctx.fillText('♥', p.x, p.y);
    } else if (p.kind === 'zzz') {
      ctx.font = `600 ${11 * scale + 6 + p.age * 4}px system-ui`;
      ctx.fillStyle = `rgba(220,230,255,${a * 0.8})`;
      ctx.fillText('z', p.x, p.y);
    } else if (p.kind === 'spout') {
      ctx.fillStyle = `rgba(210,240,255,${a * 0.85})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6 + scale, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.font = `${12 * scale + 6}px system-ui`;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillText('✦', p.x, p.y);
    }
  }
}

// ---------- loop ----------
resize();
window.addEventListener('resize', resize);
if (save.bigFriends !== true) {
  const taken = new Set(save.fish.map((f) => f.name));
  const shark = { ...newFish(taken, 'hammerhead'), name: taken.has('Hammond') ? freshName(taken) : 'Hammond' };
  taken.add(shark.name);
  const whale = { ...newFish(taken, 'whale'), name: taken.has('Big Gerald') ? freshName(taken) : 'Big Gerald' };
  save.fish.push(shark, whale);
  save.bigFriends = true;
}
for (const d of save.fish) fishes.push(spawn(d));
updateLightsButton();
renderHud();

let lastFrame = performance.now();
let lastWall = Date.now();
let slowTimer = 0;
let saveTimer = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  // The world ages by the wall clock, so time keeps passing when the tab sleeps.
  const wall = Date.now();
  ageWorld(wall - lastWall);
  lastWall = wall;

  const t = now / 1000;
  update(dt, t);
  draw(t);

  slowTimer += dt;
  if (slowTimer > 0.5) {
    slowTimer = 0;
    algaeDirty = true;
    renderHud();
    renderCard();
    updateLightsButton();
  }
  saveTimer += dt;
  if (saveTimer > 5) {
    saveTimer = 0;
    persist();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') persist();
});
window.addEventListener('pagehide', persist);
persist();

// ---------- greeting ----------
function duration(ms: number): string {
  const h = Math.floor(ms / HOUR);
  const m = Math.round((ms % HOUR) / 60_000);
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  if (h >= 1) return `${h}h ${m}m`;
  return `${m} minutes`;
}

if (first) {
  toast('Welcome to your tank! Click the water to drop food, click a fish to meet it.', 7000);
} else if (away > 10 * 60_000) {
  const hungry = save.fish.filter((f) => f.hunger > 0.55).map((f) => f.name);
  let msg = `You were away ${duration(away)}.`;
  if (hungry.length === 1) msg += ` ${hungry[0]} is hungry.`;
  else if (hungry.length > 1) msg += ` ${hungry.slice(0, -1).join(', ')} and ${hungry.at(-1)} are hungry.`;
  else msg += ' Everyone is doing fine.';
  if (murk() > 0.4) msg += ' The glass could use a wipe.';
  toast(msg, 8000);
}
