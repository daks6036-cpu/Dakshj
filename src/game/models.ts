import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type PieceType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';
type P = [number, number];

// ------------------------------------------------------------ toon helpers
export const toonGradient = (() => {
  const data = new Uint8Array([70, 130, 200, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

export const toon = (color: THREE.ColorRepresentation, extra: Partial<THREE.MeshToonMaterialParameters> = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: toonGradient, ...extra });

export const INK = 0x14101c;

export const outlineMaterial = new THREE.ShaderMaterial({
  uniforms: { t: { value: 0.055 } },
  vertexShader: `uniform float t; void main(){ vec3 p = position + normalize(normal) * t; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `void main(){ gl_FragColor = vec4(0.078, 0.063, 0.11, 1.0); }`,
  side: THREE.BackSide,
});

const smoothCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function smoothOutlineGeo(g: THREE.BufferGeometry) {
  let o = smoothCache.get(g);
  if (!o) {
    const c = g.clone();
    c.deleteAttribute('uv');
    c.deleteAttribute('normal');
    o = mergeVertices(c, 1e-3);
    o.computeVertexNormals();
    smoothCache.set(g, o);
  }
  return o;
}

/** Mesh with a comic ink outline attached as a child. */
export function inked(geo: THREE.BufferGeometry, mat: THREE.Material, thickness = 1) {
  const m = new THREE.Mesh(geo, mat);
  const o = new THREE.Mesh(smoothOutlineGeo(geo), thickness === 1 ? outlineMaterial : outlineMaterial);
  o.scale.setScalar(thickness);
  m.add(o);
  return m;
}

// ------------------------------------------------------------ geometry builders
const V = (p: P) => new THREE.Vector2(p[0], p[1]);
const cb = (a: P, b: P, c: P, d: P, n = 14): P[] =>
  new THREE.CubicBezierCurve(V(a), V(b), V(c), V(d))
    .getPoints(n)
    .map((p) => [p.x, p.y] as P);
const arc = (_cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 20): P[] => {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([Math.max(0, rx * Math.cos(a)), cy + ry * Math.sin(a)]);
  }
  return out;
};
const clean = (pts: P[]) => {
  const out: P[] = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 1e-3) out.push(p);
  }
  return out;
};
const lathe = (pts: P[], seg = 72) => new THREE.LatheGeometry(clean(pts).map(V), seg);
const base = (r: number): P[] => [
  [0, 0],
  [r, 0],
  [r + 0.05, 0.08],
  [r + 0.02, 0.18],
  [r - 0.15, 0.27],
];
const prep = (g: THREE.BufferGeometry) => {
  const x = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv'].includes(k)) x.deleteAttribute(k);
  return x;
};
const merge = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map(prep), false)!;
const sph = (r: number, x: number, y: number, z: number, sy = 1) => {
  const g = new THREE.SphereGeometry(r, 28, 20);
  g.scale(1, sy, 1);
  g.translate(x, y, z);
  return g;
};

function crown(n: number, radius: number, y: number, size: number, spikes: boolean) {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (spikes) {
      const c = new THREE.ConeGeometry(size * 0.8, size * 3.2, 14);
      c.translate(0, size * 1.6, 0);
      c.rotateZ(-Math.sin(a) * 0.0);
      c.translate(Math.sin(a) * radius, y, Math.cos(a) * radius);
      list.push(c);
    }
    list.push(sph(size, Math.sin(a) * radius, y + (spikes ? size * 3.3 : 0), Math.cos(a) * radius));
  }
  return list;
}

function build(type: PieceType): THREE.BufferGeometry {
  switch (type) {
    case 'pawn': {
      const body = lathe([
        ...base(0.8),
        ...cb([0.65, 0.3], [0.32, 0.42], [0.32, 0.8], [0.27, 1.1], 16),
        [0.5, 1.12],
        [0.53, 1.2],
        [0.46, 1.28],
        [0.3, 1.34],
        ...arc(0, 1.72, 0.42, 0.42, -52, 90, 24),
      ]);
      const ring = new THREE.TorusGeometry(0.44, 0.07, 14, 56);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, 1.18, 0);
      return merge([body, ring]);
    }
    case 'rook': {
      const body = lathe([
        ...base(1.0),
        ...cb([0.8, 0.3], [0.6, 0.5], [0.62, 1.2], [0.58, 1.75], 18),
        [0.62, 1.8],
        [0.78, 1.9],
        [0.8, 2.0],
        [0.8, 2.35],
        [0.58, 2.35],
        [0.58, 2.2],
        [0, 2.2],
      ]);
      const list: THREE.BufferGeometry[] = [body];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = new THREE.BoxGeometry(0.44, 0.36, 0.24, 3, 3, 3);
        b.rotateY(a);
        b.translate(Math.sin(a) * 0.69, 2.52, Math.cos(a) * 0.69);
        list.push(b);
      }
      const belt = new THREE.TorusGeometry(0.64, 0.08, 14, 64);
      belt.rotateX(Math.PI / 2);
      belt.translate(0, 1.62, 0);
      list.push(belt);
      return merge(list);
    }
    case 'knight': {
      const baseG = lathe([
        [0, 0],
        [0.85, 0],
        [0.9, 0.08],
        [0.87, 0.18],
        [0.7, 0.28],
        [0.62, 0.34],
        [0.62, 0.5],
        [0, 0.5],
      ]);
      const s = new THREE.Shape();
      s.moveTo(-0.5, 0);
      s.bezierCurveTo(-0.58, 0.6, -0.4, 1.0, -0.2, 1.4);
      s.lineTo(-0.15, 1.82);
      s.lineTo(0.08, 1.52);
      s.lineTo(0.22, 1.8);
      s.lineTo(0.3, 1.45);
      s.bezierCurveTo(0.6, 1.4, 0.85, 1.05, 1.02, 0.78);
      s.lineTo(1.0, 0.52);
      s.lineTo(0.78, 0.5);
      s.bezierCurveTo(0.6, 0.5, 0.45, 0.6, 0.3, 0.7);
      s.bezierCurveTo(0.5, 0.4, 0.55, 0.2, 0.5, 0);
      s.lineTo(-0.5, 0);
      const head = new THREE.ExtrudeGeometry(s, {
        depth: 0.5,
        bevelEnabled: true,
        bevelSize: 0.09,
        bevelThickness: 0.13,
        bevelSegments: 6,
        curveSegments: 28,
      });
      head.translate(-0.25, 0.42, -0.25);
      head.rotateY(-Math.PI / 2);
      return merge([baseG, head]);
    }
    case 'bishop': {
      const body = lathe([
        ...base(0.85),
        ...cb([0.7, 0.3], [0.3, 0.4], [0.32, 0.9], [0.26, 1.2], 16),
        [0.5, 1.22],
        [0.53, 1.3],
        [0.4, 1.37],
        [0.26, 1.38],
        ...arc(0, 2.0, 0.46, 0.72, -60, 90, 26),
      ]);
      const ring = new THREE.TorusGeometry(0.42, 0.07, 14, 56);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, 1.3, 0);
      return merge([body, ring, sph(0.14, 0, 2.82, 0)]);
    }
    case 'queen': {
      const body = lathe([
        ...base(0.95),
        ...cb([0.8, 0.3], [0.35, 0.45], [0.4, 1.5], [0.3, 2.0], 18),
        ...cb([0.3, 2.0], [0.55, 2.2], [0.7, 2.4], [0.78, 2.75], 18),
        [0.78, 2.8],
        [0.6, 2.8],
        [0.45, 2.66],
        [0, 2.66],
      ]);
      const ring = new THREE.TorusGeometry(0.34, 0.07, 14, 56);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, 1.95, 0);
      return merge([body, ring, ...crown(9, 0.69, 2.8, 0.1, true), sph(0.2, 0, 2.82, 0)]);
    }
    case 'king': {
      const body = lathe([
        ...base(1.0),
        ...cb([0.85, 0.3], [0.4, 0.45], [0.45, 1.6], [0.35, 2.1], 18),
        ...cb([0.35, 2.1], [0.6, 2.3], [0.78, 2.55], [0.8, 2.9], 18),
        [0.8, 2.96],
        [0.62, 3.0],
        ...arc(0, 3.0, 0.62, 0.5, 0, 90, 22),
      ]);
      const ring = new THREE.TorusGeometry(0.38, 0.07, 14, 56);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, 2.05, 0);
      const v = new THREE.BoxGeometry(0.17, 0.62, 0.17, 2, 4, 2);
      v.translate(0, 3.78, 0);
      const h = new THREE.BoxGeometry(0.5, 0.16, 0.17, 4, 2, 2);
      h.translate(0, 3.88, 0);
      return merge([body, ring, v, h]);
    }
  }
}

const geoCache = new Map<PieceType, THREE.BufferGeometry>();
export function pieceGeometry(t: PieceType) {
  let g = geoCache.get(t);
  if (!g) {
    g = build(t);
    geoCache.set(t, g);
  }
  return g;
}

// ------------------------------------------------------------ faces
const eyeWhite = new THREE.SphereGeometry(1, 22, 16);
const browGeo = new THREE.BoxGeometry(1, 0.28, 0.5);
const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const blackMat = new THREE.MeshBasicMaterial({ color: INK });
const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

interface FaceSpec {
  y: number;
  z: number;
  spread: number;
  r: number;
}
const FACE: Record<PieceType, FaceSpec> = {
  pawn: { y: 1.78, z: 0.34, spread: 0.17, r: 0.12 },
  rook: { y: 1.42, z: 0.5, spread: 0.22, r: 0.17 },
  knight: { y: 1.62, z: 0.2, spread: 0.33, r: 0.13 },
  bishop: { y: 2.0, z: 0.38, spread: 0.18, r: 0.13 },
  queen: { y: 2.3, z: 0.5, spread: 0.2, r: 0.14 },
  king: { y: 2.4, z: 0.55, spread: 0.24, r: 0.15 },
};

export interface PieceModel {
  group: THREE.Group;
  body: THREE.Mesh;
  mat: THREE.MeshToonMaterial;
  pupils: THREE.Mesh[];
  mouth: THREE.Mesh | null;
  height: number;
}

export function createPiece(
  type: PieceType,
  color: number,
  accent: number,
  opts: { hero?: boolean; scale?: number } = {}
): PieceModel {
  const mat = toon(color);
  const body = inked(pieceGeometry(type), mat);
  body.castShadow = true;
  const group = new THREE.Group();
  group.add(body);
  const accentMat = toon(accent);
  const f = FACE[type];
  const pupils: THREE.Mesh[] = [];
  const eyes = new THREE.Group();
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeWhite, whiteMat);
    e.scale.set(f.r, f.r * 1.2, f.r * 0.8);
    e.position.set(s * f.spread, f.y, f.z);
    const p = new THREE.Mesh(eyeWhite, blackMat);
    p.scale.setScalar(opts.hero ? 0.55 : 0.5);
    p.position.set(-s * 0.1, -0.05, 0.62);
    e.add(p);
    pupils.push(p);
    if (opts.hero) {
      const g = new THREE.Mesh(eyeWhite, glintMat);
      g.scale.setScalar(0.2);
      g.position.set(0.25, 0.3, 0.55);
      p.add(g);
    }
    const brow = new THREE.Mesh(browGeo, blackMat);
    brow.scale.set(f.r * 2.1, f.r * 0.5, f.r * 0.5);
    brow.position.set(s * f.spread, f.y + f.r * 1.55, f.z + 0.02);
    brow.rotation.z = s > 0 ? 0.55 : -0.55;
    eyes.add(e, brow);
  }
  group.add(eyes);

  let mouth: THREE.Mesh | null = null;
  if (type === 'rook' && opts.hero) {
    mouth = new THREE.Mesh(eyeWhite, new THREE.MeshBasicMaterial({ color: 0x3a0510 }));
    mouth.position.set(0, 0.98, 0.54);
    mouth.scale.set(0.2, 0.05, 0.14);
    group.add(mouth);
    // red hero scarf around the belt + horns for attitude
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.1, 12, 48), toon(0xff2d55));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.15;
    group.add(scarf);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.07), toon(0xff2d55));
    tail.position.set(0.3, 0.8, -0.62);
    tail.rotation.set(0.35, 0, 0.2);
    group.add(tail);
  }
  if (type === 'bishop') {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.12), blackMat);
    slit.position.set(0, 2.3, 0.37);
    slit.rotation.z = -0.7;
    group.add(slit);
  }
  if (type === 'knight') {
    for (let i = 0; i < 5; i++) {
      const y = 0.95 + i * 0.27;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 10), accentMat);
      c.position.set(0, y, -0.68 + (y - 0.4) * 0.16);
      c.rotation.x = -2.1;
      group.add(c);
    }
  }
  if (type === 'pawn' || type === 'rook' || type === 'knight') {
    // accent band
    if (type === 'pawn') {
      const b = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 10, 48), accentMat);
      b.rotation.x = Math.PI / 2;
      b.position.y = 0.55;
      b.scale.set(0.8, 0.8, 1);
      group.add(b);
    }
  }
  const heights: Record<PieceType, number> = { pawn: 2.2, rook: 2.7, knight: 2.3, bishop: 2.9, queen: 3.2, king: 3.9 };
  group.scale.setScalar(opts.scale ?? 1);
  return { group, body, mat, pupils, mouth, height: heights[type] * (opts.scale ?? 1) };
}

// ------------------------------------------------------------ misc shared geometry
export const sharedGeo = {
  tile: new THREE.BoxGeometry(1, 0.5, 1),
  debris: new THREE.BoxGeometry(1, 1, 1),
  ring: new THREE.RingGeometry(0.88, 1, 56),
  disc: new THREE.CircleGeometry(1, 48),
};

/** Comic "explosion burst" sprite texture */
export function burstTexture(inner = '#fff7a8', outer = '#ffcf1f') {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.translate(128, 128);
  const pts = 14;
  const path = (r1: number, r2: number) => {
    g.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = (i / (pts * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? r1 : r2;
      const jitter = 1 + Math.sin(i * 12.9898) * 0.08;
      g.lineTo(Math.cos(a) * r * jitter, Math.sin(a) * r * jitter);
    }
    g.closePath();
  };
  path(122, 66);
  g.fillStyle = outer;
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = '#14101c';
  g.stroke();
  path(84, 46);
  g.fillStyle = inner;
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function emojiTexture(emoji: string, bg: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#14101c';
  g.stroke();
  g.font = '64px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
