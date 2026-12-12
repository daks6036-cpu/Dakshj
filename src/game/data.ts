import type { PieceType } from './models';

export interface Theme {
  name: string;
  a: number;
  b: number;
  slab: number;
  bg: number;
  fogNear: number;
  fogFar: number;
  sky: number;
  ground: number;
  sun: number;
  deco: number[];
}

export const THEMES: Theme[] = [
  { name: 'CLASSIC CASTLE', a: 0xf6e7c1, b: 0x8a5a3c, slab: 0x201018, bg: 0x7fd0ff, fogNear: 80, fogFar: 200, sky: 0xcfeaff, ground: 0x8a6a4a, sun: 0xfff2cc, deco: [0xffd23f, 0xff5d73, 0x6ee7b7] },
  { name: 'CANDY KINGDOM', a: 0xffd1e8, b: 0x8be9d0, slab: 0x3b1744, bg: 0xffa8d8, fogNear: 80, fogFar: 200, sky: 0xfff0fb, ground: 0xc77dff, sun: 0xffffff, deco: [0xfff176, 0x7ae7ff, 0xff7ab8] },
  { name: 'LAVA LAIR', a: 0xffb347, b: 0x5a1a1a, slab: 0x120606, bg: 0x38080c, fogNear: 65, fogFar: 180, sky: 0xff9a5a, ground: 0x3a0d0d, sun: 0xffb27a, deco: [0xff3b1f, 0xffa41f, 0x2b0a0a] },
  { name: 'FROZEN FORTRESS', a: 0xf2fbff, b: 0x6fb6e8, slab: 0x0c2540, bg: 0xb8e6ff, fogNear: 75, fogFar: 190, sky: 0xe8f8ff, ground: 0x5b8fbf, sun: 0xe4f4ff, deco: [0xffffff, 0x9be7ff, 0x5aa9ff] },
  { name: 'NEON NIGHT', a: 0x7d5cff, b: 0x1b1340, slab: 0x05020f, bg: 0x140a33, fogNear: 65, fogFar: 180, sky: 0x8a6cff, ground: 0x1a1040, sun: 0xb18cff, deco: [0x00f5d4, 0xff4ecd, 0xfff35a] },
  { name: 'TOXIC SWAMP', a: 0xc7f464, b: 0x2c6e49, slab: 0x0b1a10, bg: 0x8ad06b, fogNear: 70, fogFar: 185, sky: 0xe2ffb0, ground: 0x355c3a, sun: 0xfffbc4, deco: [0xff9f1c, 0x9b5de5, 0xf15bb5] },
  { name: 'CRYSTAL CAVES', a: 0xb8f1ff, b: 0x5a4a8a, slab: 0x0a0a2a, bg: 0x2a1a5a, fogNear: 60, fogFar: 175, sky: 0x9be7ff, ground: 0x2a2a5a, sun: 0xe0f8ff, deco: [0x00f5d4, 0xff4ecd, 0xffe14d] },
  { name: 'GOLDEN ARENA', a: 0xffe8a3, b: 0xb8860b, slab: 0x2a1a05, bg: 0xffd23f, fogNear: 75, fogFar: 195, sky: 0xfff8dc, ground: 0x8a6a2a, sun: 0xffffff, deco: [0xff2d55, 0x4da3ff, 0x6ee7b7] },
];

export interface EnemyDef {
  name: string;
  cost: number;
  armor: number; // minimum speed fraction needed to smash it
  dmg: number;
  pts: number;
  radius: number;
  color: number;
  accent: number;
  from: number; // first wave it can appear
  desc: string;
  behavior?: 'normal' | 'bomber' | 'cannon' | 'brute' | 'drone' | 'elite';
}

export const ENEMIES: Record<PieceType, EnemyDef> = {
  pawn: { name: 'Pawn', cost: 1, armor: 0, dmg: 6, pts: 100, radius: 0.85, color: 0xb15cff, accent: 0xffe14d, from: 1, desc: 'Marches straight at you; any touch smashes it. But if one survives ~15 seconds it PROMOTES into something nastier!' },
  knight: { name: 'Knight', cost: 3, armor: 0.22, dmg: 12, pts: 250, radius: 0.95, color: 0xff6b3d, accent: 0xffe14d, from: 2, desc: 'Hops in L-shapes and slams down with a shockwave. Smash it while it is grounded.' },
  bishop: { name: 'Bishop', cost: 3, armor: 0.32, dmg: 10, pts: 300, radius: 0.9, color: 0x1fd1b0, accent: 0xffffff, from: 3, desc: 'Slides diagonally and fires an X-shaped laser. Dodge the warning lines!' },
  rook: { name: 'Rival Rook', cost: 4, armor: 0.48, dmg: 18, pts: 450, radius: 1.05, color: 0x4a6cff, accent: 0xff9f1c, from: 4, desc: 'Locks onto a rank or file, then charges. Needs a loud, fast hit to beat.' },
  queen: { name: 'Queen', cost: 7, armor: 0.62, dmg: 24, pts: 900, radius: 1.05, color: 0xff3d9a, accent: 0xffe14d, from: 6, desc: 'Charges along any of 8 lines, sometimes twice. Only a roaring ram can break her.' },
  king: { name: 'King', cost: 0, armor: 0.5, dmg: 28, pts: 6000, radius: 2.0, color: 0xffb800, accent: 0xff2d55, from: 99, desc: 'BOSS. Stomps, summons pawns and fires cross lasers. Ram him again and again.' },
};

// Variant enemies — same geometry, different AI (no extra models = no lag)
export const VARIANTS: Record<string, { name: string; desc: string; pts: number; color: number; armor: number; dmg: number; radius: number; scale: number }> = {
  bomber: { name: 'BOMB PAWN', desc: 'Runs at you and EXPLODES! Smash it from far or it blows up.', pts: 350, color: 0xff2d2d, armor: 0.15, dmg: 22, radius: 0.9, scale: 1.0 },
  cannon: { name: 'CANNON ROOK', desc: 'Stationary turret. Fires exploding shells. Smash it fast!', pts: 600, color: 0x8a8a9a, armor: 0.55, dmg: 16, radius: 1.1, scale: 1.15 },
  brute: { name: 'BRUTE PAWN', desc: 'Giant slow pawn. Needs huge speed. Worth big points!', pts: 800, color: 0x7a3a1a, armor: 0.7, dmg: 30, radius: 1.4, scale: 1.7 },
  drone: { name: 'DRONE KNIGHT', desc: 'Flies and dives at you! Watch the shadow marker.', pts: 500, color: 0x00d4ff, armor: 0.35, dmg: 18, radius: 0.95, scale: 1.0 },
  elite: { name: 'GOLDEN ELITE', desc: 'Golden version — 3x points, faster, tougher!', pts: 1200, color: 0xffd700, armor: 0.5, dmg: 20, radius: 1.1, scale: 1.25 },
};

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  color: string;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'lungs', name: 'IRON LUNGS', desc: '+14% top speed', icon: '🫁', color: '#ff7a3d' },
  { id: 'armor', name: 'STEEL PLATING', desc: '+30 max HP & heal 30', icon: '🛡️', color: '#5aa9ff' },
  { id: 'flame', name: 'FLAME TRAIL', desc: 'Burn weak pieces as you race', icon: '🔥', color: '#ff3b1f' },
  { id: 'chain', name: 'CHAIN LIGHTNING', desc: 'Kills arc to nearby pieces', icon: '⚡', color: '#ffe14d' },
  { id: 'vamp', name: 'BLOOD OF PAWNS', desc: 'Heal 3 HP per knockout', icon: '🩸', color: '#ff2d55' },
  { id: 'titan', name: 'TITAN ROOK', desc: 'Bigger body, bigger smash', icon: '🗿', color: '#c084fc' },
  { id: 'rage', name: 'RAGE ENGINE', desc: '+45% rage gain', icon: '😡', color: '#ff5d73' },
  { id: 'sonic', name: 'SONIC BOOM', desc: 'Mega Scream is huge & stuns', icon: '📣', color: '#ffd23f' },
  { id: 'ear', name: 'GOLDEN EAR', desc: 'Mic is 25% more sensitive', icon: '🎤', color: '#6ee7b7' },
  { id: 'combo', name: 'COMBO KING', desc: 'Combos last longer & pay more', icon: '🎯', color: '#ff9f1c' },
  { id: 'wind', name: 'SECOND WIND', desc: 'Revive once at 50% HP', icon: '💫', color: '#9be7ff' },
  { id: 'quake', name: 'QUAKE STEP', desc: 'Fast rams send out shockwaves', icon: '🌋', color: '#ff8a5c' },
  { id: 'magnet', name: 'PICKUP MAGNET', desc: 'Pickups fly to you from far', icon: '🧲', color: '#ff6b9d' },
  { id: 'dash', name: 'ROOK DASH', desc: 'Saying ROOK gives a bigger dash burst', icon: '💨', color: '#7dd3fc' },
  { id: 'thorns', name: 'SPIKY ARMOR', desc: 'Bouncing off you hurts them back', icon: '🌵', color: '#6ee7b7' },
  { id: 'greed', name: 'GOLD RUSH', desc: '+40% score from every kill', icon: '💰', color: '#ffe14d' },
];

export type PickupType = 'heal' | 'shield' | 'freeze' | 'rocket' | 'bomb' | 'magnet' | 'star';
export const PICKUPS: Record<PickupType, { name: string; icon: string; color: string; hex: number; desc: string }> = {
  heal: { name: 'HEART', icon: '❤️', color: '#ff4d6d', hex: 0xff4d6d, desc: '+35 HP' },
  shield: { name: 'SHIELD', icon: '🛡️', color: '#4da3ff', hex: 0x4da3ff, desc: 'Absorbs 50 damage' },
  freeze: { name: 'FREEZE', icon: '❄️', color: '#8be9ff', hex: 0x8be9ff, desc: 'Freezes all enemies 5s' },
  rocket: { name: 'OVERDRIVE', icon: '🚀', color: '#ffb000', hex: 0xffb000, desc: '6s unstoppable super speed' },
  bomb: { name: 'BIG BOMB', icon: '💣', color: '#b4b4c8', hex: 0xb4b4c8, desc: 'Blasts everything nearby' },
  magnet: { name: 'MAGNET', icon: '🧲', color: '#ff6b9d', hex: 0xff6b9d, desc: 'Pulls all pickups to you' },
  star: { name: 'STAR', icon: '⭐', color: '#ffe14d', hex: 0xffe14d, desc: '+500 pts & 2x score 10s' },
};

// ---------------------------------------------------------------- waves
export interface SpawnEvent {
  t: number;
  type: PieceType;
  formation?: 'line' | 'pincer' | 'ring';
  boss?: boolean;
  variant?: 'bomber' | 'cannon' | 'brute' | 'drone' | 'elite';
}

export interface WavePlan {
  wave: number;
  name: string;
  sub: string;
  mod: string;
  spawns: SpawnEvent[];
  speedMul: number;
  fog: boolean;
  collapse: boolean;
  boss: boolean;
  miniboss?: boolean;
}

const MODS = [
  { id: 'classic', name: 'OPENING GAMBIT', sub: 'A balanced assault', min: 1 },
  { id: 'storm', name: 'PAWN STORM', sub: 'Endless marching pawns — they promote if you wait!', min: 2 },
  { id: 'tour', name: "KNIGHT'S TOUR", sub: 'Watch the landing circles', min: 3 },
  { id: 'crusade', name: 'BISHOP CRUSADE', sub: 'Lasers everywhere. Keep moving!', min: 4 },
  { id: 'collapse', name: 'COLLAPSING FLOOR', sub: 'The board is breaking apart. Lure them into the void!', min: 3 },
  { id: 'fog', name: 'FOG OF WAR', sub: 'You can barely see them coming...', min: 4 },
  { id: 'demons', name: 'SPEED DEMONS', sub: 'Everything is 35% faster', min: 5 },
  { id: 'royal', name: 'ROYAL CHARGE', sub: 'Rooks & queens on the attack', min: 6 },
  { id: 'chaos', name: 'TOTAL CHAOS', sub: 'Everything. At once.', min: 7 },
  { id: 'bomber', name: 'BOMB SQUAD', sub: 'Exploding pawns everywhere — keep your distance!', min: 5 },
  { id: 'cannon', name: 'CANNON FORT', sub: 'Turret rooks shell you from afar', min: 6 },
  { id: 'brute', name: 'BRUTE FORCE', sub: 'Giant pawns need MAX speed to break', min: 7 },
  { id: 'drone', name: 'DRONE SWARM', sub: 'Flying knights dive from the sky!', min: 8 },
  { id: 'elite', name: 'GOLDEN RUSH', sub: 'Golden elites worth 3x points!', min: 8 },
  { id: 'meteor', name: 'METEOR STORM', sub: 'Meteors rain from the sky — dodge the circles!', min: 9 },
];

const weights: Record<string, Partial<Record<PieceType, number>>> = {
  classic: { pawn: 5, knight: 2, bishop: 2, rook: 1.5, queen: 0.6 },
  storm: { pawn: 12, knight: 1.5, bishop: 1 },
  tour: { pawn: 2, knight: 9, bishop: 1 },
  crusade: { pawn: 2, bishop: 8, knight: 1.5 },
  collapse: { pawn: 5, knight: 2, bishop: 2, rook: 2 },
  fog: { pawn: 4, knight: 3, bishop: 2, rook: 2, queen: 1 },
  demons: { pawn: 5, knight: 3, bishop: 2, rook: 2, queen: 1 },
  royal: { pawn: 2, rook: 6, queen: 4, bishop: 1 },
  chaos: { pawn: 4, knight: 3, bishop: 3, rook: 3, queen: 2 },
  bomber: { pawn: 6, knight: 2, bishop: 1 },
  cannon: { pawn: 3, rook: 5, bishop: 2 },
  brute: { pawn: 7, knight: 2, rook: 1 },
  drone: { pawn: 2, knight: 7, bishop: 1 },
  elite: { pawn: 4, knight: 3, bishop: 2, rook: 2, queen: 1 },
  meteor: { pawn: 4, knight: 2, bishop: 2, rook: 1 },
};

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

export function planWave(n: number, lastMod: string): WavePlan {
  const boss = n % 5 === 0;
  const miniboss = n % 3 === 0 && !boss;
  if (boss) {
    const tier = n / 5;
    const spawns: SpawnEvent[] = [{ t: 0.5, type: 'king', boss: true }];
    for (let i = 0; i < 4 + tier * 2; i++) spawns.push({ t: 8 + i * 5, type: 'pawn' });
    // boss waves also get variant minions
    if (tier >= 2) spawns.push({ t: 14, type: 'knight', variant: 'drone' });
    if (tier >= 3) spawns.push({ t: 20, type: 'rook', variant: 'cannon' });
    return {
      wave: n,
      name: tier === 1 ? 'BOSS: KING CHECKMATE' : tier % 2 === 0 ? 'BOSS: EMPRESS OF CHAOS' : `BOSS: KING CHECKMATE ${'I'.repeat(Math.min(tier, 4))}`,
      sub: 'Ram him again and again! Watch for stomps & crossfire!',
      mod: 'boss',
      spawns,
      speedMul: 1,
      fog: false,
      collapse: tier >= 2,
      boss: true,
    };
  }
  const options = MODS.filter((m) => m.min <= n && m.id !== lastMod);
  const mod = n === 1 ? MODS[0] : pick(options);
  const budget = 7 + n * 4.5 + (n > 6 ? (n - 6) * 1.5 : 0);
  const w = weights[mod.id];
  const spawns: SpawnEvent[] = [];
  let left = budget;
  let t = 1.2;
  const interval = Math.max(0.55, 2.3 - n * 0.09) * (mod.id === 'storm' ? 0.55 : 1);
  const avail = (Object.keys(w) as PieceType[]).filter((k) => ENEMIES[k].from <= n);
  let guard = 400;
  while (left > 0.5 && guard-- > 0) {
    // weighted pick
    const cands = avail.filter((k) => ENEMIES[k].cost <= left + 0.01);
    if (!cands.length) break;
    const total = cands.reduce((s, k) => s + (w[k] ?? 0), 0);
    let r = Math.random() * total;
    let type = cands[0];
    for (const k of cands) {
      r -= w[k] ?? 0;
      if (r <= 0) {
        type = k;
        break;
      }
    }
    // variant assignment based on mod + random chance
    let variant: SpawnEvent['variant'] | undefined;
    if (mod.id === 'bomber' && type === 'pawn' && Math.random() < 0.7) variant = 'bomber';
    else if (mod.id === 'cannon' && type === 'rook' && Math.random() < 0.7) variant = 'cannon';
    else if (mod.id === 'brute' && type === 'pawn' && Math.random() < 0.5) variant = 'brute';
    else if (mod.id === 'drone' && type === 'knight' && Math.random() < 0.7) variant = 'drone';
    else if (mod.id === 'elite' && Math.random() < 0.45) variant = 'elite';
    else if (n >= 4 && Math.random() < 0.08) variant = 'elite';
    else if (n >= 5 && type === 'pawn' && Math.random() < 0.12) variant = 'bomber';
    else if (n >= 6 && type === 'knight' && Math.random() < 0.1) variant = 'drone';

    if (type === 'pawn' && !variant && left >= 5 && Math.random() < (mod.id === 'storm' ? 0.55 : 0.22) && n >= 2) {
      const f = pick(['line', 'pincer', 'ring'] as const);
      const cnt = f === 'pincer' ? 6 : f === 'ring' ? 8 : 5;
      if (left >= cnt) {
        spawns.push({ t, type: 'pawn', formation: f });
        left -= cnt;
        t += interval * 2.2;
        continue;
      }
    }
    spawns.push({ t, type, variant });
    left -= ENEMIES[type].cost;
    t += interval * (0.6 + Math.random() * 0.9);
  }
  // miniboss: add a queen elite mid-wave
  if (miniboss) {
    spawns.push({ t: 6, type: 'queen', variant: 'elite' });
  }
  return {
    wave: n,
    name: mod.name,
    sub: mod.sub,
    mod: mod.id,
    spawns,
    speedMul: mod.id === 'demons' ? 1.35 : 1,
    fog: mod.id === 'fog',
    collapse: mod.id === 'collapse' || (n >= 6 && Math.random() < 0.35),
    boss: false,
    miniboss,
  };
}

// ---------------------------------------------------------------- events (mid-wave fun)
export interface GameEvent {
  id: string;
  name: string;
  sub: string;
  icon: string;
  dur: number;
}

export const EVENTS: GameEvent[] = [
  { id: 'meteor', name: 'METEOR SHOWER!', sub: 'Dodge the red circles!', icon: '☄️', dur: 12 },
  { id: 'golden', name: 'GOLDEN RUSH!', sub: 'Next spawns are GOLDEN — 3x points!', icon: '⭐', dur: 15 },
  { id: 'frenzy', name: 'RAGE FRENZY!', sub: 'Rage fills 3x faster!', icon: '😡', dur: 12 },
  { id: 'quake', name: 'EARTHQUAKE!', sub: 'Floor shakes — enemies stunned!', icon: '🌋', dur: 6 },
  { id: 'pickup', name: 'PICKUP RAIN!', sub: 'Pickups everywhere!', icon: '🎁', dur: 10 },
  { id: 'slowmo', name: 'SLOW-MO!', sub: 'Time slows — you stay fast!', icon: '🐌', dur: 8 },
  { id: 'magnet', name: 'MAGNET STORM!', sub: 'All pickups fly to you!', icon: '🧲', dur: 8 },
];

export const pickEvent = (): GameEvent => EVENTS[Math.floor(Math.random() * EVENTS.length)];

// ---------------------------------------------------------------- map / obstacles
export const MAP = {
  N: 40, // 40x40 tiles (was 24 — much bigger!)
  T: 2.2,
  get HALF() { return (this.N * this.T) / 2; },
  get LIM() { return this.HALF - 1.2; },
};

export interface ObstacleDef {
  kind: 'pillar' | 'crate' | 'barrel' | 'pad' | 'crystal' | 'well';
  x: number;
  z: number;
  r: number;
  hp: number;
  name: string;
}

export function planObstacles(wave: number): ObstacleDef[] {
  const list: ObstacleDef[] = [];
  const LIM = MAP.LIM;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  // pillars — solid blocks you can hide behind
  const pillars = 6 + Math.min(8, Math.floor(wave / 2));
  for (let i = 0; i < pillars; i++) {
    list.push({ kind: 'pillar', x: rnd(-LIM + 4, LIM - 4), z: rnd(-LIM + 4, LIM - 4), r: 1.6, hp: 9999, name: 'PILLAR' });
  }
  // crates — destructible, drop pickups
  const crates = 5 + Math.min(6, wave);
  for (let i = 0; i < crates; i++) {
    list.push({ kind: 'crate', x: rnd(-LIM + 3, LIM - 3), z: rnd(-LIM + 3, LIM - 3), r: 1.2, hp: 1, name: 'CRATE' });
  }
  // barrels — explode!
  const barrels = 3 + Math.min(4, Math.floor(wave / 2));
  for (let i = 0; i < barrels; i++) {
    list.push({ kind: 'barrel', x: rnd(-LIM + 3, LIM - 3), z: rnd(-LIM + 3, LIM - 3), r: 1.0, hp: 1, name: 'BARREL' });
  }
  // bounce pads — launch you!
  const pads = 3;
  for (let i = 0; i < pads; i++) {
    list.push({ kind: 'pad', x: rnd(-LIM + 5, LIM - 5), z: rnd(-LIM + 5, LIM - 5), r: 1.8, hp: 9999, name: 'PAD' });
  }
  // crystals — heal when smashed
  const crystals = 2 + Math.min(3, Math.floor(wave / 3));
  for (let i = 0; i < crystals; i++) {
    list.push({ kind: 'crystal', x: rnd(-LIM + 4, LIM - 4), z: rnd(-LIM + 4, LIM - 4), r: 1.1, hp: 1, name: 'CRYSTAL' });
  }
  // gravity wells — big idea: pull the player AND enemies toward the void (wave 6+)
  const wells = wave >= 6 ? 1 + Math.min(2, Math.floor((wave - 6) / 4)) : 0;
  for (let i = 0; i < wells; i++) {
    list.push({ kind: 'well', x: rnd(-LIM + 9, LIM - 9), z: rnd(-LIM + 9, LIM - 9), r: 7.5, hp: 9999, name: 'VOID WELL' });
  }
  // keep center clear (spawn area) and keep wells off the middle
  return list.filter((o) => Math.hypot(o.x, o.z - 6) > 6 && (o.kind !== 'well' || Math.hypot(o.x, o.z) > 16));
}
