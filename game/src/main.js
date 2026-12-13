// Emberfall Tactics — an original turn-based tactics game.
// Four heroes (Knight, Archer, Mage, Cleric) cross three ember-scarred maps
// against the Ashen Host. Initiative turn order, BFS movement with terrain
// costs, attack ranges with cover and counterattacks, per-class abilities
// paid in MP, and an enemy AI that hunts the weakest hero it can reach.
// Plain canvas 2D, synthesised WebAudio, no assets, no network: it plays
// offline from static files. Deterministic screenshot scenes live at
// ?shot=start|play|battle|victory&seed=7.

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
const COLS = 12, ROWS = 8, TS = 67, OX = 26, OY = 96;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rng() { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ------------------------------------------------------------------ data
const TERRAIN = {
  '.': { name: 'Embergrass', cost: 1 },
  'F': { name: 'Ashwood', cost: 2, cover: 25, def: 2 },
  'H': { name: 'Cinder Hill', cost: 2, hill: true },
  'W': { name: 'River', cost: 99, blocked: true },
  '#': { name: 'Keep Wall', cost: 99, blocked: true },
  'E': { name: 'Ember Crack', cost: 1, hazard: 3 },
  'B': { name: 'Bridge', cost: 1 },
};
const CLASSES = {
  knight: { label: 'Knight', hp: 38, atk: 11, def: 5, mov: 4, rmin: 1, rmax: 1, spd: 6, mp: 10, color: '#4f83cc', dark: '#2c4f80', ability: 'Shield Wall', abCost: 4, abText: 'Shield self + adjacent allies (+8)' },
  archer: { label: 'Archer', hp: 26, atk: 10, def: 2, mov: 5, rmin: 2, rmax: 3, spd: 9, mp: 10, color: '#58a05c', dark: '#35663a', ability: 'Piercing Volley', abCost: 5, abText: 'Cross-shaped volley, range 2-5, ignores cover' },
  mage:   { label: 'Mage',   hp: 24, atk: 13, def: 1, mov: 4, rmin: 1, rmax: 3, spd: 7, mp: 12, color: '#9b59c9', dark: '#63357f', ability: 'Ember Nova', abCost: 6, abText: '3x3 blast, range 1-3, heavy damage' },
  cleric: { label: 'Cleric', hp: 28, atk: 8,  def: 3, mov: 4, rmin: 1, rmax: 2, spd: 8, mp: 12, color: '#e3b341', dark: '#9a741f', ability: 'Radiant Mend', abCost: 5, abText: 'Heal an ally in range 3 for 15' },
  imp:     { label: 'Ash Imp',     hp: 16, atk: 8,  def: 1, mov: 5, rmin: 1, rmax: 1, spd: 8,  mp: 0, color: '#d96c4a', dark: '#8f3d22' },
  wolf:    { label: 'Thorn Wolf',  hp: 18, atk: 9,  def: 1, mov: 6, rmin: 1, rmax: 1, spd: 11, mp: 0, color: '#8a7f72', dark: '#574d42' },
  acolyte: { label: 'Hex Acolyte', hp: 18, atk: 10, def: 1, mov: 4, rmin: 1, rmax: 3, spd: 7,  mp: 0, color: '#b03a5b', dark: '#6e2138' },
  brute:   { label: 'Cinder Brute',hp: 32, atk: 11, def: 4, mov: 3, rmin: 1, rmax: 1, spd: 4,  mp: 0, color: '#a8542e', dark: '#66301a' },
  warlord: { label: 'Ember Warlord',hp: 44, atk: 13, def: 5, mov: 4, rmin: 1, rmax: 2, spd: 8, mp: 0, color: '#c22f2f', dark: '#701616' },
};
const MAPS = [
  { name: 'Map 1 · Ember Ford', objective: 'Defeat the Ashen Host at the ford',
    rows: ['..F...WW.F..', '....F.WW..H.', '.H....WW.F..', '......BB....',
           '..F...BB..F.', '....H.WW....', '.F....WW.HF.', '....F.WW....'],
    foes: [['imp', 8, 2], ['imp', 9, 5], ['wolf', 10, 3], ['acolyte', 10, 6], ['brute', 9, 1]] },
  { name: 'Map 2 · The Ashwood', objective: 'Burn through the Ashwood ambush',
    rows: ['.FF..E..FF..', 'F..F....F.H.', '..F.##...F..', '.H..##.E....',
           '....E...FF..', '.FF....#..F.', '..F.H..#....', '.F...E...FF.'],
    foes: [['wolf', 8, 1], ['wolf', 9, 6], ['imp', 8, 4], ['imp', 10, 2], ['acolyte', 10, 5], ['brute', 9, 3]] },
  { name: 'Map 3 · Cinder Keep', objective: 'Slay the Ember Warlord in his keep',
    rows: ['..F....#....', '....E..#.H..', '.H.....#....', '.......E....',
           '..F....#....', '....H..#.F..', '.F..E..#....', '.......#....'],
    foes: [['imp', 8, 1], ['imp', 8, 6], ['wolf', 9, 4], ['acolyte', 10, 5], ['brute', 9, 2], ['warlord', 10, 3]] },
];
const HERO_DEFS = [['knight', 'Bram', 1, 2], ['archer', 'Lyra', 1, 3], ['mage', 'Solen', 0, 4], ['cleric', 'Mira', 1, 5]];

// ------------------------------------------------------------------ state
let screen = 'title';            // title | play | mapclear | victory | defeat
let paused = false, muted = false;
let mapIdx = 0, round = 1, units = [], queue = [], qi = 0;
let mode = 'move';               // move | action | ability | anim | enemy
let moveTiles = new Map(), hover = null, cursor = { x: 1, y: 3 };
let logLines = [], floaters = [], particles = [], projectiles = [], buttons = [];
let anim = null, enemyTimer = 0, startPos = null, movedThisTurn = false;
let stats = { turns: 0, dealt: 0, taken: 0, kills: 0, heals: 0 };
let shake = 0, flash = null;
const now = () => (SHOT ? 1400 : performance.now());

function makeUnit(cls, name, x, y, team) {
  const c = CLASSES[cls];
  return { cls, name, x, y, team, hp: c.hp, maxhp: c.hp, mp: c.mp, maxmp: c.mp,
           shield: 0, alive: true, px: x, py: y, flashT: 0, deadT: 0 };
}
function terrainAt(x, y) { return TERRAIN[MAPS[mapIdx].rows[y][x]]; }
function unitAt(x, y) { return units.find(u => u.alive && u.x === x && u.y === y); }
function active() { return units.find(u => u.id === queue[qi]); }
function heroes() { return units.filter(u => u.team === 'hero'); }
function foes() { return units.filter(u => u.team === 'foe' && u.alive); }
function log(s) { logLines.push(s); if (logLines.length > 30) logLines.shift(); }

function startCampaign() {
  mapIdx = 0; stats = { turns: 0, dealt: 0, taken: 0, kills: 0, heals: 0 };
  units = HERO_DEFS.map(([cls, name, x, y], i) => ({ ...makeUnit(cls, name, x, y, 'hero'), id: 'h' + i }));
  loadMap(0, true);
  screen = 'play';
}
function loadMap(idx, fresh) {
  mapIdx = idx; round = 1; floaters = []; projectiles = []; logLines = [];
  const hs = units.filter(u => u.team === 'hero');
  HERO_DEFS.forEach(([, , x, y], i) => {
    const h = hs[i]; h.x = x; h.y = y; h.px = x; h.py = y; h.shield = 0;
    if (!fresh) { h.alive = true; h.hp = clamp(h.hp + Math.ceil(h.maxhp * 0.45), Math.ceil(h.maxhp / 2), h.maxhp); h.mp = h.maxmp; }
  });
  units = [...hs, ...MAPS[idx].foes.map(([cls, x, y], i) =>
    ({ ...makeUnit(cls, CLASSES[cls].label, x, y, 'foe'), id: 'f' + i }))];
  log('— ' + MAPS[idx].name + ' —');
  log(MAPS[idx].objective + '.');
  buildQueue(); beginTurn();
}
function buildQueue() {
  queue = units.filter(u => u.alive)
    .sort((a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd || (a.team === 'hero' ? -1 : 1))
    .map(u => u.id);
  qi = 0;
}
function beginTurn() {
  let guard = 0;
  while (guard++ < 60) {
    const u = active();
    if (u && u.alive) break;
    qi++;
    if (qi >= queue.length) { round++; buildQueue(); log('— Round ' + round + ' —'); }
  }
  const u = active(); if (!u) return;
  stats.turns++;
  u.mp = Math.min(u.maxmp, u.mp + 2);
  startPos = { x: u.x, y: u.y }; movedThisTurn = false;
  cursor = { x: u.x, y: u.y };
  if (u.team === 'hero') { mode = 'move'; moveTiles = reachable(u); sfx('turn'); }
  else { mode = 'enemy'; enemyTimer = SHOT ? 1e9 : 0.55; }
  statusEl.textContent = u.name + "'s turn. " + MAPS[mapIdx].objective;
}
function endTurn() {
  const u = active();
  if (u && u.alive && terrainAt(u.x, u.y).hazard) {
    hurt(u, terrainAt(u.x, u.y).hazard, null, 'ember');
    log(u.name + ' is scorched by the ember crack (-3).');
  }
  if (checkEnd()) return;
  qi++;
  if (qi >= queue.length) { round++; buildQueue(); log('— Round ' + round + ' —'); }
  beginTurn();
}
function checkEnd() {
  if (foes().length === 0) {
    if (mapIdx >= MAPS.length - 1) { screen = 'victory'; sfx('victory'); }
    else { screen = 'mapclear'; sfx('clear'); }
    return true;
  }
  if (heroes().every(h => !h.alive)) { screen = 'defeat'; sfx('defeat'); return true; }
  return false;
}

// ------------------------------------------------------------- movement
function reachable(u) {
  const c = CLASSES[u.cls], seen = new Map(), pq = [[u.x, u.y, 0, []]];
  seen.set(key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [] });
  while (pq.length) {
    pq.sort((a, b) => a[2] - b[2]);
    const [x, y, cost, path] = pq.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const t = terrainAt(nx, ny); if (t.blocked) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.team !== u.team) continue;              // cannot pass enemies
      const nc = cost + t.cost; if (nc > c.mov) continue;
      const k = key(nx, ny), prev = seen.get(k);
      if (prev && prev.cost <= nc) continue;
      const np = [...path, { x: nx, y: ny }];
      seen.set(k, { x: nx, y: ny, cost: nc, path: np });
      pq.push([nx, ny, nc, np]);
    }
  }
  for (const [k, v] of seen) { const occ = unitAt(v.x, v.y); if (occ && occ !== u) seen.delete(k); }
  return seen;
}
function rangeOf(u) { const c = CLASSES[u.cls]; return { min: c.rmin, max: c.rmax + (terrainAt(u.x, u.y).hill && c.rmax > 1 ? 1 : 0) }; }
function inRange(u, tx, ty) { const r = rangeOf(u), d = Math.abs(u.x - tx) + Math.abs(u.y - ty); return d >= r.min && d <= r.max; }
function attackTiles(u) {
  const r = rangeOf(u), out = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(u.x - x) + Math.abs(u.y - y);
    if (d >= r.min && d <= r.max) out.push({ x, y });
  }
  return out;
}

// ---------------------------------------------------------------- combat
function preview(atk, def, bonus = 0, ignoreCover = false) {
  const a = CLASSES[atk.cls], d = CLASSES[def.cls], t = terrainAt(def.x, def.y);
  const dmg = Math.max(1, a.atk + bonus - d.def - (t.def || 0));
  let hit = 92 - (ignoreCover ? 0 : (t.cover || 0)) + (terrainAt(atk.x, atk.y).hill ? 8 : 0);
  return { dmg, hit: clamp(hit, 55, 100) };
}
function hurt(u, amount, source, kind) {
  let left = amount;
  if (u.shield > 0 && kind !== 'ember') { const absorbed = Math.min(u.shield, left); u.shield -= absorbed; left -= absorbed; }
  u.hp -= left; u.flashT = 0.25;
  floaters.push({ x: u.x, y: u.y, text: '-' + amount, color: kind === 'ember' ? '#ff9a3c' : '#ffd9d9', t: 0 });
  burst(u.x, u.y, kind === 'ember' ? '#ff8a3c' : '#ff5a4a', 10);
  if (u.team === 'hero') stats.taken += amount; else if (source && source.team === 'hero') stats.dealt += amount;
  if (u.hp <= 0 && u.alive) {
    u.alive = false; u.hp = 0; u.deadT = 0.6;
    floaters.push({ x: u.x, y: u.y, text: 'DOWN!', color: '#ffffff', t: -0.2 });
    burst(u.x, u.y, '#ffffff', 22); sfx('death');
    log(u.name + ' falls!');
    if (u.team === 'foe') stats.kills++;
  }
}
function strike(atk, def, bonus = 0, ignoreCover = false, done) {
  const p = preview(atk, def, bonus, ignoreCover);
  const ranged = dist(atk, def) > 1;
  const fire = () => {
    if (rng() * 100 > p.hit) {
      floaters.push({ x: def.x, y: def.y, text: 'MISS', color: '#cfd8ff', t: 0 });
      log(atk.name + ' misses ' + def.name + ' (' + p.hit + '% to hit).'); sfx('miss');
    } else {
      const crit = rng() < 0.1;
      const dmg = Math.max(1, Math.round((p.dmg + ri(-1, 2)) * (crit ? 1.5 : 1)));
      hurt(def, dmg, atk);
      if (crit) floaters.push({ x: def.x, y: def.y, text: 'CRIT!', color: '#ffe45e', t: -0.25 });
      log(atk.name + ' hits ' + def.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
      sfx(ranged ? 'shot' : 'sword'); shake = Math.max(shake, crit ? 5 : 2);
    }
    if (done) done();
  };
  if (ranged) { projectiles.push({ x0: atk.x, y0: atk.y, x1: def.x, y1: def.y, t: 0, color: atk.team === 'hero' ? '#ffe9a8' : '#ff9a8a', done: fire }); sfx('bow'); }
  else { anim = { kind: 'lunge', u: atk, tx: def.x, ty: def.y, t: 0, done: fire }; }
}
function heroAttack(def) {
  const u = active(); mode = 'anim';
  strike(u, def, 0, false, () => {
    if (def.alive && inRange(def, u.x, u.y)) {
      log(def.name + ' counterattacks!');
      setTimeout(() => strike(def, u, -2, false, () => endTurn()), SHOT ? 0 : 260);
    } else endTurn();
  });
}
function abilityTiles(u) {
  const out = [];
  const push = (x, y) => { if (x >= 0 && y >= 0 && x < COLS && y < ROWS) out.push({ x, y }); };
  if (u.cls === 'archer') { for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const d = Math.abs(u.x - x) + Math.abs(u.y - y); if (d >= 2 && d <= 5) push(x, y); } }
  else if (u.cls === 'mage') { for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const d = Math.abs(u.x - x) + Math.abs(u.y - y); if (d >= 1 && d <= 3) push(x, y); } }
  else if (u.cls === 'cleric') { for (const h of heroes()) if (h.alive && dist(u, h) <= 3) push(h.x, h.y); }
  return out;
}
function abilityArea(u, tx, ty) {
  if (u.cls === 'archer') return [{ x: tx, y: ty }, { x: tx + 1, y: ty }, { x: tx - 1, y: ty }, { x: tx, y: ty + 1 }, { x: tx, y: ty - 1 }]
    .filter(p => p.x >= 0 && p.y >= 0 && p.x < COLS && p.y < ROWS);
  if (u.cls === 'mage') { const o = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = tx + dx, y = ty + dy; if (x >= 0 && y >= 0 && x < COLS && y < ROWS) o.push({ x, y }); } return o; }
  return [{ x: tx, y: ty }];
}
function useAbility(tx, ty) {
  const u = active(), c = CLASSES[u.cls];
  if (u.mp < c.abCost) { log('Not enough MP for ' + c.ability + '.'); return; }
  u.mp -= c.abCost; mode = 'anim';
  if (u.cls === 'knight') {
    for (const h of heroes()) if (h.alive && dist(u, h) <= 1) { h.shield += 8; floaters.push({ x: h.x, y: h.y, text: 'SHIELD +8', color: '#9fd0ff', t: 0 }); burst(h.x, h.y, '#9fd0ff', 8); }
    log(u.name + ' raises Shield Wall over the squad.'); sfx('shield');
    setTimeout(endTurn, SHOT ? 0 : 420); return;
  }
  if (u.cls === 'cleric') {
    const ally = unitAt(tx, ty);
    if (!ally || ally.team !== 'hero') { u.mp += c.abCost; mode = 'ability'; return; }
    const healed = Math.min(15, ally.maxhp - ally.hp);
    ally.hp += healed; stats.heals += healed;
    floaters.push({ x: ally.x, y: ally.y, text: '+' + healed + ' HP', color: '#a8ffb0', t: 0 });
    burst(ally.x, ally.y, '#ffe9a8', 16);
    log(u.name + ' mends ' + ally.name + ' for ' + healed + ' HP.'); sfx('heal');
    setTimeout(endTurn, SHOT ? 0 : 420); return;
  }
  const area = abilityArea(u, tx, ty);
  flash = { tiles: area, t: 0.45, color: u.cls === 'mage' ? '255,120,40' : '180,220,255' };
  shake = Math.max(shake, 4); sfx(u.cls === 'mage' ? 'nova' : 'volley');
  log(u.name + ' unleashes ' + c.ability + '!');
  const targets = area.map(p => unitAt(p.x, p.y)).filter(t => t && t.team === 'foe');
  setTimeout(() => {
    for (const t of targets) {
      const p = preview(u, t, u.cls === 'mage' ? 2 : -2, u.cls === 'archer');
      hurt(t, Math.max(1, p.dmg + ri(-1, 2)), u);
      log('  ' + t.name + ' takes ' + p.dmg + ' from ' + c.ability + '.');
    }
    if (!targets.length) log('  …but it strikes only empty ground.');
    endTurn();
  }, SHOT ? 0 : 380);
}

// ---------------------------------------------------------------- enemy AI
function enemyTurn(u) {
  mode = 'anim';
  const reach = reachable(u);
  const targets = heroes().filter(h => h.alive);
  let best = null;
  for (const tile of reach.values()) {
    for (const h of targets) {
      const d = Math.abs(tile.x - h.x) + Math.abs(tile.y - h.y);
      const r = { min: CLASSES[u.cls].rmin, max: CLASSES[u.cls].rmax + (terrainAt(tile.x, tile.y).hill && CLASSES[u.cls].rmax > 1 ? 1 : 0) };
      const canHit = d >= r.min && d <= r.max;
      let score = -d * 10 - h.hp * 0.35 + (terrainAt(tile.x, tile.y).cover ? 6 : 0) - (terrainAt(tile.x, tile.y).hazard ? 25 : 0);
      if (canHit) score += 1000 + (h.maxhp - h.hp) * 2 + (h.hp <= preview(u, h).dmg ? 500 : 0);
      if (!best || score > best.score) best = { tile, target: h, canHit, score };
    }
  }
  const go = () => {
    if (best && best.canHit && best.target.alive) {
      strike(u, best.target, 0, false, () => {
        if (best.target.alive && inRange(best.target, u.x, u.y)) {
          log(best.target.name + ' counterattacks!');
          setTimeout(() => strike(best.target, u, -2, false, () => endTurn()), 260);
        } else endTurn();
      });
    } else { log(u.name + ' advances through the embers.'); endTurn(); }
  };
  if (best && (best.tile.x !== u.x || best.tile.y !== u.y)) animateMove(u, best.tile.path, go);
  else go();
}
function animateMove(u, path, done) {
  if (!path.length) { done(); return; }
  anim = { kind: 'move', u, path: [...path], t: 0, done };
  sfx('step');
}

// ---------------------------------------------------------------- effects
function burst(tx, ty, color, n) {
  for (let i = 0; i < n; i++) particles.push({
    x: OX + tx * TS + TS / 2, y: OY + ty * TS + TS / 2,
    vx: (rng() - 0.5) * 190, vy: (rng() - 0.8) * 190, t: 0, life: 0.5 + rng() * 0.5, color, r: 2 + rng() * 3 });
}
let AC = null, master = null;
function initAudio() {
  if (AC || SHOT) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    startAmbience();
  } catch (e) { AC = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, freq, delay = 0) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + delay;
  const len = Math.floor(AC.sampleRate * dur);
  const buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = AC.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start(t0);
}
function startAmbience() {   // low ember drone + slow minor pad, all synthesised
  if (!AC) return;
  const g = AC.createGain(); g.gain.value = 0.035; g.connect(master);
  for (const f of [110, 164.8, 220]) {
    const o = AC.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.frequency.value = 0.07 + f / 4000; lg.gain.value = 0.012;
    lfo.connect(lg); lg.connect(g.gain);
    o.connect(g); o.start(); lfo.start();
  }
}
function sfx(name) {
  if (!AC || muted) return;
  if (name === 'select') tone(660, 0.07, 'triangle', 0.12);
  else if (name === 'turn') { tone(523, 0.1, 'triangle', 0.14); tone(784, 0.14, 'triangle', 0.12, null, 0.07); }
  else if (name === 'step') { noiseBurst(0.05, 0.05, 500); noiseBurst(0.05, 0.05, 420, 0.14); noiseBurst(0.05, 0.05, 540, 0.28); }
  else if (name === 'sword') { noiseBurst(0.16, 0.22, 2600); tone(190, 0.14, 'square', 0.1, 90); }
  else if (name === 'bow') { tone(900, 0.16, 'sawtooth', 0.05, 300); noiseBurst(0.1, 0.08, 1800); }
  else if (name === 'shot') { noiseBurst(0.1, 0.16, 1200); tone(240, 0.12, 'triangle', 0.14, 120); }
  else if (name === 'miss') tone(480, 0.18, 'sine', 0.1, 220);
  else if (name === 'shield') { tone(392, 0.3, 'triangle', 0.16); tone(587, 0.34, 'triangle', 0.13, null, 0.08); }
  else if (name === 'heal') [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, 'sine', 0.13, null, i * 0.09));
  else if (name === 'nova') { noiseBurst(0.5, 0.3, 300); tone(90, 0.5, 'sine', 0.3, 45); tone(1200, 0.3, 'sawtooth', 0.06, 200); }
  else if (name === 'volley') for (let i = 0; i < 5; i++) { tone(1000 - i * 90, 0.13, 'sawtooth', 0.045, 350, i * 0.06); noiseBurst(0.07, 0.07, 2000, i * 0.06); }
  else if (name === 'death') { tone(330, 0.4, 'triangle', 0.18, 82); noiseBurst(0.3, 0.12, 400); }
  else if (name === 'clear') [392, 523, 659, 784].forEach((f, i) => tone(f, 0.32, 'triangle', 0.16, null, i * 0.12));
  else if (name === 'victory') [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.17, null, i * 0.15));
  else if (name === 'defeat') [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, null, i * 0.2));
}
// Deterministic screenshot scenes (?shot=start|play|battle|victory&seed=7):
// real game states staged mid-campaign so the grid, movement and attack
// highlights, turn order and objectives all read clearly in one frame.
function setupShot() {
  if (!SHOT || SHOT === 'start') { screen = 'title'; return; }
  startCampaign();
  const hero = cls => units.find(u => u.cls === cls);
  const place = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
  if (SHOT === 'play') {
    // Lyra the Archer mid-ford: blue movement tiles, a red foe in bow range.
    place(hero('knight'), 4, 3, 29); place(hero('archer'), 5, 4, 24);
    place(hero('mage'), 3, 5, 22); place(hero('cleric'), 4, 5, 26);
    const imp = units.find(u => u.cls === 'imp'); place(imp, 8, 4, 11);
    const wolf = units.find(u => u.cls === 'wolf'); place(wolf, 9, 3, 18);
    hero('knight').shield = 8;
    round = 2;
    buildQueue();
    qi = queue.indexOf(hero('archer').id);
    mode = 'move'; movedThisTurn = false;
    startPos = { x: 5, y: 4 }; cursor = { x: 8, y: 4 };
    moveTiles = reachable(hero('archer'));
    hover = { mx: OX + 8 * TS + 30, my: OY + 4 * TS + 30, tx: 8, ty: 4 };
    logLines = ['— Map 1 · Ember Ford —', 'Bram raises Shield Wall over the squad.',
                'Thorn Wolf hits Bram for 3 (shield absorbs).', 'Lyra takes aim across the bridge…'];
  } else if (SHOT === 'battle') {
    loadMap(1, false);
    place(hero('knight'), 5, 3, 21); place(hero('archer'), 4, 2, 17);
    place(hero('mage'), 5, 5, 15); place(hero('cleric'), 4, 5, 23);
    const foesNow = units.filter(u => u.team === 'foe');
    place(foesNow[0], 7, 4, 9); place(foesNow[1], 8, 5, 14); place(foesNow[2], 7, 6, 16);
    place(foesNow[3], 9, 2, 12); place(foesNow[4], 10, 5, 18); place(foesNow[5], 8, 3, 27);
    hero('mage').mp = 12;
    round = 3;
    buildQueue();
    qi = queue.indexOf(hero('mage').id);
    mode = 'ability'; movedThisTurn = true;
    startPos = { x: 4, y: 5 }; cursor = { x: 7, y: 5 };
    hover = { mx: OX + 7 * TS + 30, my: OY + 5 * TS + 30, tx: 7, ty: 5 };
    logLines = ['— Map 2 · The Ashwood —', 'Cinder Brute hits Bram for 7.',
                'Mira mends Solen for 15 HP.', 'Solen gathers the embers for Ember Nova…'];
    floaters = [{ x: 5, y: 3, text: '-7', color: '#ffd9d9', t: 0.35 },
                { x: 5, y: 5, text: '+15 HP', color: '#a8ffb0', t: 0.5 }];
  } else if (SHOT === 'victory') {
    loadMap(2, false);
    place(hero('knight'), 8, 3, 24); place(hero('archer'), 7, 2, 19);
    place(hero('mage'), 7, 4, 16); place(hero('cleric'), 6, 3, 22);
    for (const f of units.filter(u => u.team === 'foe')) { f.alive = false; f.hp = 0; f.deadT = 0; }
    stats = { turns: 54, dealt: 212, taken: 68, kills: 17, heals: 45 };
    round = 5;
    buildQueue(); qi = 0;
    logLines = ['Solen unleashes Ember Nova!', 'Ember Warlord falls!', 'The keep is silent.'];
    screen = 'victory';
  }
}

// ---------------------------------------------------------------- input
function tileFromEvent(e) {
  const r = cv.getBoundingClientRect();
  const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
  return { mx, my, tx: Math.floor((mx - OX) / TS), ty: Math.floor((my - OY) / TS) };
}
cv.addEventListener('mousemove', e => { const t = tileFromEvent(e); hover = t; if (t.tx >= 0 && t.tx < COLS && t.ty >= 0 && t.ty < ROWS) cursor = { x: t.tx, y: t.ty }; });
cv.addEventListener('click', e => {
  const t = tileFromEvent(e); initAudio();
  for (const b of buttons) if (t.mx >= b.x && t.mx <= b.x + b.w && t.my >= b.y && t.my <= b.y + b.h) { b.fn(); return; }
  if (screen === 'title') { startCampaign(); return; }
  if (screen === 'mapclear') { loadMap(mapIdx + 1, false); screen = 'play'; return; }
  if (screen === 'victory' || screen === 'defeat') { screen = 'title'; return; }
  if (screen !== 'play' || paused) return;
  const u = active(); if (!u || u.team !== 'hero' || mode === 'anim' || mode === 'enemy') return;
  const { tx, ty } = t; if (tx < 0 || tx >= COLS || ty < 0 || ty >= ROWS) return;
  const clicked = unitAt(tx, ty);
  if (mode === 'ability') {
    if (abilityTiles(u).some(p => p.x === tx && p.y === ty)) useAbility(tx, ty);
    else { mode = movedThisTurn ? 'action' : 'move'; }
    return;
  }
  if (clicked && clicked.team === 'foe' && inRange(u, tx, ty)) { heroAttack(clicked); return; }
  if (mode === 'move' && moveTiles.has(key(tx, ty)) && !(tx === u.x && ty === u.y)) {
    mode = 'anim';
    animateMove(u, moveTiles.get(key(tx, ty)).path, () => {
      u.x = tx; u.y = ty; u.px = tx; u.py = ty; movedThisTurn = true; mode = 'action';
      log(u.name + ' moves to ' + terrainAt(tx, ty).name + '.');
    });
  }
});
window.addEventListener('keydown', e => {
  initAudio();
  const k = e.key.toLowerCase();
  if (k === 'm') { muted = !muted; return; }
  if (k === 'p' || k === 'escape') { if (screen === 'play') paused = !paused; return; }
  if (k === 'r' && screen !== 'title') { startCampaign(); return; }
  if (screen === 'title' && (k === 'enter' || k === ' ')) { startCampaign(); return; }
  if (screen === 'mapclear' && (k === 'enter' || k === ' ')) { loadMap(mapIdx + 1, false); screen = 'play'; return; }
  if ((screen === 'victory' || screen === 'defeat') && (k === 'enter' || k === ' ')) { screen = 'title'; return; }
  if (screen !== 'play' || paused) return;
  const u = active(); if (!u || u.team !== 'hero') return;
  if (k === 'arrowleft' || k === 'a') cursor.x = clamp(cursor.x - 1, 0, COLS - 1);
  else if (k === 'arrowright' || k === 'd') cursor.x = clamp(cursor.x + 1, 0, COLS - 1);
  else if (k === 'arrowup' || k === 'w') cursor.y = clamp(cursor.y - 1, 0, ROWS - 1);
  else if (k === 'arrowdown' || k === 's') cursor.y = clamp(cursor.y + 1, 0, ROWS - 1);
  else if (k === 'q') toggleAbility();
  else if (k === 'e') { if (mode === 'move' || mode === 'action') { log(u.name + ' waits.'); endTurn(); } }
  else if (k === 'enter' || k === ' ') {
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new MouseEvent('click', { clientX: r.left + (OX + cursor.x * TS + TS / 2) * r.width / W, clientY: r.top + (OY + cursor.y * TS + TS / 2) * r.height / H }));
  }
});
function toggleAbility() {
  const u = active(); if (!u || u.team !== 'hero' || mode === 'anim' || mode === 'enemy') return;
  if (u.cls === 'knight') { useAbility(u.x, u.y); return; }
  mode = mode === 'ability' ? (movedThisTurn ? 'action' : 'move') : 'ability';
  sfx('select');
}
function undoMove() {
  const u = active(); if (!u || !movedThisTurn || mode !== 'action') return;
  u.x = startPos.x; u.y = startPos.y; u.px = u.x; u.py = u.y;
  movedThisTurn = false; mode = 'move'; moveTiles = reachable(u); sfx('select');
}

// ---------------------------------------------------------------- update
let lastT = performance.now();
function frame(tms) {
  const dt = SHOT ? 0 : Math.min(0.05, (tms - lastT) / 1000); lastT = tms;
  if (!paused) update(dt);
  draw();
  requestAnimationFrame(frame);
}
function update(dt) {
  shake = Math.max(0, shake - dt * 14);
  if (flash) { flash.t -= dt; if (flash.t <= 0) flash = null; }
  for (const f of floaters) f.t += dt;
  floaters = floaters.filter(f => f.t < 1.25);
  for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
  particles = particles.filter(p => p.t < p.life);
  for (const u of units) { u.flashT = Math.max(0, u.flashT - dt); u.deadT = Math.max(0, u.deadT - dt); }
  for (const pr of [...projectiles]) {
    pr.t += dt * 3.2;
    if (pr.t >= 1) { projectiles = projectiles.filter(x => x !== pr); pr.done(); }
  }
  if (anim) {
    if (anim.kind === 'move') {
      anim.t += dt * 5.2;
      const i = Math.floor(anim.t), frac = anim.t - i;
      const from = i === 0 ? { x: anim.u.px, y: anim.u.py } : anim.path[i - 1];
      const to = anim.path[Math.min(i, anim.path.length - 1)];
      if (i >= anim.path.length) {
        const last = anim.path[anim.path.length - 1];
        anim.u.x = last.x; anim.u.y = last.y; anim.u.px = last.x; anim.u.py = last.y;
        const d = anim.done; anim = null; d();
      } else { anim.u.px = from.x + (to.x - from.x) * frac; anim.u.py = from.y + (to.y - from.y) * frac; }
    } else if (anim.kind === 'lunge') {
      anim.t += dt * 4.4;
      const k = Math.sin(Math.min(1, anim.t) * Math.PI) * 0.34;
      anim.u.px = anim.u.x + (anim.tx - anim.u.x) * k;
      anim.u.py = anim.u.y + (anim.ty - anim.u.y) * k;
      if (anim.t >= 1) { anim.u.px = anim.u.x; anim.u.py = anim.u.y; const d = anim.done; anim = null; d(); }
    }
  }
  if (screen === 'play' && mode === 'enemy' && !anim) {
    enemyTimer -= dt;
    if (enemyTimer <= 0) { const u = active(); if (u && u.team === 'foe') enemyTurn(u); }
  }
}

// ---------------------------------------------------------------- drawing
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(s, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.font = weight + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function bar(x, y, w, h, frac, fg, bg = 'rgba(0,0,0,.55)') {
  ctx.fillStyle = bg; rr(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; if (frac > 0) { rr(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2); ctx.fill(); }
}
function draw() {
  buttons = [];
  ctx.save();
  if (shake > 0) ctx.translate((rng() - 0.5) * shake, (rng() - 0.5) * shake);
  if (screen === 'title') drawTitle();
  else {
    drawBackdrop(); drawBoard(); drawSidebar(); drawTopHud(); drawBottomHint();
    if (screen === 'mapclear') drawMapClear();
    if (screen === 'victory') drawEnd(true);
    if (screen === 'defeat') drawEnd(false);
    if (paused) drawPaused();
  }
  ctx.restore();
}
function drawBackdrop() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#241631'); g.addColorStop(0.55, '#33203a'); g.addColorStop(1, '#1a1024');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {                       // drifting embers
    const ex = hash2(i, 3) * W, ey = (hash2(i, 7) * H + now() * 0.012 * (1 + hash2(i, 1))) % H;
    ctx.fillStyle = 'rgba(255,' + (130 + Math.floor(hash2(i, 5) * 80)) + ',60,' + (0.25 + hash2(i, 9) * 0.5) + ')';
    ctx.beginPath(); ctx.arc(ex, H - ey, 1.4 + hash2(i, 2) * 2, 0, 7); ctx.fill();
  }
}
function tileXY(x, y) { return [OX + x * TS, OY + y * TS]; }
function drawBoard() {
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(OX - 10, OY - 10, COLS * TS + 20, ROWS * TS + 20, 14); ctx.fill();
  ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 2; rr(OX - 10, OY - 10, COLS * TS + 20, ROWS * TS + 20, 14); ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);
  drawHighlights();
  const sorted = [...units].filter(u => u.alive || u.deadT > 0).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);
  for (const pr of projectiles) {
    const x = OX + (pr.x0 + (pr.x1 - pr.x0) * pr.t) * TS + TS / 2;
    const y = OY + (pr.y0 + (pr.y1 - pr.y0) * pr.t) * TS + TS / 2 - Math.sin(pr.t * Math.PI) * 26;
    ctx.strokeStyle = pr.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 12, y + 5); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
  }
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const f of floaters) {
    if (f.t < 0) continue;
    const [x, y] = tileXY(f.x, f.y);
    ctx.globalAlpha = clamp(1.25 - f.t, 0, 1);
    text(f.text, x + TS / 2, y + 6 - f.t * 34, 19, f.color, 'center');
    ctx.globalAlpha = 1;
  }
}
function drawTile(x, y) {
  const [px, py] = tileXY(x, y), ch = MAPS[mapIdx].rows[y][x], h = hash2(x, y);
  const plain = (x + y) % 2 ? '#5d7a44' : '#66854b';
  ctx.fillStyle = plain; ctx.fillRect(px, py, TS, TS);
  if (ch === 'F') { ctx.fillStyle = '#47663a'; ctx.fillRect(px, py, TS, TS); }
  if (ch === 'H') { ctx.fillStyle = '#8a7a52'; ctx.fillRect(px, py, TS, TS); }
  if (ch === 'E') { ctx.fillStyle = '#4a3436'; ctx.fillRect(px, py, TS, TS); }
  if (ch === 'W') {
    const g = ctx.createLinearGradient(px, py, px, py + TS);
    g.addColorStop(0, '#2e6f9e'); g.addColorStop(1, '#1d4e73');
    ctx.fillStyle = g; ctx.fillRect(px, py, TS, TS);
    ctx.strokeStyle = 'rgba(190,230,255,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 20 + Math.sin(now() / 500 + x + i) * 2;
      ctx.beginPath(); ctx.moveTo(px + 8 + h * 14, wy); ctx.quadraticCurveTo(px + TS / 2, wy - 5, px + TS - 8 - h * 10, wy); ctx.stroke();
    }
  }
  if (ch === 'B') {
    ctx.fillStyle = '#2e6f9e'; ctx.fillRect(px, py, TS, TS);
    ctx.fillStyle = '#9a7448'; ctx.fillRect(px, py + 8, TS, TS - 16);
    ctx.fillStyle = '#7d5c36';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 4 + i * 16, py + 8, 3, TS - 16);
    ctx.fillRect(px, py + 8, TS, 4); ctx.fillRect(px, py + TS - 12, TS, 4);
  }
  if (ch === '#') {
    ctx.fillStyle = '#5b5566'; ctx.fillRect(px, py, TS, TS);
    ctx.fillStyle = '#6d6579'; ctx.fillRect(px + 3, py + 3, TS - 6, 16);
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px, py + 20 + i * 16); ctx.lineTo(px + TS, py + 20 + i * 16); ctx.stroke(); }
    ctx.fillStyle = '#7d748c';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + 4 + i * 22, py - 2, 14, 10);
  }
  if (ch === 'H') {
    ctx.fillStyle = '#9c8a5e';
    ctx.beginPath(); ctx.moveTo(px + 6, py + TS - 8); ctx.quadraticCurveTo(px + TS / 2, py + 6, px + TS - 6, py + TS - 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b3a06e';
    ctx.beginPath(); ctx.moveTo(px + 20, py + TS - 12); ctx.quadraticCurveTo(px + TS / 2, py + 14, px + TS - 20, py + TS - 12); ctx.closePath(); ctx.fill();
    text('▲', px + TS - 12, py + 12, 12, '#e8d9a8', 'center');
  }
  if (ch === 'F') {
    for (const [ox, oy, s] of [[18, 40, 1], [42, 34, 1.25], [30, 52, 0.85]]) {
      ctx.fillStyle = '#5a4030'; ctx.fillRect(px + ox - 2.5, py + oy, 5, 12);
      ctx.fillStyle = '#2e5c33';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 30 * s); ctx.lineTo(px + ox - 14 * s, py + oy + 2); ctx.lineTo(px + ox + 14 * s, py + oy + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a7040';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 38 * s); ctx.lineTo(px + ox - 10 * s, py + oy - 8); ctx.lineTo(px + ox + 10 * s, py + oy - 8); ctx.closePath(); ctx.fill();
    }
  }
  if (ch === 'E') {
    ctx.strokeStyle = '#ff7a2e'; ctx.lineWidth = 3; ctx.shadowColor = '#ff6a1e'; ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + TS - 10); ctx.lineTo(px + 24, py + 38); ctx.lineTo(px + 36, py + 46); ctx.lineTo(px + 52, py + 16);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + 24, py + 38); ctx.lineTo(px + 12, py + 20); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,150,60,.8)';
    ctx.beginPath(); ctx.arc(px + 36, py + 46, 3.4, 0, 7); ctx.fill();
  }
  if (ch === '.' || ch === 'F') {                        // grass tufts & flowers
    ctx.strokeStyle = 'rgba(30,60,25,.5)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const gx = px + 10 + hash2(x * 3 + i, y) * (TS - 20), gy = py + TS - 8 - hash2(x, y * 3 + i) * 14;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 9); ctx.stroke();
    }
    if (h > 0.72) { ctx.fillStyle = h > 0.88 ? '#ffd9ec' : '#fff3b0'; ctx.beginPath(); ctx.arc(px + 12 + h * 40, py + 14 + h * 30, 2.6, 0, 7); ctx.fill(); }
  }
  ctx.strokeStyle = 'rgba(20,30,18,.28)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, TS - 1, TS - 1);
}
function drawHighlights() {
  const u = active();
  if (screen !== 'play' || !u || u.team !== 'hero') return;
  const pulse = 0.5 + Math.sin(now() / 240) * 0.18;
  if (mode === 'move') {
    for (const t of moveTiles.values()) {
      if (t.x === u.x && t.y === u.y) continue;
      const [px, py] = tileXY(t.x, t.y);
      ctx.fillStyle = 'rgba(70,150,255,' + (0.30 + pulse * 0.14) + ')';
      rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(160,205,255,.85)'; ctx.lineWidth = 1.6; rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.stroke();
    }
    // path preview to hovered tile
    const hv = hover && moveTiles.get(key(hover.tx, hover.ty));
    if (hv && hv.path.length) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(OX + u.x * TS + TS / 2, OY + u.y * TS + TS / 2);
      for (const p of hv.path) ctx.lineTo(OX + p.x * TS + TS / 2, OY + p.y * TS + TS / 2);
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  if (mode === 'move' || mode === 'action') {
    for (const t of attackTiles(u)) {
      const occ = unitAt(t.x, t.y);
      const [px, py] = tileXY(t.x, t.y);
      if (occ && occ.team === 'foe') {
        ctx.fillStyle = 'rgba(255,60,45,' + (0.42 + pulse * 0.2) + ')';
        rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.fill();
        ctx.strokeStyle = '#ff8a7a'; ctx.lineWidth = 2.4; rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.stroke();
        text('⚔', px + TS - 13, py + 13, 15, '#ffe1dc', 'center');
      } else if (mode === 'action') {
        ctx.strokeStyle = 'rgba(255,110,90,.5)'; ctx.lineWidth = 1.6;
        rr(px + 5, py + 5, TS - 10, TS - 10, 8); ctx.stroke();
      }
    }
  }
  if (mode === 'ability') {
    for (const t of abilityTiles(u)) {
      const [px, py] = tileXY(t.x, t.y);
      ctx.fillStyle = 'rgba(190,110,255,.34)';
      rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(220,180,255,.9)'; ctx.lineWidth = 1.6; rr(px + 3, py + 3, TS - 6, TS - 6, 8); ctx.stroke();
    }
    if (hover) for (const t of abilityArea(u, hover.tx, hover.ty)) {
      const [px, py] = tileXY(t.x, t.y);
      ctx.fillStyle = 'rgba(255,90,60,.5)'; rr(px + 2, py + 2, TS - 4, TS - 4, 9); ctx.fill();
      ctx.strokeStyle = '#ffc4a8'; ctx.lineWidth = 2.2; rr(px + 2, py + 2, TS - 4, TS - 4, 9); ctx.stroke();
    }
  }
  if (flash) for (const t of flash.tiles) {
    const [px, py] = tileXY(t.x, t.y);
    ctx.fillStyle = 'rgba(' + flash.color + ',' + clamp(flash.t, 0, 0.75) + ')';
    rr(px + 2, py + 2, TS - 4, TS - 4, 9); ctx.fill();
  }
  // keyboard cursor
  const [cx, cy] = tileXY(cursor.x, cursor.y);
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
  rr(cx + 1.5, cy + 1.5, TS - 3, TS - 3, 9); ctx.stroke(); ctx.setLineDash([]);
}
function drawUnit(u) {
  const c = CLASSES[u.cls];
  const cx = OX + u.px * TS + TS / 2, cy = OY + u.py * TS + TS / 2;
  const bob = u.alive ? Math.sin(now() / 380 + u.x * 1.7 + u.y) * 1.6 : 0;
  ctx.save();
  if (!u.alive) ctx.globalAlpha = clamp(u.deadT / 0.6, 0, 1);
  // team base ring
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 21, 7.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.team === 'hero' ? '#7db8ff' : '#ff7a5e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 21, 7.5, 0, 0, 7); ctx.stroke();
  if (active() === u && screen === 'play') {
    const p = 1 + Math.sin(now() / 200) * 0.09;
    ctx.strokeStyle = '#ffe45e'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(cx, cy + 24, 26 * p, 9.5 * p, 0, 0, 7); ctx.stroke();
    text('▼', cx, cy - 46 + Math.sin(now() / 200) * 3, 17, '#ffe45e', 'center');
  }
  const body = u.flashT > 0 ? '#ffffff' : c.color, dark = u.flashT > 0 ? '#ffd9d9' : c.dark;
  const s = u.cls === 'brute' || u.cls === 'warlord' ? 1.22 : 1;
  ctx.translate(cx, cy + bob); ctx.scale(s, s);
  if (u.cls === 'wolf') {
    ctx.fillStyle = body; rr(-20, -4, 38, 17, 8); ctx.fill();                    // body
    ctx.beginPath(); ctx.arc(19, -8, 10, 0, 7); ctx.fill();                      // head
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(12, -16); ctx.lineTo(16, -25); ctx.lineTo(20, -15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(20, -16); ctx.lineTo(25, -24); ctx.lineTo(27, -14); ctx.closePath(); ctx.fill();
    ctx.fillRect(-16, 10, 5, 13); ctx.fillRect(9, 10, 5, 13);                    // legs
    ctx.strokeStyle = dark; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-20, -2); ctx.quadraticCurveTo(-30, -12, -26, -20); ctx.stroke(); // tail
    ctx.fillStyle = '#ffb03a'; ctx.beginPath(); ctx.arc(22, -10, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(25, -3, 3, 5);
  } else {
    // cloak / robe
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-13, 24); ctx.quadraticCurveTo(-16, -6, -8, -14);
    ctx.lineTo(8, -14); ctx.quadraticCurveTo(16, -6, 13, 24); ctx.closePath(); ctx.fill();
    // torso armour / tunic
    ctx.fillStyle = body; rr(-11, -14, 22, 26, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; rr(-11, -14, 22, 8, 7); ctx.fill();
    ctx.fillStyle = '#3a2c20'; ctx.fillRect(-11, 6, 22, 4.5);                    // belt
    ctx.fillStyle = '#e8c766'; ctx.fillRect(-3, 6, 6, 4.5);
    // head
    const skin = u.team === 'foe' ? '#c98a6a' : '#f2c79b';
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -23, 9.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#2a1c14';
    ctx.beginPath(); ctx.arc(-3.4, -23, 1.5, 0, 7); ctx.arc(3.4, -23, 1.5, 0, 7); ctx.fill();
    if (u.cls === 'knight') {
      ctx.fillStyle = '#c7d2e0'; ctx.beginPath(); ctx.arc(0, -26, 10.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-10.5, -27, 21, 4);
      ctx.fillStyle = '#d94f4f'; ctx.beginPath(); ctx.moveTo(0, -37); ctx.quadraticCurveTo(9, -34, 7, -27); ctx.lineTo(0, -29); ctx.closePath(); ctx.fill(); // plume
      ctx.strokeStyle = '#e8eef6'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(14, 2); ctx.lineTo(25, -16); ctx.stroke();     // sword
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(11, 5); ctx.lineTo(14, 2); ctx.stroke();
      ctx.fillStyle = '#3f6fb5'; rr(-26, -12, 14, 24, 5); ctx.fill();            // shield
      ctx.strokeStyle = '#e8c766'; ctx.lineWidth = 2; rr(-26, -12, 14, 24, 5); ctx.stroke();
      text('✦', -19, 0, 13, '#ffe9a8', 'center');
    } else if (u.cls === 'archer') {
      ctx.fillStyle = '#2e5c33'; ctx.beginPath(); ctx.arc(0, -26, 10.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, -26); ctx.lineTo(0, -40); ctx.lineTo(10, -26); ctx.closePath(); ctx.fill(); // hood peak
      ctx.strokeStyle = '#8a5c33'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(17, -4, 15, -1.25, 1.25); ctx.stroke();           // bow
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(21.5, -18); ctx.lineTo(21.5, 10); ctx.stroke();
      ctx.strokeStyle = '#e8d9a8'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(6, -4); ctx.lineTo(26, -4); ctx.stroke();      // arrow
    } else if (u.cls === 'mage') {
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(-13, -29); ctx.lineTo(2, -50); ctx.lineTo(13, -29); ctx.closePath(); ctx.fill(); // hat
      ctx.fillRect(-14, -31, 28, 4.5);
      text('✦', 0, -38, 12, '#ffe9a8', 'center');
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(15, 20); ctx.lineTo(19, -26); ctx.stroke();    // staff
      const glow = 0.7 + Math.sin(now() / 260) * 0.3;
      ctx.fillStyle = 'rgba(255,150,60,' + glow + ')'; ctx.shadowColor = '#ff8a3c'; ctx.shadowBlur = 13;
      ctx.beginPath(); ctx.arc(19, -30, 6, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    } else if (u.cls === 'cleric') {
      ctx.fillStyle = '#f4e3c0'; ctx.beginPath(); ctx.arc(0, -27, 10.5, Math.PI, 0); ctx.fill(); // coif
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.6; ctx.shadowColor = '#ffdf8a'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.ellipse(0, -40, 9, 3.2, 0, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;   // halo
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(15, 16); ctx.lineTo(18, -12); ctx.stroke();    // mace
      ctx.fillStyle = '#e8c766'; ctx.beginPath(); ctx.arc(18, -16, 6, 0, 7); ctx.fill();
      text('✚', 0, -4, 15, '#fff7dd', 'center');
    } else if (u.cls === 'imp') {
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(-8, -30); ctx.lineTo(-15, -42); ctx.lineTo(-3, -33); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8, -30); ctx.lineTo(15, -42); ctx.lineTo(3, -33); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe45e'; ctx.beginPath(); ctx.arc(-3.4, -23, 2, 0, 7); ctx.arc(3.4, -23, 2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8eef6'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(13, 4); ctx.lineTo(22, -8); ctx.stroke();      // dagger
      ctx.strokeStyle = dark; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-10, 18); ctx.quadraticCurveTo(-24, 14, -22, 2); ctx.stroke(); // tail
    } else if (u.cls === 'acolyte') {
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(-11, -20); ctx.quadraticCurveTo(-12, -38, 0, -40);
      ctx.quadraticCurveTo(12, -38, 11, -20); ctx.lineTo(8, -16); ctx.lineTo(-8, -16); ctx.closePath(); ctx.fill(); // hood
      ctx.fillStyle = '#ff5a7a'; ctx.beginPath(); ctx.arc(-3.4, -23, 2, 0, 7); ctx.arc(3.4, -23, 2, 0, 7); ctx.fill();
      ctx.strokeStyle = '#4a2c3a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(15, 18); ctx.lineTo(18, -22); ctx.stroke();
      ctx.fillStyle = '#ff5a7a'; ctx.shadowColor = '#ff5a7a'; ctx.shadowBlur = 11;
      ctx.beginPath(); ctx.moveTo(18, -32); ctx.lineTo(23, -24); ctx.lineTo(18, -16); ctx.lineTo(13, -24); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    } else { // brute / warlord
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.moveTo(-9, -30); ctx.lineTo(-17, -44); ctx.lineTo(-3, -34); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -30); ctx.lineTo(17, -44); ctx.lineTo(3, -34); ctx.closePath(); ctx.fill();
      if (u.cls === 'warlord') {
        ctx.fillStyle = '#e8c766';
        ctx.beginPath(); ctx.moveTo(-9, -34); ctx.lineTo(-9, -44); ctx.lineTo(-4, -37); ctx.lineTo(0, -46);
        ctx.lineTo(4, -37); ctx.lineTo(9, -44); ctx.lineTo(9, -34); ctx.closePath(); ctx.fill();  // crown
        ctx.fillStyle = '#701616'; ctx.beginPath(); ctx.moveTo(-14, -12); ctx.lineTo(-24, 26); ctx.lineTo(-8, 26); ctx.closePath(); ctx.fill(); // cape
      }
      ctx.fillStyle = '#ffb03a'; ctx.beginPath(); ctx.arc(-3.4, -23, 2.1, 0, 7); ctx.arc(3.4, -23, 2.1, 0, 7); ctx.fill();
      ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(15, 14); ctx.lineTo(24, -14); ctx.stroke();    // club / axe haft
      ctx.fillStyle = '#c7d2e0';
      ctx.beginPath(); ctx.moveTo(24, -22); ctx.quadraticCurveTo(36, -14, 26, -4); ctx.quadraticCurveTo(20, -13, 24, -22); ctx.fill(); // axe head
    }
  }
  ctx.restore();
  if (!u.alive) return;
  // HP + MP bars and name
  const bw = 52, bx = cx - bw / 2, by = cy - 58;
  bar(bx, by, bw, 8, u.hp / u.maxhp, u.hp / u.maxhp > 0.35 ? (u.team === 'hero' ? '#57d977' : '#ff6a55') : '#ffcf3f');
  if (u.maxmp > 0) bar(bx, by + 9, bw, 4.5, u.mp / u.maxmp, '#5aa8ff');
  text(u.hp + '', cx, by + 4, 10.5, '#ffffff', 'center');
  if (u.shield > 0) text('🛡' + u.shield, cx + bw / 2 + 13, by + 4, 12, '#9fd0ff', 'center');
  text(u.team === 'hero' ? u.name : c.label, cx, cy + 40, 11.5, u.team === 'hero' ? '#dceeff' : '#ffd9cc', 'center');
}
function panel(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(26,17,38,.88)'; rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 1.8; rr(x, y, w, h, 12); ctx.stroke();
  if (title) text(title, x + 14, y + 17, 15, '#e8c766');
}
function button(x, y, w, h, label, fn, enabled = true, accent = '#7a4a8f') {
  ctx.fillStyle = enabled ? accent : 'rgba(90,80,100,.5)'; rr(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = enabled ? '#e8c766' : '#6a6076'; ctx.lineWidth = 1.6; rr(x, y, w, h, 9); ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 15.5, enabled ? '#ffffff' : '#b8b0c4', 'center');
  if (enabled) buttons.push({ x, y, w, h, fn });
}
function drawTopHud() {
  ctx.fillStyle = 'rgba(20,12,30,.92)'; ctx.fillRect(0, 0, W, 78);
  ctx.fillStyle = '#8a6a3b'; ctx.fillRect(0, 78, W, 2.5);
  text('EMBERFALL TACTICS', 26, 27, 25, '#ffb03a');
  text(MAPS[mapIdx].name + '   ·   Round ' + round + '   ·   Foes left: ' + foes().length +
       '   ·   Heroes standing: ' + heroes().filter(h => h.alive).length + '/4', 26, 57, 16.5, '#e8ddc8', 'left', 'normal');
  text('🎯 ' + MAPS[mapIdx].objective, 830, 27, 16.5, '#ffe9a8', 'left');
  const u = active();
  const phase = screen !== 'play' ? '' : !u ? '' :
    u.team === 'foe' ? '⚔ Enemy phase — ' + u.name + ' acts…' :
    mode === 'move' ? '▶ ' + u.name + ': click a blue tile to move, red foe to attack' :
    mode === 'action' ? '▶ ' + u.name + ': attack a red foe, use ability, or Wait' :
    mode === 'ability' ? '✦ ' + u.name + ': choose a target for ' + CLASSES[u.cls].ability :
    '…';
  text(phase, 830, 57, 15.5, '#bfe0ff', 'left', 'normal');
}
function drawBottomHint() {
  ctx.fillStyle = 'rgba(20,12,30,.92)'; ctx.fillRect(0, 648, W, 72);
  ctx.fillStyle = '#8a6a3b'; ctx.fillRect(0, 648, W, 2.5);
  text('Mouse: move / attack / target   ·   Arrows+Enter: cursor   ·   Q ability   ·   E wait   ·   P pause   ·   M ' +
       (muted ? 'unmute' : 'mute') + '   ·   R restart', 26, 672, 15.5, '#cfc4ae', 'left', 'normal');
  const t = hover && hover.tx >= 0 && hover.tx < COLS && hover.ty >= 0 && hover.ty < ROWS ? terrainAt(hover.tx, hover.ty) : null;
  const terr = t ? 'Terrain: ' + t.name +
    (t.cover ? '  ·  cover -' + t.cover + '% to be hit, +' + t.def + ' DEF' : '') +
    (t.hill ? '  ·  +1 range & +8% hit for ranged' : '') +
    (t.hazard ? '  ·  scorches for 3 at end of turn' : '') +
    (t.blocked ? '  ·  impassable' : '') +
    (t.cost === 2 ? '  ·  costs 2 movement' : '') : 'Forest = cover · Hill = +range · Ember cracks burn · Rivers & walls block';
  text(terr, 26, 698, 15, '#9fd0a8', 'left', 'normal');
}
function drawSidebar() {
  const SX = 848, SW = 406;
  panel(SX, 96, SW, 252, '⏳ TURN ORDER  (initiative)');
  const order = queue.map(id => units.find(u => u.id === id)).filter(Boolean);
  order.slice(0, 10).forEach((u, i) => {
    const y = 134 + i * 21.5, isActive = queue[qi] === u.id;
    if (isActive) { ctx.fillStyle = 'rgba(255,228,94,.18)'; rr(SX + 8, y - 10, SW - 16, 21, 6); ctx.fill();
      ctx.strokeStyle = '#ffe45e'; ctx.lineWidth = 1.6; rr(SX + 8, y - 10, SW - 16, 21, 6); ctx.stroke(); }
    ctx.globalAlpha = u.alive ? 1 : 0.38;
    ctx.fillStyle = CLASSES[u.cls].color; ctx.beginPath(); ctx.arc(SX + 26, y, 8, 0, 7); ctx.fill();
    text(u.team === 'hero' ? '★' : '☠', SX + 26, y + 0.5, 10, '#ffffff', 'center');
    text((u.team === 'hero' ? u.name + ' · ' : '') + CLASSES[u.cls].label, SX + 42, y, 14.5,
         u.team === 'hero' ? '#dceeff' : '#ffd9cc', 'left', isActive ? 'bold' : 'normal');
    bar(SX + 218, y - 5, 92, 9, u.hp / u.maxhp, u.team === 'hero' ? '#57d977' : '#ff6a55');
    text(u.hp + '/' + u.maxhp, SX + 264, y, 11, '#ffffff', 'center');
    text('SPD ' + CLASSES[u.cls].spd, SX + SW - 16, y, 12.5, '#cfc4ae', 'right', 'normal');
    if (!u.alive) { ctx.strokeStyle = '#ff6a55'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(SX + 40, y); ctx.lineTo(SX + 200, y); ctx.stroke(); }
    ctx.globalAlpha = 1;
  });
  // unit card: hovered unit, else active
  const shown = (hover && unitAt(hover.tx, hover.ty)) || active();
  panel(SX, 356, SW, 128, shown ? (shown.team === 'hero' ? '★ ' + shown.name + ' — ' + CLASSES[shown.cls].label : '☠ ' + CLASSES[shown.cls].label) : 'UNIT');
  if (shown) {
    const c = CLASSES[shown.cls], r = rangeOf(shown);
    text('HP ' + shown.hp + '/' + shown.maxhp + (shown.maxmp ? '    MP ' + shown.mp + '/' + shown.maxmp : '') +
         (shown.shield ? '    🛡 ' + shown.shield : ''), SX + 14, 398, 15.5, '#ffffff');
    bar(SX + 14, 410, 180, 9, shown.hp / shown.maxhp, shown.team === 'hero' ? '#57d977' : '#ff6a55');
    if (shown.maxmp) bar(SX + 206, 410, 120, 9, shown.mp / shown.maxmp, '#5aa8ff');
    text('ATK ' + c.atk + '   DEF ' + c.def + '   MOV ' + c.mov + '   RNG ' + r.min + '-' + r.max + '   SPD ' + c.spd,
         SX + 14, 434, 15.5, '#e8ddc8');
    text(c.ability ? '✦ ' + c.ability + ' (' + c.abCost + ' MP): ' + c.abText : 'Terrain: ' + terrainAt(shown.x, shown.y).name,
         SX + 14, 458, 13.5, '#d9b8ff', 'left', 'normal');
    const u = active();
    if (u && u.team === 'hero' && shown.team === 'foe' && inRange(u, shown.x, shown.y) && (mode === 'move' || mode === 'action')) {
      const p = preview(u, shown), back = inRange(shown, u.x, u.y) ? preview(shown, u, -2) : null;
      text('⚔ Preview: ' + p.dmg + ' dmg · ' + p.hit + '% hit' + (back ? '  ·  counter ' + back.dmg + ' dmg · ' + back.hit + '%' : '  ·  no counter'),
           SX + 14, 478, 14, '#ffb0a0');
    }
  }
  // action buttons
  const u = active(), heroTurn = screen === 'play' && u && u.team === 'hero' && mode !== 'anim' && mode !== 'enemy';
  if (heroTurn && CLASSES[u.cls].ability) {
    button(SX, 492, 196, 38, '✦ ' + CLASSES[u.cls].ability + ' (' + CLASSES[u.cls].abCost + ' MP) [Q]',
           toggleAbility, u.mp >= CLASSES[u.cls].abCost, mode === 'ability' ? '#a03a7a' : '#7a4a8f');
  } else button(SX, 492, 196, 38, '✦ Ability [Q]', () => {}, false);
  button(SX + 210, 492, 92, 38, 'Wait [E]', () => { if (heroTurn) { log(u.name + ' waits.'); endTurn(); } }, heroTurn, '#4a6a8f');
  button(SX + 312, 492, 94, 38, 'Undo move', undoMove, heroTurn && movedThisTurn && mode === 'action', '#5c6a4a');
  // battle log
  panel(SX, 538, SW, 98, '📜 BATTLE LOG');
  logLines.slice(-4).forEach((s, i) =>
    text(s.length > 56 ? s.slice(0, 56) + '…' : s, SX + 14, 576 + i * 16.5, 13.5, i === Math.min(3, logLines.length - 1) ? '#ffffff' : '#b8ac96', 'left', 'normal'));
}
function grade() {
  const standing = heroes().filter(h => h.alive).length;
  const hpFrac = heroes().reduce((s, h) => s + Math.max(0, h.hp), 0) /
                 heroes().reduce((s, h) => s + h.maxhp, 0);
  const score = standing * 22 + hpFrac * 40 - Math.max(0, stats.turns - 60) * 0.5;
  return score >= 100 ? 'S' : score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
}
function drawTitle() {
  // dusk sky over the ember fields
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a1740'); g.addColorStop(0.45, '#5c2a4a'); g.addColorStop(0.75, '#a8542e'); g.addColorStop(1, '#33203a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffd9a0'; ctx.shadowColor = '#ffb03a'; ctx.shadowBlur = 46;
  ctx.beginPath(); ctx.arc(640, 268, 62, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(42,23,64,.85)';
  ctx.beginPath(); ctx.moveTo(0, 330);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 300 - hash2(x, 4) * 74);
  ctx.lineTo(W, 360); ctx.lineTo(0, 360); ctx.closePath(); ctx.fill();
  // battlefield strip: a checkerboard with both armies facing off
  for (let y = 0; y < 3; y++) for (let x = 0; x < 16; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#4d633c' : '#576f45';
    ctx.fillRect(x * 80, 452 + y * 52, 80, 52);
    if (hash2(x, y + 9) > 0.8) { ctx.fillStyle = '#2e5c33';
      ctx.beginPath(); ctx.moveTo(x * 80 + 40, 452 + y * 52 - 4); ctx.lineTo(x * 80 + 24, 452 + y * 52 + 30);
      ctx.lineTo(x * 80 + 56, 452 + y * 52 + 30); ctx.closePath(); ctx.fill(); }
  }
  ctx.fillStyle = 'rgba(20,12,30,.35)'; ctx.fillRect(0, 452, W, 156);
  const savedUnits = units, savedScreen = screen;
  // armies face off on the strip: [class, name, team, centreX, centreY]
  const cast = [
    ['knight', 'Bram', 'hero', 118, 516], ['archer', 'Lyra', 'hero', 246, 502],
    ['mage', 'Solen', 'hero', 246, 570], ['cleric', 'Mira', 'hero', 118, 578],
    ['wolf', 'Thorn Wolf', 'foe', 1034, 502], ['imp', 'Ash Imp', 'foe', 1162, 520],
    ['acolyte', 'Hex Acolyte', 'foe', 1034, 574], ['warlord', 'Ember Warlord', 'foe', 1162, 580],
  ];
  units = cast.map(([cls, name, team, cx, cy]) => {
    const u = makeUnit(cls, name, 0, 0, team);
    u.px = (cx - OX - TS / 2) / TS; u.py = (cy - OY - TS / 2) / TS;
    return u;
  });
  for (const u of units) drawUnit(u);
  text('★ THE SQUAD', 182, 432, 16, '#bfe0ff', 'center');
  text('☠ THE ASHEN HOST', 1098, 432, 16, '#ffb0a0', 'center');
  units = savedUnits; screen = savedScreen;
  for (let i = 0; i < 60; i++) {
    const ex = hash2(i, 11) * W, ey = (hash2(i, 13) * H + now() * 0.016 * (1 + hash2(i, 1))) % H;
    ctx.fillStyle = 'rgba(255,' + (140 + Math.floor(hash2(i, 5) * 80)) + ',60,' + (0.3 + hash2(i, 9) * 0.55) + ')';
    ctx.beginPath(); ctx.arc(ex, H - ey, 1.6 + hash2(i, 2) * 2.4, 0, 7); ctx.fill();
  }
  text('⚔  EMBERFALL TACTICS  ⚔', 640, 92, 66, '#ffe9a8', 'center');
  text('Four heroes. Three ember-scarred maps. One Ashen Host to break.', 640, 146, 21, '#ffd9cc', 'center', 'normal');
  text('Turn-based grid tactics — initiative order, terrain cover, counterattacks & class abilities', 640, 178, 17.5, '#e8ddc8', 'center', 'normal');
  // hero class cards
  HERO_DEFS.forEach(([cls, name], i) => {
    const c = CLASSES[cls], x = 156 + i * 248, y = 206;
    ctx.fillStyle = 'rgba(26,17,38,.82)'; rr(x, y, 232, 104, 12); ctx.fill();
    ctx.strokeStyle = c.color; ctx.lineWidth = 2.2; rr(x, y, 232, 104, 12); ctx.stroke();
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + 28, y + 30, 15, 0, 7); ctx.fill();
    text('★', x + 28, y + 31, 15, '#ffffff', 'center');
    text(name + ' · ' + c.label, x + 52, y + 30, 18.5, '#ffffff');
    text('HP ' + c.hp + '  ATK ' + c.atk + '  DEF ' + c.def + '  MOV ' + c.mov + '  RNG ' + c.rmin + '-' + c.rmax,
         x + 16, y + 58, 13, '#e8ddc8', 'left', 'normal');
    text('✦ ' + c.ability + ' (' + c.abCost + ' MP)', x + 16, y + 82, 15, '#d9b8ff');
  });
  panel(240, 608, 800, 96, '');
  text('HOW TO PLAY — click a blue tile to move, a red foe to attack (watch the damage preview & counter).', 640, 632, 16.5, '#ffffff', 'center', 'normal');
  text('Forest gives cover, hills extend range, ember cracks burn. Q = ability · E = wait · Arrows+Enter also work.', 640, 656, 16, '#cfc4ae', 'center', 'normal');
  const pulse = 0.75 + Math.sin(now() / 300) * 0.25;
  ctx.globalAlpha = pulse;
  text('▶  CLICK OR PRESS ENTER TO BEGIN THE CAMPAIGN  ◀', 640, 686, 19, '#ffe45e', 'center');
  ctx.globalAlpha = 1;
}
function drawMapClear() {
  ctx.fillStyle = 'rgba(10,6,18,.62)'; ctx.fillRect(0, 0, W, H);
  panel(390, 196, 500, 300, '');
  text('🏆 MAP CLEARED!', 640, 258, 42, '#ffe9a8', 'center');
  text(MAPS[mapIdx].name + ' is safe — the embers cool.', 640, 306, 18, '#e8ddc8', 'center', 'normal');
  text('Heroes recover 45% HP and all MP. Fallen heroes rise.', 640, 338, 16.5, '#bfe0ff', 'center', 'normal');
  text('Next: ' + MAPS[mapIdx + 1].name, 640, 378, 20, '#ffb03a', 'center');
  text('🎯 ' + MAPS[mapIdx + 1].objective, 640, 410, 16.5, '#ffd9cc', 'center', 'normal');
  button(500, 436, 280, 44, '▶ March on (Enter)', () => { loadMap(mapIdx + 1, false); screen = 'play'; }, true, '#a8542e');
}
function drawEnd(won) {
  ctx.fillStyle = won ? 'rgba(24,16,8,.66)' : 'rgba(10,6,18,.78)'; ctx.fillRect(0, 0, W, H);
  panel(360, 104, 560, 512, '');
  text(won ? '👑 VICTORY!' : '💀 THE SQUAD FALLS', 640, 168, 48, won ? '#ffe9a8' : '#ff9a8a', 'center');
  text(won ? 'The Ember Warlord is broken and the ford runs clear.' :
             'The Ashen Host keeps the ember fields… this time.',
       640, 212, 17.5, '#e8ddc8', 'center', 'normal');
  if (won) {
    ctx.fillStyle = '#e8c766'; ctx.shadowColor = '#ffb03a'; ctx.shadowBlur = 26;
    ctx.beginPath(); ctx.arc(640, 292, 48, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    text(grade(), 640, 296, 58, '#4a2c10', 'center');
    text('CAMPAIGN GRADE', 640, 360, 15, '#cfc4ae', 'center', 'normal');
  }
  const rows = [
    ['Maps cleared', (won ? 3 : mapIdx) + ' / 3'],
    ['Foes defeated', stats.kills + ''],
    ['Damage dealt / taken', stats.dealt + ' / ' + stats.taken],
    ['Healing done', stats.heals + ' HP'],
    ['Turns taken', stats.turns + ''],
    ['Heroes standing', heroes().filter(h => h.alive).length + ' / 4'],
  ];
  rows.forEach(([k, v], i) => {
    const y = (won ? 392 : 262) + i * 25;
    text(k, 470, y, 16.5, '#cfc4ae', 'left', 'normal');
    text(v, 810, y, 16.5, '#ffffff', 'right');
  });
  button(500, 552, 280, 42, '↻ Back to title (Enter)', () => { screen = 'title'; }, true, '#a8542e');
}
function drawPaused() {
  ctx.fillStyle = 'rgba(10,6,18,.72)'; ctx.fillRect(0, 0, W, H);
  panel(440, 250, 400, 210, '');
  text('⏸ PAUSED', 640, 310, 40, '#ffe9a8', 'center');
  text('P / Esc to resume · M mute · R restart', 640, 362, 17, '#e8ddc8', 'center', 'normal');
  button(540, 392, 200, 42, 'Resume', () => { paused = false; }, true, '#4a6a8f');
}
setupShot();
requestAnimationFrame(frame);
