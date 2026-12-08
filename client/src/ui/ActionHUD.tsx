// Stage Guidance Banner, Live Trade Offer Banner, and Bottom Resource / Dev Card / Build Action Dock
import {
  COSTS,
  DEV_CARD_DESC,
  DEV_CARD_LABEL,
  RESOURCES,
  RESOURCE_EMOJI,
  RESOURCE_LABEL,
  currentP,
  getPlayer,
  hasResources,
  legalCityVertices,
  legalRoadEdges,
  legalSettlementVertices,
  pips,
  TOPOLOGY,
  tradeRatios,
  type DevCardType,
  type Resource,
} from '@catan/shared';
import { useStore } from '../store';

const RES_BG: Record<Resource, string> = {
  wood: 'from-emerald-800/80 to-emerald-950/90 border-emerald-400/40',
  brick: 'from-orange-800/80 to-rose-950/90 border-orange-400/40',
  sheep: 'from-lime-700/80 to-green-950/90 border-lime-400/40',
  wheat: 'from-amber-700/80 to-yellow-950/90 border-amber-300/45',
  ore: 'from-slate-600/80 to-slate-900/90 border-slate-300/40',
};

export function ActionHUD() {
  const state = useStore((s) => s.state);
  const playerId = useStore((s) => s.playerId);
  const buildMode = useStore((s) => s.buildMode);
  const setBuildMode = useStore((s) => s.setBuildMode);
  const setModal = useStore((s) => s.setModal);
  const act = useStore((s) => s.act);

  if (!state || state.phase === 'lobby') return null;

  const me = playerId ? getPlayer(state, playerId) : undefined;
  const active = currentP(state);
  const isMyTurn = !!me && active?.id === me.id && state.phase !== 'ended';
  const ratios = me ? tradeRatios(state, me.id) : { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 };

  // Legal placement checks for enabling build buttons
  const canRoad =
    isMyTurn &&
    state.stage === 'main' &&
    me.roadsLeft > 0 &&
    hasResources(me.resources, COSTS.road) &&
    legalRoadEdges(state, me.id).length > 0;

  const canSettle =
    isMyTurn &&
    state.stage === 'main' &&
    me.settlementsLeft > 0 &&
    hasResources(me.resources, COSTS.settlement) &&
    legalSettlementVertices(state, me.id).length > 0;

  const canCity =
    isMyTurn &&
    state.stage === 'main' &&
    me.citiesLeft > 0 &&
    hasResources(me.resources, COSTS.city) &&
    legalCityVertices(state, me.id).length > 0;

  const canBuyDev =
    isMyTurn &&
    state.stage === 'main' &&
    state.devDeckCount > 0 &&
    hasResources(me.resources, COSTS.devCard);

  // Stage prompt text
  let bannerText = '';
  let bannerAccent = 'border-white/15';
  if (state.phase === 'ended') {
    const w = state.winner ? getPlayer(state, state.winner) : undefined;
    bannerText = `🏆 游戏结束！${w?.name ?? '玩家'} 赢得了胜利`;
    bannerAccent = 'border-amber-400/60';
  } else if (state.stage === 'discard') {
    const waiting = Object.keys(state.discardPending)
      .map((id) => getPlayer(state, id)?.name)
      .filter(Boolean)
      .join('、');
    bannerText = `🦹 掷出 7 点！等待 ${waiting} 弃掉一半手牌...`;
    bannerAccent = 'border-rose-400/60';
  } else if (isMyTurn) {
    bannerAccent = 'border-amber-400/60';
    switch (state.stage) {
      case 'setupSettlement':
        bannerText = `🏠 开局落子：请在 3D 棋盘发光顶点点击放置你的第 ${state.setupStep >= state.players.length ? '2' : '1'} 座初始村庄`;
        break;
      case 'setupRoad':
        bannerText = '🛤️ 开局落子：请点击连接刚建村庄的发光边放置初始道路';
        break;
      case 'roll':
        bannerText = '🎲 轮到你的回合！请点击下方「掷骰子」（也可在掷骰前使用骑士卡）';
        break;
      case 'moveRobber':
        bannerText = '🦹 请在 3D 棋盘上点击任意紫色光环地块移动强盗';
        bannerAccent = 'border-purple-400/70';
        break;
      case 'steal':
        bannerText = '🦹 请选择要偷取 1 张资源的相邻对手';
        bannerAccent = 'border-purple-400/70';
        break;
      case 'roadBuilding':
        bannerText = `🛤️ 道路建设生效中：请在棋盘免费点击建造道路（剩余 ${state.roadBuildingLeft} 条）`;
        break;
      case 'main':
        if (buildMode === 'road') bannerText = '🛤️ 建路模式：请点击棋盘上发光的合法边放置道路';
        else if (buildMode === 'settlement') bannerText = '🏠 建村模式：请点击棋盘上发光的合法顶点放置村庄';
        else if (buildMode === 'city') bannerText = '🏰 升城模式：请点击棋盘上发光的己方村庄升级为城市';
        else bannerText = '⚡ 你的行动阶段：可交易、建造建筑、购买/使用发展卡，完成后点击「结束回合」';
        break;
    }
  } else {
    const stageMap: Record<string, string> = {
      setupSettlement: '正在放置初始村庄...',
      setupRoad: '正在放置初始道路...',
      roll: '准备掷骰子...',
      moveRobber: '正在移动强盗...',
      steal: '正在选择偷取目标...',
      roadBuilding: '正在建造免费道路...',
      main: '正在思考行动...',
    };
    bannerText = `⏳ ${active?.name ?? ''} 的回合：${stageMap[state.stage] ?? ''}`;
  }

  // Group dev cards for display
  const playableCounts: Partial<Record<DevCardType, number>> = {};
  const newCounts: Partial<Record<DevCardType, number>> = {};
  if (me) {
    for (const c of me.devCards) playableCounts[c] = (playableCounts[c] ?? 0) + 1;
    for (const c of me.newDevCards) newCounts[c] = (newCounts[c] ?? 0) + 1;
  }

  const handlePlayDev = (card: DevCardType) => {
    if (card === 'victoryPoint') return;
    if (card === 'knight') act({ type: 'playKnight' });
    else if (card === 'roadBuilding') act({ type: 'playRoadBuilding' });
    else if (card === 'yearOfPlenty') setModal('yearOfPlenty');
    else if (card === 'monopoly') setModal('monopoly');
  };

  const quickPlace = () => {
    if (!me || !isMyTurn || !state.board) return;
    const vScore = (vid: number) =>
      TOPOLOGY.vertices[vid].hexes.reduce((acc, hid) => acc + pips(state.board!.hexes[hid].number), 0);

    if (state.stage === 'setupSettlement' || (state.stage === 'main' && buildMode === 'settlement')) {
      const verts = legalSettlementVertices(state, me.id);
      if (!verts.length) return;
      const best = [...verts].sort((a, b) => vScore(b) - vScore(a))[0];
      act({ type: 'placeSettlement', vertexId: best });
      if (state.stage === 'main') setBuildMode('none');
    } else if (
      state.stage === 'setupRoad' ||
      state.stage === 'roadBuilding' ||
      (state.stage === 'main' && buildMode === 'road')
    ) {
      const edges = legalRoadEdges(state, me.id);
      if (!edges.length) return;
      const best = [...edges].sort((a, b) => {
        const ea = TOPOLOGY.edges[a];
        const eb = TOPOLOGY.edges[b];
        return Math.max(vScore(eb.v[0]), vScore(eb.v[1])) - Math.max(vScore(ea.v[0]), vScore(ea.v[1]));
      })[0];
      act({ type: 'placeRoad', edgeId: best });
      if (state.stage === 'main') setBuildMode('none');
    } else if (state.stage === 'main' && buildMode === 'city') {
      const verts = legalCityVertices(state, me.id);
      if (!verts.length) return;
      const best = [...verts].sort((a, b) => vScore(b) - vScore(a))[0];
      act({ type: 'buildCity', vertexId: best });
      setBuildMode('none');
    } else if (state.stage === 'moveRobber') {
      const cands = TOPOLOGY.hexes.filter((h) => h.id !== state.robberHex);
      const best = [...cands].sort((a, b) => {
        const score = (hid: number) => {
          let s = pips(state.board!.hexes[hid].number);
          for (const vid of TOPOLOGY.hexes[hid].vertices) {
            const bl = state.buildings[vid];
            if (bl && bl.owner !== me.id) s += 10;
            if (bl && bl.owner === me.id) s -= 25;
          }
          return s;
        };
        return score(b.id) - score(a.id);
      })[0];
      if (best) act({ type: 'moveRobber', hexId: best.id });
    }
  };

  const showQuickPlace =
    isMyTurn &&
    (state.stage === 'setupSettlement' ||
      state.stage === 'setupRoad' ||
      state.stage === 'roadBuilding' ||
      state.stage === 'moveRobber' ||
      (state.stage === 'main' && buildMode !== 'none'));

  const offer = state.tradeOffer;
  const offerFrom = offer ? getPlayer(state, offer.from) : undefined;

  return (
    <>
      {/* Stage prompt banner */}
      <div className="pointer-events-none fixed top-28 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 px-3">
        <div className={`glass pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-2 text-xs sm:text-sm font-semibold text-white ${bannerAccent}`}>
          <span>{bannerText}</span>
          {showQuickPlace && (
            <button
              onClick={quickPlace}
              className="btn-ghost px-2.5 py-1 text-xs text-emerald-300"
              title="自动在当前收益最高的合法高亮位置落子"
            >
              🎯 推荐位置
            </button>
          )}
          {buildMode !== 'none' && (
            <button onClick={() => setBuildMode('none')} className="btn-ghost px-2.5 py-1 text-xs text-amber-200">
              取消
            </button>
          )}
        </div>

        {/* Live Trade Offer Banner */}
        {offer && offerFrom && me && (
          <div className="glass animate-pop pointer-events-auto flex flex-wrap items-center gap-3 rounded-2xl border border-sky-400/50 px-4 py-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: offerFrom.color }} />
              <span className="font-bold text-white">{offerFrom.name}</span>
              <span className="text-slate-300">发起交易：给出</span>
              <span className="flex items-center gap-1 font-bold text-emerald-300">
                {RESOURCES.filter((r) => offer.give[r] > 0).map((r) => (
                  <span key={r} className="rounded bg-emerald-500/20 px-1.5 py-0.5">
                    {RESOURCE_EMOJI[r]}×{offer.give[r]}
                  </span>
                ))}
              </span>
              <span className="text-slate-300">⇄ 换取</span>
              <span className="flex items-center gap-1 font-bold text-amber-300">
                {RESOURCES.filter((r) => offer.want[r] > 0).map((r) => (
                  <span key={r} className="rounded bg-amber-500/20 px-1.5 py-0.5">
                    {RESOURCE_EMOJI[r]}×{offer.want[r]}
                  </span>
                ))}
              </span>
            </div>

            {offer.from === me.id ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 text-[11px] text-slate-300">
                  {Object.entries(offer.responses).map(([pid, status]) => {
                    const pl = getPlayer(state, pid);
                    if (!pl) return null;
                    return (
                      <span key={pid} className="rounded bg-white/10 px-1.5 py-0.5">
                        {pl.name}: {status === 'rejected' ? '❌拒绝' : '⏳等待'}
                      </span>
                    );
                  })}
                </div>
                <button onClick={() => act({ type: 'cancelTrade' })} className="btn-red px-2.5 py-1 text-xs">
                  撤回
                </button>
              </div>
            ) : offer.responses[me.id] === 'pending' ? (
              <div className="flex items-center gap-2">
                <button
                  disabled={!hasResources(me.resources, offer.want)}
                  onClick={() => act({ type: 'respondTrade', accept: true })}
                  className="btn-green px-3 py-1 text-xs"
                  title={!hasResources(me.resources, offer.want) ? '你的资源不足以接受该交易' : '接受并立即交换资源'}
                >
                  ✅ 接受
                </button>
                <button
                  onClick={() => act({ type: 'respondTrade', accept: false })}
                  className="btn-ghost px-3 py-1 text-xs text-rose-200"
                >
                  ❌ 拒绝
                </button>
              </div>
            ) : (
              <span className="text-slate-400">已拒绝</span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Hand & Action Bar */}
      {me && (
        <div className="pointer-events-none fixed right-3 bottom-3 left-3 z-20 flex flex-wrap items-end justify-between gap-2">
          {/* Left: Resource Cards + Dev Cards */}
          <div className="pointer-events-auto flex flex-wrap items-end gap-2">
            <div className="glass flex items-center gap-1.5 rounded-2xl p-2">
              {RESOURCES.map((r) => {
                const count = me.resources[r];
                const ratio = ratios[r];
                return (
                  <div
                    key={r}
                    className={`relative flex w-14 sm:w-16 flex-col items-center rounded-xl border bg-gradient-to-b px-2 py-2 shadow transition-transform ${
                      RES_BG[r]
                    } ${count === 0 ? 'opacity-55' : 'hover:-translate-y-1'}`}
                  >
                    {ratio < 4 && (
                      <span
                        className="absolute -top-2 -right-1 rounded-full bg-amber-400 px-1.5 py-0.2 text-[9px] font-extrabold text-slate-950 shadow"
                        title={`拥有港口优惠 ${ratio}:1`}
                      >
                        {ratio}:1
                      </span>
                    )}
                    <span className="text-lg leading-none">{RESOURCE_EMOJI[r]}</span>
                    <span className="mt-1 text-base font-black text-white leading-none">{count}</span>
                    <span className="mt-0.5 text-[10px] text-slate-200/90">{RESOURCE_LABEL[r]}</span>
                  </div>
                );
              })}
            </div>

            {/* Development cards in hand */}
            {(me.devCards.length > 0 || me.newDevCards.length > 0) && (
              <div className="glass flex flex-wrap items-center gap-1.5 rounded-2xl p-2">
                {(Object.keys(playableCounts) as DevCardType[]).map((card) => {
                  const cnt = playableCounts[card]!;
                  const isVP = card === 'victoryPoint';
                  const canUse =
                    !isVP &&
                    isMyTurn &&
                    !state.playedDevThisTurn &&
                    (card === 'knight' ? state.stage === 'roll' || state.stage === 'main' : state.stage === 'main');
                  return (
                    <button
                      key={card}
                      disabled={!canUse}
                      onClick={() => handlePlayDev(card)}
                      title={`${DEV_CARD_LABEL[card]}：${DEV_CARD_DESC[card]}`}
                      className={`flex flex-col items-center rounded-xl border px-2.5 py-1.5 text-xs transition ${
                        isVP
                          ? 'border-amber-300/40 bg-amber-500/20 text-amber-200 cursor-default opacity-90'
                          : canUse
                            ? 'border-purple-300/60 bg-purple-600/40 text-white hover:-translate-y-0.5 hover:bg-purple-500/50 cursor-pointer'
                            : 'border-white/15 bg-white/5 text-slate-300 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <span className="font-bold">
                        🃏 {DEV_CARD_LABEL[card]} ×{cnt}
                      </span>
                      <span className="text-[10px] text-slate-300">{isVP ? '+1 隐藏分' : canUse ? '点击使用' : '发展卡'}</span>
                    </button>
                  );
                })}

                {(Object.keys(newCounts) as DevCardType[]).map((card) => (
                  <div
                    key={'new-' + card}
                    title={`${DEV_CARD_LABEL[card]}（本回合购买，下回合可用）`}
                    className="flex flex-col items-center rounded-xl border border-dashed border-white/20 bg-white/5 px-2.5 py-1.5 text-xs text-slate-400"
                  >
                    <span className="font-semibold">
                      🃏 {DEV_CARD_LABEL[card]} ×{newCounts[card]}
                    </span>
                    <span className="text-[10px]">下回合可用</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Action Buttons */}
          {state.phase === 'playing' && (
            <div className="glass pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl p-2">
              {isMyTurn && state.stage === 'roll' ? (
                <button
                  onClick={() => act({ type: 'rollDice' })}
                  className="btn-primary pulse-ring px-5 py-2.5 text-base"
                >
                  🎲 掷骰子
                </button>
              ) : (
                <>
                  <button
                    disabled={!canRoad}
                    onClick={() => setBuildMode(buildMode === 'road' ? 'none' : 'road')}
                    className={`${buildMode === 'road' ? 'btn-primary' : 'btn-ghost'} flex-col px-3 py-1.5`}
                    title="建造道路：消耗 1木材 + 1砖块"
                  >
                    <span className="text-xs font-bold">🛤️ 建路 ({me.roadsLeft})</span>
                    <span className="text-[10px] opacity-80">🌲1 🧱1</span>
                  </button>

                  <button
                    disabled={!canSettle}
                    onClick={() => setBuildMode(buildMode === 'settlement' ? 'none' : 'settlement')}
                    className={`${buildMode === 'settlement' ? 'btn-primary' : 'btn-ghost'} flex-col px-3 py-1.5`}
                    title="建造村庄：消耗 1木材 + 1砖块 + 1羊毛 + 1小麦"
                  >
                    <span className="text-xs font-bold">🏠 建村 ({me.settlementsLeft})</span>
                    <span className="text-[10px] opacity-80">🌲1🧱1🐑1🌾1</span>
                  </button>

                  <button
                    disabled={!canCity}
                    onClick={() => setBuildMode(buildMode === 'city' ? 'none' : 'city')}
                    className={`${buildMode === 'city' ? 'btn-primary' : 'btn-ghost'} flex-col px-3 py-1.5`}
                    title="升级城市：消耗 2小麦 + 3矿石"
                  >
                    <span className="text-xs font-bold">🏰 升城 ({me.citiesLeft})</span>
                    <span className="text-[10px] opacity-80">🌾2 ⛰️3</span>
                  </button>

                  <button
                    disabled={!canBuyDev}
                    onClick={() => act({ type: 'buyDevCard' })}
                    className="btn-ghost flex-col px-3 py-1.5"
                    title="购买发展卡：消耗 1羊毛 + 1小麦 + 1矿石"
                  >
                    <span className="text-xs font-bold">🃏 发展卡 ({state.devDeckCount})</span>
                    <span className="text-[10px] opacity-80">🐑1🌾1⛰️1</span>
                  </button>

                  <button
                    disabled={!isMyTurn || state.stage !== 'main'}
                    onClick={() => setModal('trade')}
                    className="btn-blue px-3.5 py-2.5"
                  >
                    ⚖️ 交易
                  </button>

                  <button
                    disabled={!isMyTurn || state.stage !== 'main'}
                    onClick={() => act({ type: 'endTurn' })}
                    className="btn-green px-4 py-2.5"
                  >
                    ⏭️ 结束回合
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
