// ============================================================
// Hexagonal coordinate system & standard Catan board topology
// 19 hexes (axial radius 2), 54 vertices, 72 edges, 9 port slots.
// Pointy-top hexes, hex "size" (center -> corner) = 1.
// World mapping: (x, z) on the ground plane.
// ============================================================

export interface Axial {
  q: number;
  r: number;
}

export interface HexInfo {
  id: number;
  q: number;
  r: number;
  x: number;
  z: number;
  /** 6 corner vertex ids, in corner order (angle 60*i - 30). */
  vertices: number[];
  /** 6 edge ids, edge i connects corner i and corner i+1. */
  edges: number[];
  neighbors: number[];
}

export interface VertexInfo {
  id: number;
  x: number;
  z: number;
  hexes: number[];
  vertices: number[];
  edges: number[];
}

export interface EdgeInfo {
  id: number;
  v: [number, number];
  hexes: number[];
  x: number;
  z: number;
  /** rotation around Y so that a box along local X aligns with the edge */
  angle: number;
}

export interface PortSlot {
  edgeId: number;
  /** outward direction (unit vector) from the board for docks/labels */
  nx: number;
  nz: number;
}

export interface Topology {
  hexes: HexInfo[];
  vertices: VertexInfo[];
  edges: EdgeInfo[];
  coastalEdges: number[];
  portSlots: PortSlot[];
  /** hex ids ordered center -> outward in a spiral (for the opening animation) */
  spiralOrder: number[];
}

const SQRT3 = Math.sqrt(3);

export const AXIAL_DIRECTIONS: Axial[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function hexToPixel(q: number, r: number): { x: number; z: number } {
  return { x: SQRT3 * (q + r / 2), z: 1.5 * r };
}

export function hexCorner(cx: number, cz: number, i: number, size = 1): { x: number; z: number } {
  const a = ((60 * i - 30) * Math.PI) / 180;
  return { x: cx + size * Math.cos(a), z: cz + size * Math.sin(a) };
}

function buildTopology(): Topology {
  const coords: Axial[] = [];
  for (let r = -2; r <= 2; r++) {
    for (let q = -2; q <= 2; q++) {
      if (Math.abs(q + r) <= 2) coords.push({ q, r });
    }
  }

  const hexes: HexInfo[] = coords.map((c, id) => {
    const p = hexToPixel(c.q, c.r);
    return { id, q: c.q, r: c.r, x: p.x, z: p.z, vertices: [], edges: [], neighbors: [] };
  });

  const key = (x: number, z: number) => `${Math.round(x * 1000)},${Math.round(z * 1000)}`;
  const vMap = new Map<string, number>();
  const vertices: VertexInfo[] = [];
  const eMap = new Map<string, number>();
  const edges: EdgeInfo[] = [];

  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const c = hexCorner(h.x, h.z, i);
      const k = key(c.x, c.z);
      let vid = vMap.get(k);
      if (vid === undefined) {
        vid = vertices.length;
        vMap.set(k, vid);
        vertices.push({ id: vid, x: c.x, z: c.z, hexes: [], vertices: [], edges: [] });
      }
      h.vertices.push(vid);
      vertices[vid].hexes.push(h.id);
    }
    for (let i = 0; i < 6; i++) {
      const a = h.vertices[i];
      const b = h.vertices[(i + 1) % 6];
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      let eid = eMap.get(k);
      if (eid === undefined) {
        eid = edges.length;
        eMap.set(k, eid);
        const va = vertices[a];
        const vb = vertices[b];
        edges.push({
          id: eid,
          v: [a, b],
          hexes: [],
          x: (va.x + vb.x) / 2,
          z: (va.z + vb.z) / 2,
          angle: -Math.atan2(vb.z - va.z, vb.x - va.x),
        });
        va.edges.push(eid);
        vb.edges.push(eid);
        va.vertices.push(b);
        vb.vertices.push(a);
      }
      h.edges.push(eid);
      edges[eid].hexes.push(h.id);
    }
  }

  // neighbors
  const byCoord = new Map(hexes.map((h) => [`${h.q},${h.r}`, h.id]));
  for (const h of hexes) {
    for (const d of AXIAL_DIRECTIONS) {
      const n = byCoord.get(`${h.q + d.q},${h.r + d.r}`);
      if (n !== undefined) h.neighbors.push(n);
    }
  }

  // coastal edges in perimeter order (angular sort works because the board is star-shaped)
  const coastalEdges = edges
    .filter((e) => e.hexes.length === 1)
    .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x))
    .map((e) => e.id);

  // standard-ish port spacing around the 30 coastal edges
  const gaps = [3, 3, 4, 3, 3, 4, 3, 3, 4];
  const portSlots: PortSlot[] = [];
  let idx = 1;
  for (const g of gaps) {
    const e = edges[coastalEdges[idx % coastalEdges.length]];
    const h = hexes[e.hexes[0]];
    const dx = e.x - h.x;
    const dz = e.z - h.z;
    const len = Math.hypot(dx, dz);
    portSlots.push({ edgeId: e.id, nx: dx / len, nz: dz / len });
    idx += g;
  }

  // spiral order: center, then ring 1, then ring 2 (each ring sorted by angle)
  const ring = (h: HexInfo) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r));
  const spiralOrder = [...hexes]
    .sort((a, b) => {
      const ra = ring(a);
      const rb = ring(b);
      if (ra !== rb) return ra - rb;
      return Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x);
    })
    .map((h) => h.id);

  return { hexes, vertices, edges, coastalEdges, portSlots, spiralOrder };
}

export const TOPOLOGY: Topology = buildTopology();

export function hexDistance(a: Axial, b: Axial): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
}

/** Probability "pips" for a number token (2 & 12 -> 1, 6 & 8 -> 5). */
export function pips(n: number | null): number {
  if (!n || n === 7) return 0;
  return 6 - Math.abs(7 - n);
}
