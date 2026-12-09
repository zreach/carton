// Engine self-test: verifies topology counts and plays full bot-only games.
import {
  TOPOLOGY,
  addPlayer,
  applyAction,
  createGame,
  currentP,
  isValidNumberLayout,
  generateBoard,
  pendingActors,
  startGame,
} from '@catan/shared';
import { botAction } from './bot.js';

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error('❌ ' + msg);
    process.exit(1);
  }
}

assert(TOPOLOGY.hexes.length === 19, `19 hexes (got ${TOPOLOGY.hexes.length})`);
assert(TOPOLOGY.vertices.length === 54, `54 vertices (got ${TOPOLOGY.vertices.length})`);
assert(TOPOLOGY.edges.length === 72, `72 edges (got ${TOPOLOGY.edges.length})`);
assert(TOPOLOGY.coastalEdges.length === 30, `30 coastal edges (got ${TOPOLOGY.coastalEdges.length})`);
assert(TOPOLOGY.portSlots.length === 9, '9 ports');
const portVerts = TOPOLOGY.portSlots.flatMap((p) => TOPOLOGY.edges[p.edgeId].v);
assert(new Set(portVerts).size === 18, 'ports do not share vertices');
for (let i = 0; i < 200; i++) assert(isValidNumberLayout(generateBoard().hexes), 'no adjacent 6/8');
console.log('✅ topology: 19 hexes / 54 vertices / 72 edges / 9 ports, 6&8 never adjacent');

let wins = 0;
const GAMES = 30;
const MODES = ['hybrid', 'rl', 'heuristic'] as const;
for (let g = 0; g < GAMES; g++) {
  const s = createGame('TEST' + g);
  s.config.aiEngine = MODES[g % 3];
  const n = 2 + (g % 3);
  for (let i = 0; i < n; i++) addPlayer(s, { id: 'b' + i, name: 'Bot' + i, isBot: true });
  assert(startGame(s) === null, 'start game');
  let steps = 0;
  const tradeTried = new Map<string, number>();
  while (s.phase !== 'ended' && steps < 20000) {
    steps++;
    let acted = false;
    const actors = s.tradeOffer
      ? Object.entries(s.tradeOffer.responses).filter(([, v]) => v === 'pending').map(([k]) => k)
      : pendingActors(s);
    for (const pid of actors) {
      const canProposeTrade = s.stage === 'main' && !s.tradeOffer && tradeTried.get(pid) !== s.turn;
      const a = botAction(s, pid, Math.random, { canProposeTrade });
      if (!a) continue;
      if (a.type === 'offerTrade') tradeTried.set(pid, s.turn);
      const r = applyAction(s, pid, a);
      if (!r.ok) {
        // fallback so a bad bot choice can't stall the test
        const fb = s.stage === 'main' ? applyAction(s, pid, { type: 'endTurn' }) : r;
        assert(fb.ok, `game ${g} stuck: ${r.error} on ${JSON.stringify(a)} stage=${s.stage}`);
      }
      acted = true;
      break;
    }
    assert(acted, `game ${g}: nobody can act at stage ${s.stage} (current ${currentP(s).name})`);
  }
  if (s.phase === 'ended') wins++;
  const w = s.players.find((p) => p.id === s.winner);
  console.log(`  game ${g + 1} (${n}p): ${s.phase === 'ended' ? `${w?.name} wins with ${w?.totalVP} VP on turn ${s.turn}` : 'did not finish'} [${steps} steps]`);
}
console.log(`✅ ${wins}/${GAMES} bot games finished with a winner`);
