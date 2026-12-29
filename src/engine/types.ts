export const HOURS = [9, 10, 11, 13, 14, 15, 16, 17] as const;
export type Hour = (typeof HOURS)[number];
export const PLACES = ["떡볶이집", "문방구", "제과점", "전철역", "롤러장"] as const;
export type Place = (typeof PLACES)[number];
export const ACTIONS = ["놀기", "만나기", "기다리기", "지각했다!"] as const;
export type Action = (typeof ACTIONS)[number];

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 4;

export type PlayerId = string;

/** normal: 배치한 내 스틱을 하나씩 다시 볼 수 있다. hard: 모두 외워야 한다. */
export type Mode = "normal" | "hard";

export interface Stick {
  id: number;
  place: Place;
  action: Action;
}

export type CardType =
  | "love" // 012486
  | "anyone" // 아무나 나와라!
  | "coin" // 주머니 속 500원
  | "famous" // 우리 동네 명물
  | "pager" // 삐삐 암호 확인
  | "phone" // 공중전화 줄 서기
  | "patience" // 기다림의 미학
  | "teacher" // 학생주임 떴다!
  | "rain" // 갑작스러운 소나기
  | "comehere"; // 너 일로 와봐!

export type Board = Partial<Record<Hour, Stick>>;

export interface PlayerState {
  id: PlayerId;
  name: string;
  hand: Stick[];
  /** 상자에서 지금까지 뽑은 개수. 뽑지 않은 스틱은 본인에게도 보이지 않는다. */
  drawn: number;
  board: Board;
  fixedHour: Hour | null;
  card: CardType | null;
  cardUsed: boolean;
  score: number;
  /** 이 시간에는 득점할 수 없다 (너 일로 와봐!) */
  blockedHour: Hour | null;
  /** 이 시간에 득점하면 +2점 (기다림의 미학) */
  bonusHour: Hour | null;
}

export type Phase = "draw" | "fix" | "place" | "lunch" | "event" | "call" | "reveal" | "result";

export interface ActiveCard {
  playerId: PlayerId;
  type: CardType;
  target?: PlayerId;
}

export type EventChoice = { use: false } | { use: true; target?: PlayerId; hour?: Hour };
export type Response = { kind: "event"; choice: EventChoice } | { kind: "call"; call: boolean } | { kind: "ready" };

/** 카드로 알게 된, 한 사람에게만 보이는 정보 */
export type SecretNote =
  | { kind: "peek"; viewer: PlayerId; owner: PlayerId; hour: Hour; stick: Stick }
  | { kind: "swap"; viewer: PlayerId; hour: Hour; stick: Stick };

export type CallResult = "hit" | "wrong" | "missed" | "pass" | "blocked" | "leader";

/** 점수가 그렇게 나온 이유. 한 사람의 points를 모두 더하면 이번 시간의 점수 변화와 같다. */
export type Reason =
  /** 일치해서 득점. 선에게는 성공한 사람마다 하나씩 생긴다. */
  | { kind: "match"; with: PlayerId; place: boolean; action: boolean; points: number }
  /** 일치했지만 누르지 않았다. 선에게는 누르지 않은 상대가 with로 들어간다. */
  | { kind: "missed"; with: PlayerId; place: boolean; action: boolean; points: 0 }
  | { kind: "wrong"; points: -1 }
  | { kind: "none"; points: 0 }
  | { kind: "blocked"; card: CardType; points: 0 }
  /** 소나기 때문에 with와의 장소 일치가 무효가 됐다. */
  | { kind: "rain"; with: PlayerId; points: 0 }
  | { kind: "card"; card: CardType; points: number }
  /** 총점이 0점이라 감점되지 않았다. */
  | { kind: "floor"; points: number };

export interface RoundEntry {
  playerId: PlayerId;
  stick: Stick;
  result: CallResult;
  /** 선의 스틱과 실제로 일치한 점수 */
  match: number;
  delta: number;
  total: number;
  reasons: Reason[];
}

export interface RoundResult {
  hour: Hour;
  leader: PlayerId;
  cards: ActiveCard[];
  entries: RoundEntry[];
}

export interface GameState {
  mode: Mode;
  phase: Phase;
  hour: Hour | null;
  fixOrder: PlayerId[];
  fixTurn: number;
  leaders: Partial<Record<Hour, PlayerId>>;
  players: PlayerState[];
  bag: Stick[];
  eventDeck: CardType[];
  responses: Record<PlayerId, Response>;
  active: ActiveCard[];
  notes: SecretNote[];
  history: RoundResult[];
}

export type Command =
  | { type: "draw" }
  | { type: "fix"; stickId: number; hour: Hour }
  | { type: "place"; board: Partial<Record<Hour, number>> }
  | { type: "event"; choice: EventChoice }
  | { type: "call"; call: boolean }
  | { type: "ready" };

export type Result = { ok: true; state: GameState } | { ok: false; error: string };
