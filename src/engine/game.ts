import { CARDS, CARD_TYPES } from "./cards";
import {
  ACTIONS, HOURS, MAX_PLAYERS, MIN_PLAYERS, PLACES,
  type Board, type CallResult, type Command, type EventChoice, type GameState, type Hour, type Mode,
  type CardType, type PlayerId, type PlayerState, type Reason, type Result, type RoundEntry, type Stick,
} from "./types";

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rnd: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function allSticks(): Stick[] {
  const sticks: Stick[] = [];
  for (let set = 0; set < 2; set++)
    for (const place of PLACES) for (const action of ACTIONS) sticks.push({ id: sticks.length, place, action });
  return sticks;
}

export function createGame(players: { id: PlayerId; name: string }[], seed: number, mode: Mode = "normal"): GameState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error("3~4명이 필요해요.");
  const rnd = random(seed);
  const bag = shuffle(allSticks(), rnd);
  return {
    mode,
    phase: "draw",
    hour: null,
    fixOrder: shuffle(players.map((p) => p.id), rnd),
    fixTurn: 0,
    leaders: {},
    players: players.map((p) => ({
      id: p.id, name: p.name, hand: bag.splice(0, HOURS.length), drawn: 0, board: {}, fixedHour: null,
      card: null, cardUsed: false, score: 0, blockedHour: null, bonusHour: null,
    })),
    bag,
    eventDeck: shuffle(CARD_TYPES.flatMap((t) => Array(CARDS[t].count).fill(t)), rnd),
    responses: {},
    active: [],
    notes: [],
    history: [],
  };
}

export const nextHour = (h: Hour): Hour | null => HOURS[HOURS.indexOf(h) + 1] ?? null;
export const findPlayer = (s: GameState, id: PlayerId): PlayerState => {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new Error(`unknown player ${id}`);
  return p;
};
export const leaderOf = (s: GameState): PlayerId | null => (s.hour === null ? null : (s.leaders[s.hour] ?? null));

const usedNow = (s: GameState, id: PlayerId, type: string) => s.active.some((c) => c.playerId === id && c.type === type);

/** 이번 시간에 득점하지 못하게 만든 카드. 없으면 null */
function blockingCard(s: GameState, id: PlayerId): CardType | null {
  if (findPlayer(s, id).blockedHour === s.hour) return "comehere";
  if (usedNow(s, id, "patience")) return "patience";
  return s.active.some((c) => c.type === "teacher") && leaderOf(s) !== id ? "teacher" : null;
}

/** 이번 시간에 득점할 수 없는 사람인지 */
export const isBlocked = (s: GameState, id: PlayerId): boolean => blockingCard(s, id) !== null;

/** 지금 행동을 기다리고 있는 사람들 */
export function waitingFor(s: GameState): PlayerId[] {
  switch (s.phase) {
    case "draw":
      return s.players.filter((p) => p.drawn < p.hand.length).map((p) => p.id);
    case "fix":
      return [s.fixOrder[s.fixTurn]];
    case "place":
      return s.players.filter((p) => p.hand.length > 0).map((p) => p.id);
    case "event":
      return s.players.filter((p) => p.card && !p.cardUsed && !s.responses[p.id]).map((p) => p.id);
    case "call":
      return s.players.filter((p) => p.id !== leaderOf(s) && !isBlocked(s, p.id) && !s.responses[p.id]).map((p) => p.id);
    case "lunch":
    case "reveal":
      return s.players.filter((p) => !s.responses[p.id]).map((p) => p.id);
    case "result":
      return [];
  }
}

export interface PeekTarget { playerId: PlayerId; hours: Hour[] }

export function peekTargets(s: GameState, viewer: PlayerId): PeekTarget[] {
  if (s.hour === null) return [];
  return s.players
    .filter((p) => p.id !== viewer)
    .map((p) => ({ playerId: p.id, hours: HOURS.filter((h) => h >= s.hour! && h !== p.fixedHour) }))
    .filter((t) => t.hours.length > 0);
}

/** 카드를 지금 쓸 수 없는 이유. 쓸 수 있으면 null */
export function cardProblem(s: GameState, id: PlayerId): string | null {
  const p = findPlayer(s, id);
  if (!p.card || p.cardUsed) return "쓸 수 있는 카드가 없어요.";
  if (s.phase !== "event" || s.hour === null) return "지금은 카드를 쓸 수 없어요.";
  switch (p.card) {
    case "anyone":
      return leaderOf(s) === id ? "선일 때는 쓸 수 없어요." : null;
    case "patience":
    case "comehere":
      return nextHour(s.hour) === null ? "마지막 시간에는 쓸 수 없어요." : null;
    case "phone":
      return p.fixedHour === s.hour ? "고정 약속은 바꿀 수 없어요." : null;
    case "pager":
      return peekTargets(s, id).length === 0 ? "확인할 스틱이 없어요." : null;
    default:
      return null;
  }
}

export function matchPoints(a: Stick, b: Stick, rain = false): number {
  const place = !rain && a.place === b.place;
  const action = a.action === b.action;
  if (place && action) return 3;
  return place ? 2 : action ? 1 : 0;
}

function assignLeaders(s: GameState) {
  const count = new Map(s.players.map((p) => [p.id, 1]));
  for (const p of s.players) s.leaders[p.fixedHour!] = p.id;
  for (const h of HOURS) {
    if (s.leaders[h]) continue;
    let pick = s.players[0].id;
    for (const p of s.players) if (count.get(p.id)! < count.get(pick)!) pick = p.id;
    s.leaders[h] = pick;
    count.set(pick, count.get(pick)! + 1);
  }
}

function startHour(s: GameState, hour: Hour) {
  s.hour = hour;
  s.responses = {};
  s.active = [];
  s.notes = [];
  s.phase = "event";
  // 오전에는 카드가 없으므로 바로 공개로 넘어간다.
  if (waitingFor(s).length === 0) startCall(s);
}

function startCall(s: GameState) {
  s.phase = "call";
  s.responses = {};
  if (waitingFor(s).length === 0) scoreHour(s);
}

function resolveEvents(s: GameState) {
  const hour = s.hour!;
  const used: { p: PlayerState; choice: Extract<EventChoice, { use: true }> }[] = [];
  for (const p of s.players) {
    const r = s.responses[p.id];
    if (r?.kind === "event" && r.choice.use) used.push({ p, choice: r.choice });
  }
  for (const { p, choice } of used) {
    p.cardUsed = true;
    s.active.push({ playerId: p.id, type: p.card!, ...(choice.target ? { target: choice.target } : {}) });
  }
  // 교환을 먼저 끝낸 뒤 확인한다.
  for (const { p } of used) {
    if (p.card !== "phone") continue;
    const fresh = s.bag.shift()!;
    s.bag.push(p.board[hour]!);
    p.board[hour] = fresh;
    s.notes.push({ kind: "swap", viewer: p.id, hour, stick: fresh });
  }
  for (const { p, choice } of used) {
    if (p.card === "pager")
      s.notes.push({ kind: "peek", viewer: p.id, owner: choice.target!, hour: choice.hour!, stick: findPlayer(s, choice.target!).board[choice.hour!]! });
    if (p.card === "comehere") findPlayer(s, choice.target!).blockedHour = nextHour(hour);
    if (p.card === "patience") p.bonusHour = nextHour(hour);
  }
  startCall(s);
}

function scoreHour(s: GameState) {
  const hour = s.hour!;
  const leader = findPlayer(s, leaderOf(s)!);
  const rain = s.active.some((c) => c.type === "rain");
  const stickOf = (p: PlayerState) => p.board[hour]!;
  const gains = new Map<PlayerId, { result: CallResult; match: number; gain: number; placeHit: boolean; reasons: Reason[] }>();
  const same = (a: PlayerState, b: PlayerState) => ({
    place: !rain && stickOf(a).place === stickOf(b).place, action: stickOf(a).action === stickOf(b).action,
  });
  const leaderReasons: Reason[] = [];
  let leaderGain = 0;
  let leaderPlaceHit = false;
  let leaderMatched = false;

  for (const p of s.players) {
    if (p === leader) continue;
    const match = matchPoints(stickOf(leader), stickOf(p), rain);
    if (match > 0) leaderMatched = true;
    const creditLeader = () => {
      leaderGain += match;
      if (match >= 2) leaderPlaceHit = true;
      if (match > 0) leaderReasons.push({ kind: "match", with: p.id, ...same(leader, p), points: match });
    };
    const washed: Reason[] = rain && stickOf(leader).place === stickOf(p).place ? [{ kind: "rain", with: leader.id, points: 0 }] : [];
    if (washed.length) leaderReasons.push({ kind: "rain", with: p.id, points: 0 });
    if (isBlocked(s, p.id)) {
      // 누를 이유가 없는 사람 때문에 선이 손해 보지 않도록 자동 판정한다.
      creditLeader();
      gains.set(p.id, { result: "blocked", match, gain: 0, placeHit: false, reasons: [{ kind: "blocked", card: blockingCard(s, p.id)!, points: 0 }] });
      continue;
    }
    let best = match;
    let partner = leader;
    if (usedNow(s, p.id, "anyone"))
      for (const o of s.players) {
        const points = o === p ? 0 : matchPoints(stickOf(o), stickOf(p), rain);
        if (points > best) [best, partner] = [points, o];
      }
    const r = s.responses[p.id];
    const called = r?.kind === "call" && r.call;
    if (called && best > 0) {
      creditLeader();
      const reasons: Reason[] = [...washed, { kind: "match", with: partner.id, ...same(partner, p), points: best }];
      gains.set(p.id, { result: "hit", match, gain: best, placeHit: best >= 2, reasons });
    } else {
      const reason: Reason = called ? { kind: "wrong", points: -1 }
        : best > 0 ? { kind: "missed", with: partner.id, ...same(partner, p), points: 0 }
        : { kind: "none", points: 0 };
      if (!called && match > 0) leaderReasons.push({ kind: "missed", with: p.id, ...same(leader, p), points: 0 });
      gains.set(p.id, { result: called ? "wrong" : best > 0 ? "missed" : "pass", match, gain: called ? -1 : 0, placeHit: false, reasons: [...washed, reason] });
    }
  }
  const leaderBlock = blockingCard(s, leader.id);
  const leaderBlocked = leaderBlock !== null;
  if (leaderReasons.length === 0) leaderReasons.push({ kind: "none", points: 0 });
  gains.set(leader.id, {
    result: leaderBlocked ? "blocked" : "leader", match: 0,
    gain: leaderBlocked ? 0 : leaderGain, placeHit: !leaderBlocked && leaderPlaceHit,
    reasons: leaderBlock ? [{ kind: "blocked", card: leaderBlock, points: 0 }] : leaderReasons,
  });

  const entries: RoundEntry[] = s.players.map((p) => {
    const g = gains.get(p.id)!;
    let gain = g.gain;
    let reasons = g.reasons;
    const bonus = (card: CardType, points: number) => {
      gain += points;
      reasons = [...reasons, { kind: "card", card, points }];
    };
    if (g.result !== "blocked") {
      const matched = p === leader ? leaderMatched : g.match > 0;
      if (usedNow(s, p.id, "coin") && !matched) {
        // 잘못 눌러 생긴 감점도 이 카드의 1점으로 바뀐다.
        gain = 0;
        reasons = reasons.filter((r) => r.kind === "rain");
        bonus("coin", 1);
      }
      if (usedNow(s, p.id, "famous") && g.placeHit) bonus("famous", 1);
      if (usedNow(s, p.id, "love") && gain > 0) bonus("love", gain);
      if (p.bonusHour === hour && gain > 0) bonus("patience", 2);
    }
    const before = p.score;
    p.score = Math.max(0, before + gain);
    const delta = p.score - before;
    if (delta !== gain) reasons = [...reasons, { kind: "floor", points: delta - gain }];
    return { playerId: p.id, stick: stickOf(p), result: g.result, match: g.match, delta, total: p.score, reasons };
  });
  s.history.push({ hour, leader: leader.id, cards: s.active, entries });
  s.phase = "reveal";
  s.responses = {};
}

function finishReveal(s: GameState) {
  const next = nextHour(s.hour!);
  if (next === null) {
    s.phase = "result";
    s.responses = {};
  } else if (next === 13) {
    for (const p of s.players) p.card = s.eventDeck.shift()!;
    s.phase = "lunch";
    s.responses = {};
  } else startHour(s, next);
}

function run(s: GameState, id: PlayerId, c: Command): string | null {
  const p = s.players.find((x) => x.id === id);
  if (!p) return "참가자가 아니에요.";
  if (!waitingFor(s).includes(id)) return "지금은 할 수 없어요.";

  switch (c.type) {
    case "draw": {
      if (s.phase !== "draw") return "스틱을 뽑는 시간이 아니에요.";
      p.drawn++;
      if (waitingFor(s).length === 0) s.phase = "fix";
      return null;
    }
    case "fix": {
      if (s.phase !== "fix") return "고정 약속을 정하는 시간이 아니에요.";
      if (!HOURS.includes(c.hour)) return "없는 시간이에요.";
      if (s.players.some((x) => x.fixedHour === c.hour)) return "이미 다른 사람이 고른 시간이에요.";
      const i = p.hand.findIndex((x) => x.id === c.stickId);
      if (i < 0) return "내 스틱이 아니에요.";
      p.board[c.hour] = p.hand.splice(i, 1)[0];
      p.fixedHour = c.hour;
      if (++s.fixTurn === s.players.length) {
        assignLeaders(s);
        s.phase = "place";
      }
      return null;
    }
    case "place": {
      if (s.phase !== "place") return "배치하는 시간이 아니에요.";
      const hours = HOURS.filter((h) => h !== p.fixedHour);
      const board: Board = {};
      for (const h of hours) {
        const stick = p.hand.find((x) => x.id === c.board?.[h]);
        if (!stick) return "모든 시간에 스틱을 놓아 주세요.";
        board[h] = stick;
      }
      if (new Set(hours.map((h) => board[h]!.id)).size !== hours.length) return "같은 스틱을 두 번 놓을 수 없어요.";
      p.board = { ...p.board, ...board };
      p.hand = [];
      if (waitingFor(s).length === 0) startHour(s, HOURS[0]);
      return null;
    }
    case "event": {
      if (s.phase !== "event") return "카드를 쓰는 시간이 아니에요.";
      const choice = c.choice;
      if (choice.use) {
        const problem = cardProblem(s, id);
        if (problem) return problem;
        const needs = CARDS[p.card!].needs;
        if (needs !== "none" && !s.players.some((x) => x.id === choice.target && x.id !== id)) return "상대를 골라 주세요.";
        if (needs === "playerHour") {
          const target = peekTargets(s, id).find((t) => t.playerId === choice.target);
          if (!target || !choice.hour || !target.hours.includes(choice.hour)) return "확인할 시간을 골라 주세요.";
        }
        s.responses[id] = {
          kind: "event",
          choice: { use: true, ...(needs !== "none" ? { target: choice.target } : {}), ...(needs === "playerHour" ? { hour: choice.hour } : {}) },
        };
      } else s.responses[id] = { kind: "event", choice: { use: false } };
      if (waitingFor(s).length === 0) resolveEvents(s);
      return null;
    }
    case "call": {
      if (s.phase !== "call") return "지금은 누를 수 없어요.";
      s.responses[id] = { kind: "call", call: c.call === true };
      if (waitingFor(s).length === 0) scoreHour(s);
      return null;
    }
    case "ready": {
      if (s.phase !== "reveal" && s.phase !== "lunch") return "지금은 할 수 없어요.";
      s.responses[id] = { kind: "ready" };
      if (waitingFor(s).length === 0) {
        if (s.phase === "lunch") startHour(s, 13);
        else finishReveal(s);
      }
      return null;
    }
    default:
      return "알 수 없는 행동이에요.";
  }
}

export function applyCommand(state: GameState, id: PlayerId, command: Command): Result {
  const next = structuredClone(state);
  const error = run(next, id, command);
  return error ? { ok: false, error } : { ok: true, state: next };
}

/** 제한 시간이 지났을 때 응답하지 않은 사람을 모두 기본값으로 넘긴다. */
export function applyTimeout(state: GameState): GameState {
  const command: Command | null =
    state.phase === "event" ? { type: "event", choice: { use: false } }
    : state.phase === "call" ? { type: "call", call: false }
    : state.phase === "reveal" || state.phase === "lunch" ? { type: "ready" }
    : null;
  if (!command) return state;
  let s = state;
  for (const id of waitingFor(state)) {
    const r = applyCommand(s, id, command);
    if (r.ok) s = r.state;
  }
  return s;
}

export interface Ranking { playerId: PlayerId; score: number; leads: number; rank: number }

/** 총점 순. 동점이면 선을 적게 맡은 사람이 앞서고, 그래도 같으면 같은 순위다. */
export function ranking(s: Pick<GameState, "leaders"> & { players: { id: PlayerId; score: number }[] }): Ranking[] {
  const list = s.players.map((p) => ({
    playerId: p.id, score: p.score, leads: Object.values(s.leaders).filter((x) => x === p.id).length, rank: 1,
  }));
  list.sort((a, b) => b.score - a.score || a.leads - b.leads);
  list.forEach((r, i) => {
    const prev = list[i - 1];
    r.rank = prev && prev.score === r.score && prev.leads === r.leads ? prev.rank : i + 1;
  });
  return list;
}
