// ============================================================
// Easter Egg: Kessoku Band In-Character Banter System
// - Context-aware lines for Bocchi, Nijika, Ryo, Kita on dramatic game moments
// - Optional live Gemini Flash enhancement when GEMINI_API_KEY is set
// ============================================================
import {
  RESOURCES,
  RESOURCE_LABEL,
  addLog,
  getCharacterByColor,
  getPlayer,
  type CharacterId,
  type GameAction,
  type GameEvent,
  type GameState,
  type ResourceMap,
} from '@catan/shared';

export type BanterTrigger =
  | 'setup'
  | 'offerTrade'
  | 'acceptTrade'
  | 'rejectTrade'
  | 'steal'
  | 'robbed'
  | 'monopoly'
  | 'knight'
  | 'city'
  | 'victory';

interface BanterVars {
  give?: string;
  want?: string;
  target?: string;
  resource?: string;
  vp?: string;
}

const LINES: Record<CharacterId, Record<BanterTrigger, string[]>> = {
  bocchi: {
    setup: [
      '那、那个……我就把小木屋建在这个不起眼的角落里好了……（钻进纸箱）',
      '呼嘿嘿……没人注意到我这边吧……默默发育攒买新效果器的钱……',
    ],
    offerTrade: [
      '对、对不起打扰一下……有、有人愿意拿 {want} 换我的 {give} 吗……不换也完全没关系的呜呜！',
      '（声音颤抖）那、那个……我用 {give} 换 {want} 可以吗……被拒绝的话我就原地融化成草履虫……',
    ],
    acceptTrade: [
      '诶？！谢、谢谢你愿意和我交易！！你真是个大好人呜呜……',
      '太、太好了换到了！社恐的胜利……！',
    ],
    rejectTrade: [
      '对、对不起！！我手头实在抽不出牌……请不要讨厌我呜呜呜！',
      '呜……不是故意拒绝的，我真的没有多余的牌……（缩成一团）',
    ],
    steal: [
      '噫！！对、对不起 {target}！手滑把强盗放过去了……只借一张马上还（心虚发抖）！',
      '呜哇抱歉 {target}……为了乐队演出门票指标我只能含泪偷一张了……',
    ],
    robbed: [
      '呜哇啊啊——！强盗来了！！我的手牌要变成水蚤飘走了……（口吐白魂）',
      '诶？！为、为什么抢我……我已经够没存在感了呀呜呜……',
    ],
    monopoly: [
      '呼、呼嘿嘿……趁大家不注意发动垄断！全场的{resource}都来我的完熟芒果箱里吧！',
    ],
    knight: [
      '吉、吉他英雄参上……！骑士出动，请强盗先生离开这里吧！',
      '默默攒了这么久的骑士卡……终于派上用场了嘿嘿……',
    ],
    city: [
      '诶？！我、我居然建起大城市了？！在卡坦岛当上城主是不是就不用打工了……',
      '城、城市升级完成！离吉他英雄的梦想又近了一步！',
    ],
    victory: [
      '诶诶诶？！我、我居然赢了？！妈妈，波奇在卡坦岛交到朋友还拿到冠军了呜呜呜！！',
    ],
  },

  nijika: {
    setup: [
      '好嘞！第一处据点落成，朝着下北泽第一乐队的目标出发吧！',
      '这块地风水不错嘛，资源均衡才是稳健运营的关键！（头顶呆毛晃动）',
    ],
    offerTrade: [
      '大家看过来～！STARRY 特别优惠：我出 {give} 换 {want}，互利共赢怎么样？',
      '有人缺 {give} 吗？拿 {want} 来跟我换吧，绝对公道不坑人！',
    ],
    acceptTrade: [
      '成交！合作愉快，下次来 STARRY 请你喝饮料～！',
      '太棒啦，这波交换大家都不亏！',
    ],
    rejectTrade: [
      '抱歉啦，这笔账算下来姐姐也会骂我的，这次先不换咯～',
      '手头正攒着升城材料呢，这单先婉拒啦！',
    ],
    steal: [
      '抱歉啦 {target}～！你分数跑太快了，得派强盗去收一点演出场地费！',
      '嘿咻，借 {target} 一张资源周转一下，别介意嘛！',
    ],
    robbed: [
      '喂——！怎么把强盗往我地盘上放啊，我可是老实巴交攒材料的鼓手欸！',
      '呜，产能被卡住了……得赶紧想办法把强盗赶走才行！',
    ],
    monopoly: [
      '店长紧急征用时间～！全场的{resource}统统交出来充当乐队活动经费吧！',
    ],
    knight: [
      '鼓手队长出击！骑士团，帮我把捣乱的强盗请出去！',
    ],
    city: [
      '耶！新城市建好啦，这下每回合产出直接翻倍！（多力多滋呆毛高高翘起）',
      '城市升级成功！距离修一座属于结束乐队的 Livehouse 更近一步！',
    ],
    victory: [
      '太棒啦——！结束乐队大胜利！今天全员去庆功，不过凉不准再点最贵的菜！',
    ],
  },

  ryo: {
    setup: [
      '嗯……离港口近一点比较好搞钱，就这儿吧。',
      '这片矿和麦子看着很值钱，以后买新贝斯就指望它了。',
    ],
    offerTrade: [
      '最近买新贝斯手头有点紧……我拿 {give} 换 {want}，不换我明天只能吃野草了。',
      '限时报价：{give} 换 {want}。看在乐队交情的份上，很划算了吧？',
    ],
    acceptTrade: [
      '成交。很有商业眼光嘛，这波我赚到了。',
      '谢啦，下个月吃土危机暂时解除。',
    ],
    rejectTrade: [
      '这笔买卖算下来血亏，拒绝。（低头嚼野草）',
      '不换。我的牌每一张都有精准的金融用途。',
    ],
    steal: [
      '{target}，借一张牌花花。等我以后出名有钱了……大概会还你的。',
      '兵不厌诈，{target} 手里牌这么多，分我一张不过分吧。',
    ],
    robbed: [
      '啧……竟然抢一个连午饭都要向波奇借钱的贝斯手，你的良心不会痛吗。',
      '我的摇钱树地块被堵了……记在小本本上。',
    ],
    monopoly: [
      '金融收割时刻。谢了各位，你们手里的{resource}现在全部归我了，这下不用吃草了。',
    ],
    knight: [
      '挡我财路者，派骑士清场。',
    ],
    city: [
      '城市落成，资产翻倍。这种躺着收租的感觉真不错。',
      '升级城市完成。离财务自由又近了一步。',
    ],
    victory: [
      '赢了。既然拿了第一名，虹夏，之前欠你的饭钱可以一笔勾销了吧？',
    ],
  },

  kita: {
    setup: [
      'Kita~n ✨！这里风景超棒，就把第一座小村庄建在这儿吧！',
      '哇～旁边有好多小羊和森林，感觉能拍出超好看的 Ins 照片 ✨！',
    ],
    offerTrade: [
      'Kita~n ✨！有人愿意用 {want} 换我的 {give} 吗？拜托拜托～！',
      '大家大家～！我有多余的 {give}，谁能分我一点 {want} 呀 ✨？',
    ],
    acceptTrade: [
      '哇～谢谢你 ✨！最喜欢大家互帮互助的感觉了！',
      '交易成功 ✨！这下又能继续往前铺路咯～！',
    ],
    rejectTrade: [
      '啊哈哈不好意思啦～这张牌我马上也要用来修路呢 ✨！',
      '抱歉抱歉～下次有富余的一定优先跟你换 ✨！',
    ],
    steal: [
      '啊哈哈对不起啦 {target}～！借一张牌应应急，闪耀原谅光波 Kita~n ✨！',
      '借过借过～！强盗先生去 {target} 那边串个门咯 ✨！',
    ],
    robbed: [
      '诶——？！强盗先生不要挡住我们的阳光呀，快走开呜呜～！',
      '呜哇，被抢牌了……Kita 光环要暗淡下来了……',
    ],
    monopoly: [
      '闪耀全场的{resource}大集合 ✨！大家手里的{resource}都借给我发光发热一下吧～！',
    ],
    knight: [
      '闪耀骑士出动 ✨！把阴沉沉的强盗赶到别处去吧～！',
    ],
    city: [
      '哇啊～！小村庄升级成超气派的大城市啦，好闪耀 ✨！',
      '城市建好咯 ✨！今晚就在新城市开露天演唱会吧！',
    ],
    victory: [
      'Kita~n ✨！！拿到 {vp} 分赢下比赛啦！结束乐队全员最棒了～！',
    ],
  },
};

function fmtRes(m: ResourceMap): string {
  return RESOURCES.filter((r) => m[r] > 0)
    .map((r) => `${m[r]}${RESOURCE_LABEL[r]}`)
    .join('、');
}

function fillTemplate(tpl: string, vars: BanterVars): string {
  return tpl
    .replace(/\{give\}/g, vars.give ?? '资源')
    .replace(/\{want\}/g, vars.want ?? '资源')
    .replace(/\{target\}/g, vars.target ?? '对手')
    .replace(/\{resource\}/g, vars.resource ?? '资源')
    .replace(/\{vp\}/g, vars.vp ?? '目标');
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function tryGeminiLine(
  charName: string,
  charId: CharacterId,
  situation: string,
  fallback: string,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fallback;
  const personaHint: Record<CharacterId, string> = {
    bocchi: '极度社恐、结巴、爱脑补融化成水蚤或钻纸箱，但暗自努力的吉他手后藤一里（波奇）',
    nijika: '阳光元气、可靠吐槽役、STARRY店长妹妹、鼓手队长伊地知虹夏',
    ryo: '高冷电波系、总缺钱买贝斯甚至调侃吃草、精明搞钱的贝斯手山田凉',
    kita: '热情开朗社交达人、自带闪耀Kita~n✨特效的主唱喜多郁代',
  };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2600);
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `你正在玩3D卡坦岛桌游，请扮演《孤独摇滚》中的「${charName}」（人设：${personaHint[charId]}）。当前局面事件：${situation}。请用中文说一句符合人设的简短俏皮台词（不超过36个字，不要加引号或前缀）。`,
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 60, temperature: 0.9 },
        }),
      },
    );
    clearTimeout(timer);
    if (!resp.ok) return fallback;
    const data = (await resp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text && text.length <= 70 ? text : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Inspects a completed bot action & resulting events, and emits an in-character chat line
 * when a dramatic moment happens (respecting per-bot cooldowns so chat stays fun & clean).
 */
export function maybeEmitBotBanter(
  s: GameState,
  actorId: string,
  action: GameAction,
  events: GameEvent[],
  cooldownMap: Map<string, number>,
  onAsyncBroadcast?: () => void,
) {
  if (!s.config?.enablePersonaChat) return;
  const actor = getPlayer(s, actorId);
  if (!actor || !actor.isBot) return;

  const now = Date.now();
  const idx = Math.max(0, s.players.findIndex((p) => p.id === actorId));
  const ch = getCharacterByColor(actor.color, idx);

  let trigger: BanterTrigger | null = null;
  const vars: BanterVars = {};
  let highPriority = false; // always speak on trade offers, monopoly, victory!

  if (events.some((e) => e.type === 'victory' && e.playerId === actorId)) {
    trigger = 'victory';
    vars.vp = String(s.config?.vpToWin ?? 10);
    highPriority = true;
  } else if (action.type === 'offerTrade') {
    trigger = 'offerTrade';
    vars.give = fmtRes(action.give);
    vars.want = fmtRes(action.want);
    highPriority = true;
  } else if (action.type === 'respondTrade') {
    trigger = action.accept ? 'acceptTrade' : 'rejectTrade';
    highPriority = action.accept;
  } else if (action.type === 'playMonopoly') {
    trigger = 'monopoly';
    vars.resource = RESOURCE_LABEL[action.resource];
    highPriority = true;
  } else if (action.type === 'playKnight') {
    trigger = 'knight';
  } else if (action.type === 'buildCity') {
    trigger = 'city';
  } else if (action.type === 'placeSettlement' && s.phase === 'setup' && s.setupStep < s.players.length) {
    trigger = 'setup';
  } else {
    const stealEv = events.find((e) => e.type === 'steal' && e.thief === actorId);
    if (stealEv && stealEv.type === 'steal') {
      trigger = 'steal';
      vars.target = getPlayer(s, stealEv.victim)?.name ?? '对手';
    }
  }

  // Also check if another bot just got robbed by a human/opponent!
  if (!trigger) {
    const robbedEv = events.find((e) => e.type === 'steal');
    if (robbedEv && robbedEv.type === 'steal') {
      const victim = getPlayer(s, robbedEv.victim);
      if (victim && victim.isBot && (now - (cooldownMap.get(victim.id) ?? 0) > 9000)) {
        const vIdx = Math.max(0, s.players.findIndex((p) => p.id === victim.id));
        const vCh = getCharacterByColor(victim.color, vIdx);
        cooldownMap.set(victim.id, now);
        addLog(s, pick(LINES[vCh.id].robbed), 'chat', victim.id);
      }
    }
    return;
  }

  const lastSpoke = cooldownMap.get(actorId) ?? 0;
  if (!highPriority && now - lastSpoke < 11_000) return;
  if (!highPriority && trigger !== 'setup' && Math.random() > 0.68) return;

  cooldownMap.set(actorId, now);
  const fallback = fillTemplate(pick(LINES[ch.id][trigger]), vars);

  // If GEMINI_API_KEY is configured and it's a major highlight, generate live LLM banter asynchronously;
  // otherwise emit the rich curated line immediately with zero latency!
  if (process.env.GEMINI_API_KEY && highPriority && onAsyncBroadcast) {
    const desc =
      trigger === 'offerTrade'
        ? `你向大家发起交易：用${vars.give}换取${vars.want}`
        : trigger === 'monopoly'
          ? `你打出了垄断卡，把所有人手里的${vars.resource}全收走了`
          : trigger === 'victory'
            ? `你率先达到目标分数赢得了整局卡坦岛胜利`
            : trigger;
    tryGeminiLine(ch.name, ch.id, desc, fallback).then((line) => {
      addLog(s, line, 'chat', actorId);
      onAsyncBroadcast();
    });
  } else {
    addLog(s, fallback, 'chat', actorId);
  }
}
