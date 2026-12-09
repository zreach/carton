// Multi-factor Catan strategic recommendation scorer (returns Top-3 legal targets to highlight on the 3D board)
import {
  TERRAIN_RESOURCE,
  TOPOLOGY,
  canPlaceSettlement,
  getPlayer,
  legalCityVertices,
  legalRobberHexes,
  legalRoadEdges,
  legalSettlementVertices,
  pips,
  type GameState,
  type Resource,
} from '@catan/shared';

export type HintMode = 'none' | 'settlement' | 'road' | 'city' | 'robber';

export interface HintItem {
  id: number;
  rank: 1 | 2 | 3;
  score: number;
  tag: string; // concise reason e.g. "12点·3资源"
}

function ownedResourcesOf(s: GameState, pid: string): Set<Resource> {
  const owned = new Set<Resource>();
  if (!s.board) return owned;
  for (const [vidStr, b] of Object.entries(s.buildings)) {
    if (b.owner !== pid) continue;
    for (const hid of TOPOLOGY.vertices[Number(vidStr)].hexes) {
      const r = TERRAIN_RESOURCE[s.board.hexes[hid].terrain];
      if (r) owned.add(r);
    }
  }
  return owned;
}

export function scoreSettlementVertex(
  s: GameState,
  pid: string,
  vid: number,
  ownedRes: Set<Resource>,
): { score: number; pipSum: number; kinds: number } {
  if (!s.board) return { score: 0, pipSum: 0, kinds: 0 };
  const v = TOPOLOGY.vertices[vid];
  let pipSum = 0;
  let effectivePips = 0;
  const resSet = new Set<Resource>();

  for (const hid of v.hexes) {
    const hex = s.board.hexes[hid];
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    const p = pips(hex.number);
    pipSum += p;
    effectivePips += hid === s.robberHex ? p * 0.65 : p;
    resSet.add(res);
  }

  let score = effectivePips;
  // 1. Diversity bonus
  score += resSet.size * 1.25;
  // 2. Complementarity bonus (resources player does not produce yet)
  for (const r of resSet) {
    if (!ownedRes.has(r)) score += 1.4;
  }
  // 3. Port synergy bonus
  const port = s.board.ports.find((pt) => pt.vertices.includes(vid));
  if (port) {
    if (port.type === 'any') score += 1.0;
    else score += ownedRes.has(port.type) || resSet.has(port.type) ? 1.6 : 0.7;
  }

  return { score, pipSum, kinds: resSet.size };
}

export function computeRecommendedHints(s: GameState, pid: string, mode: HintMode): HintItem[] {
  if (!s.board || mode === 'none') return [];
  const ownedRes = ownedResourcesOf(s, pid);

  let scored: { id: number; score: number; tag: string }[] = [];

  if (mode === 'settlement') {
    const verts = legalSettlementVertices(s, pid);
    scored = verts.map((vid) => {
      const { score, pipSum, kinds } = scoreSettlementVertex(s, pid, vid, ownedRes);
      const hasPort = s.board!.ports.some((p) => p.vertices.includes(vid));
      const tag = `${pipSum}点·${kinds}种${hasPort ? '·港' : ''}`;
      return { id: vid, score, tag };
    });
  } else if (mode === 'road') {
    const edges = legalRoadEdges(s, pid);
    scored = edges.map((eid) => {
      const edge = TOPOLOGY.edges[eid];
      let bestOpen = 0;
      let bestPips = 0;
      for (const vid of edge.v) {
        // Immediate endpoint or 1-hop neighbor vertex that still satisfies the distance rule
        const candidates = [vid, ...TOPOLOGY.vertices[vid].vertices];
        for (const cand of candidates) {
          if (canPlaceSettlement(s, pid, cand, true)) {
            const weight = cand === vid ? 1.0 : 0.82;
            const st = scoreSettlementVertex(s, pid, cand, ownedRes);
            if (st.score * weight > bestOpen) {
              bestOpen = st.score * weight;
              bestPips = st.pipSum;
            }
          }
        }
      }
      return {
        id: eid,
        score: bestOpen,
        tag: bestPips > 0 ? `通往${bestPips}点位` : '拓展路网',
      };
    });
  } else if (mode === 'city') {
    const verts = legalCityVertices(s, pid);
    scored = verts.map((vid) => {
      const v = TOPOLOGY.vertices[vid];
      let pipSum = 0;
      let score = 0;
      for (const hid of v.hexes) {
        const hex = s.board!.hexes[hid];
        const res = TERRAIN_RESOURCE[hex.terrain];
        if (!res) continue;
        const p = pips(hex.number);
        pipSum += p;
        // Wheat & ore are extra valuable for further cities & dev cards
        const resWeight = res === 'ore' || res === 'wheat' ? 1.15 : 1.0;
        score += (hid === s.robberHex ? p * 0.5 : p) * resWeight;
      }
      return { id: vid, score, tag: `翻倍+${pipSum}点` };
    });
  } else if (mode === 'robber') {
    const hexes = legalRobberHexes(s, pid).map((id) => TOPOLOGY.hexes[id]);
    scored = hexes.map((h) => {
      const hex = s.board!.hexes[h.id];
      const p = pips(hex.number);
      let score = p * 0.5;
      let oppCount = 0;
      let hasCards = false;
      let hurtsSelf = false;

      for (const vid of h.vertices) {
        const b = s.buildings[vid];
        if (!b) continue;
        if (b.owner === pid) {
          score -= 35;
          hurtsSelf = true;
        } else {
          const opp = getPlayer(s, b.owner);
          const mult = b.type === 'city' ? 2 : 1;
          oppCount += mult;
          score += mult * (p + 2) + (opp ? opp.publicVP * 0.8 : 0);
          if (opp && opp.resourceCount > 0) hasCards = true;
        }
      }
      if (hasCards) score += 3;
      const tag = hurtsSelf ? '勿选己方' : oppCount > 0 ? `封锁${p}点${hasCards ? '·可偷' : ''}` : `空地${p}点`;
      return { id: h.id, score, tag };
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((item, idx) => ({
    id: item.id,
    rank: (idx + 1) as 1 | 2 | 3,
    score: item.score,
    tag: item.tag,
  }));
}
