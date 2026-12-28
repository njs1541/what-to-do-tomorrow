import { cardProblem, findPlayer, isBlocked, leaderOf, peekTargets, waitingFor, type PeekTarget } from "./game";
import type { ActiveCard, Board, CardType, GameState, Hour, Mode, Phase, PlayerId, RoundResult, SecretNote, Stick } from "./types";

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  score: number;
  fixed: { hour: Hour; stick: Stick } | null;
  drawn: number;
  hasCard: boolean;
  blocked: boolean;
}

/** 한 사람에게 보여도 되는 정보만 담는다. 비공개 정보는 여기에 넣지 않는다. */
export interface PlayerView {
  me: PlayerId;
  mode: Mode;
  phase: Phase;
  hour: Hour | null;
  leader: PlayerId | null;
  leaders: Partial<Record<Hour, PlayerId>>;
  leaderStick: Stick | null;
  players: PublicPlayer[];
  waiting: PlayerId[];
  /** 배치하기 전의 내 스틱. 상자에서 뽑은 것만 들어 있다. */
  hand: Stick[];
  /** 노말 모드에서 배치를 마친 내 일정. 하드 모드에서는 보내지 않는다. */
  myBoard: Board | null;
  card: CardType | null;
  cardUsed: boolean;
  cardProblem: string | null;
  peekTargets: PeekTarget[];
  active: ActiveCard[];
  notes: SecretNote[];
  history: RoundResult[];
}

export function viewFor(s: GameState, me: PlayerId): PlayerView {
  const mine = findPlayer(s, me);
  const leader = leaderOf(s);
  const open = s.phase === "call" || s.phase === "reveal";
  const choosing = s.phase === "event" && mine.card === "pager" && !mine.cardUsed;
  return {
    me,
    mode: s.mode,
    phase: s.phase,
    hour: s.hour,
    leader,
    leaders: s.leaders,
    leaderStick: open && leader && s.hour ? findPlayer(s, leader).board[s.hour]! : null,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      fixed: p.fixedHour ? { hour: p.fixedHour, stick: p.board[p.fixedHour]! } : null,
      drawn: p.drawn,
      hasCard: p.card !== null && !p.cardUsed,
      blocked: s.hour !== null && s.phase !== "lunch" && s.phase !== "result" && isBlocked(s, p.id),
    })),
    waiting: waitingFor(s),
    hand: s.phase === "draw" ? mine.hand.slice(0, mine.drawn) : mine.hand,
    myBoard: s.mode === "normal" && mine.hand.length === 0 ? mine.board : null,
    card: mine.card,
    cardUsed: mine.cardUsed,
    cardProblem: s.phase === "event" ? cardProblem(s, me) : null,
    peekTargets: choosing ? peekTargets(s, me) : [],
    active: s.active,
    notes: s.notes.filter((n) => n.viewer === me),
    history: s.history,
  };
}
