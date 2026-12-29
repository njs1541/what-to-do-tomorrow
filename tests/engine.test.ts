import { describe, expect, it } from "vitest";
import { CARDS } from "../src/engine/cards";
import { allSticks, applyCommand, createGame, cardProblem, matchPoints, peekTargets, ranking, waitingFor } from "../src/engine/game";
import { HOURS, type CardType, type Command, type GameState, type Hour, type Stick } from "../src/engine/types";
import { viewFor } from "../src/engine/view";

const people = (n: number) => ["a", "b", "c", "d"].slice(0, n).map((id) => ({ id, name: id }));
const S = (place: Stick["place"], action: Stick["action"], id = 99): Stick => ({ id, place, action });
const base = S("떡볶이집", "놀기");
const exact = S("떡볶이집", "놀기");
const place = S("떡볶이집", "만나기");
const action = S("문방구", "놀기");
const none = S("문방구", "만나기");

function must(s: GameState, id: string, c: Command): GameState {
  const r = applyCommand(s, id, c);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** a가 선인 13시 카드 단계. sticks는 a, b, c, d 순서 */
function setup(sticks: Stick[], cards: (CardType | null)[] = [], hour: Hour = 13): GameState {
  const s = createGame(people(sticks.length), 1);
  s.players.forEach((p, i) => {
    p.hand = [];
    for (const h of HOURS) p.board[h] = none;
    p.board[hour] = sticks[i];
    p.fixedHour = HOURS[i];
    p.card = cards[i] ?? null;
    p.score = 10;
  });
  for (const h of HOURS) s.leaders[h] = "a";
  s.hour = hour;
  s.phase = cards.some(Boolean) ? "event" : "call";
  return s;
}
const use = (s: GameState, id: string, extra: object = {}) => must(s, id, { type: "event", choice: { use: true, ...extra } });
const calls = (s: GameState, c: Record<string, boolean>) => {
  for (const [id, call] of Object.entries(c)) s = must(s, id, { type: "call", call });
  return s;
};
const deltas = (s: GameState) => s.history.at(-1)!.entries.map((e) => e.delta);

describe("구성품", () => {
  it("스틱 40개, 카드 20장", () => {
    expect(allSticks()).toHaveLength(40);
    expect(Object.values(CARDS).reduce((n, c) => n + c.count, 0)).toBe(20);
  });
  it("일치 점수", () => {
    expect([exact, place, action, none].map((x) => matchPoints(base, x))).toEqual([3, 2, 0, 0]);
  });
});

describe("통했다!", () => {
  it("맞으면 본인과 선이 득점, 틀리면 -1, 안 누르면 0", () => {
    const s = calls(setup([base, exact, none, place]), { b: true, c: true, d: false });
    expect(deltas(s)).toEqual([3, 3, -1, 0]);
    expect(s.history[0].entries.map((e) => e.result)).toEqual(["leader", "hit", "wrong", "missed"]);
  });
  it("총점은 0 아래로 내려가지 않는다", () => {
    const s = setup([base, none, none]);
    s.players[1].score = 0;
    expect(calls(s, { b: true, c: false }).players[1].score).toBe(0);
  });
  it("선은 누를 수 없고, 두 번 누를 수 없다", () => {
    const s = setup([base, none, none]);
    expect(applyCommand(s, "a", { type: "call", call: true }).ok).toBe(false);
    expect(applyCommand(calls(s, { b: true }), "b", { type: "call", call: false }).ok).toBe(false);
  });
});

describe("점수 이유", () => {
  const why = (s: GameState, id: string) => s.history.at(-1)!.entries.find((e) => e.playerId === id)!.reasons;
  it("일치한 상대와 내용, 놓친 것과 착각한 것을 알려 준다", () => {
    const s = calls(setup([base, exact, none, place]), { b: true, c: true, d: false });
    expect(why(s, "a")).toEqual([
      { kind: "match", with: "b", action: true, points: 3 },
      { kind: "missed", with: "d", action: false, points: 0 },
    ]);
    expect(why(s, "b")).toEqual([{ kind: "match", with: "a", action: true, points: 3 }]);
    expect(why(s, "c")).toEqual([{ kind: "wrong", points: -1 }]);
    expect(why(s, "d")).toEqual([{ kind: "missed", with: "a", action: false, points: 0 }]);
  });
  it("행동만 같으면 득점이 없고, 누르면 감점된다", () => {
    const s = calls(setup([base, action, action]), { b: true, c: false });
    expect(deltas(s)).toEqual([0, -1, 0]);
    expect(why(s, "b")).toEqual([{ kind: "apart", with: "a", points: 0 }, { kind: "wrong", points: -1 }]);
    expect(why(s, "c")).toEqual([{ kind: "apart", with: "a", points: 0 }, { kind: "none", points: 0 }]);
  });
  it("0점에서는 감점되지 않은 이유가 붙는다", () => {
    const s = setup([base, none, none]);
    s.players[1].score = 0;
    expect(why(calls(s, { b: true, c: false }), "b")).toEqual([{ kind: "wrong", points: -1 }, { kind: "floor", points: 1 }]);
  });
  it("카드로 바뀐 점수도 나눠서 보여 준다", () => {
    expect(why(calls(use(setup([base, exact, none], [null, "love"]), "b"), { b: true, c: false }), "b")[1]).toEqual({ kind: "card", card: "love", points: 3 });
    expect(why(calls(use(setup([base, none, none], [null, "coin"]), "b"), { b: true, c: false }), "b")).toEqual([{ kind: "card", card: "coin", points: 1 }]);
    expect(why(calls(use(setup([base, none, S("문방구", "만나기")], [null, "anyone"]), "b"), { b: true, c: false }), "b"))
      .toEqual([{ kind: "match", with: "c", action: true, points: 3 }]);
    expect(why(use(setup([base, exact, none], [null, null, "teacher"]), "c"), "b")).toEqual([{ kind: "blocked", card: "teacher", points: 0 }]);
    expect(why(use(setup([base, exact, none], [null, null, "rain"]), "c"), "a")).toEqual([{ kind: "blocked", card: "rain", points: 0 }]);
  });
});

describe("이벤트 카드", () => {
  it("012486: 득점 2배, 감점은 그대로", () => {
    expect(deltas(calls(use(setup([base, exact, none], [null, "love"]), "b"), { b: true, c: false }))).toEqual([3, 6, 0]);
    expect(deltas(calls(use(setup([base, none, none], [null, "love"]), "b"), { b: true, c: false }))).toEqual([0, -1, 0]);
    expect(deltas(calls(use(setup([base, exact, place], ["love"]), "a"), { b: true, c: true }))).toEqual([10, 3, 2]);
  });
  it("아무나 나와라!: 선이 아닌 사람과 맞으면 본인만 득점", () => {
    const s = setup([base, S("제과점", "만나기"), S("제과점", "만나기")], [null, "anyone"]);
    expect(deltas(calls(use(s, "b"), { b: true, c: false }))).toEqual([0, 3, 0]);
    expect(cardProblem(setup([base, none, none], ["anyone"]), "a")).toMatch("선일 때");
  });
  it("500원: 일치하지 않으면 1점, 잘못 눌러도 1점", () => {
    for (const b of [true, false])
      expect(deltas(calls(use(setup([base, none, none], [null, "coin"]), "b"), { b, c: false }))).toEqual([0, 1, 0]);
    expect(deltas(calls(use(setup([base, exact, none], [null, "coin"]), "b"), { b: false, c: false }))).toEqual([0, 0, 0]);
    expect(deltas(calls(use(setup([base, none, none], ["coin"]), "a"), { b: false, c: false }))).toEqual([1, 0, 0]);
  });
  it("우리 동네 명물: 장소가 맞아야 +1, 선도 한 번만", () => {
    expect(deltas(calls(use(setup([base, place, none], [null, "famous"]), "b"), { b: true, c: false }))).toEqual([2, 3, 0]);
    expect(deltas(calls(use(setup([base, action, none], [null, "famous"]), "b"), { b: true, c: false }))).toEqual([0, -1, 0]);
    expect(deltas(calls(use(setup([base, place, place], ["famous"]), "a"), { b: true, c: true }))).toEqual([5, 2, 2]);
  });
  it("소나기: 선도, 점수 카드를 쓴 사람도 득점하지 못하고 누르는 단계를 건너뛴다", () => {
    let s = setup([base, exact, place, none], ["rain", "love", "famous", "coin"]);
    for (const id of ["a", "b", "c", "d"]) s = use(s, id);
    expect(s.phase).toBe("reveal");
    expect(deltas(s)).toEqual([0, 0, 0, 0]);
  });
  it("학생주임: 선만 자동 판정으로 득점", () => {
    const s = use(setup([base, exact, place], [null, "teacher"]), "b");
    expect(s.phase).toBe("reveal");
    expect(deltas(s)).toEqual([5, 0, 0]);
  });
  it("너 일로 와봐!: 다음 시간 득점 불가", () => {
    let s = setup([base, none, none], [null, "comehere"], 14);
    s.players.forEach((p) => (p.board[15] = exact));
    s = calls(use(s, "b", { target: "c" }), { b: false, c: false });
    for (const id of ["a", "b", "c"]) s = must(s, id, { type: "ready" });
    expect(s.hour).toBe(15);
    expect(waitingFor(s)).toEqual(["b"]);
    expect(deltas(calls(s, { b: true }))).toEqual([6, 3, 0]);
  });
  it("너 일로 와봐!: 선이 막히면 선만 0점", () => {
    const s = setup([base, exact, none]);
    s.players[0].blockedHour = 13;
    expect(deltas(calls(s, { b: true, c: false }))).toEqual([0, 3, 0]);
  });
  it("기다림의 미학: 이번엔 0점, 다음 득점에 +2", () => {
    let s = setup([base, exact, none], [null, "patience"], 14);
    s.players.forEach((p) => (p.board[15] = exact));
    s = calls(use(s, "b"), { c: false });
    expect(deltas(s)).toEqual([3, 0, 0]);
    for (const id of ["a", "b", "c"]) s = must(s, id, { type: "ready" });
    expect(deltas(calls(s, { b: true, c: false }))).toEqual([3, 5, 0]);
  });
  it("17시에는 다음 시간 카드를 쓸 수 없다", () => {
    for (const c of ["patience", "comehere"] as const)
      expect(cardProblem(setup([base, none, none], [null, c], 17), "b")).toMatch("마지막");
  });
  it("공중전화: 새 스틱으로 바꾸고 본인만 본다. 확인은 교환 뒤에 한다", () => {
    let s = setup([base, none, none], [null, "phone", "pager"]);
    s.players[1].fixedHour = 9;
    const fresh = s.bag[0];
    s = use(use(s, "b"), "c", { target: "b", hour: 13 });
    expect(s.players[1].board[13]).toEqual(fresh);
    expect(s.bag.at(-1)).toEqual(none);
    expect(viewFor(s, "b").notes).toMatchObject([{ kind: "swap", stick: fresh }]);
    expect(viewFor(s, "c").notes).toMatchObject([{ kind: "peek", owner: "b", stick: fresh }]);
    expect(viewFor(s, "a").notes).toEqual([]);
  });
  it("삐삐: 고정 약속과 지난 시간은 고를 수 없다", () => {
    const s = setup([base, none, none], [null, "pager"], 14);
    s.players[0].fixedHour = 15;
    expect(peekTargets(s, "b")[0].hours).toEqual([14, 16, 17]);
    for (const hour of [15, 13] as Hour[])
      expect(applyCommand(s, "b", { type: "event", choice: { use: true, target: "a", hour } }).ok).toBe(false);
    expect(applyCommand(s, "b", { type: "event", choice: { use: true, target: "b", hour: 16 } }).ok).toBe(false);
  });
});

describe("뽑기와 모드", () => {
  it("뽑은 스틱만 보이고, 모두 8개를 뽑아야 넘어간다", () => {
    let s = createGame(people(3), 5);
    expect(viewFor(s, "a").hand).toEqual([]);
    for (let i = 1; i <= 8; i++) {
      s = must(s, "a", { type: "draw" });
      expect(viewFor(s, "a").hand).toHaveLength(i);
    }
    expect(applyCommand(s, "a", { type: "draw" }).ok).toBe(false);
    expect(viewFor(s, "b").players[0].drawn).toBe(8);
    for (let i = 0; i < 8; i++) s = must(must(s, "b", { type: "draw" }), "c", { type: "draw" });
    expect(s.phase).toBe("fix");
  });
  it("노말은 내 일정을 다시 볼 수 있고, 하드는 볼 수 없다", () => {
    const s = setup([base, none, none]);
    expect(viewFor(s, "a").myBoard).toEqual(s.players[0].board);
    expect(viewFor({ ...s, mode: "hard" }, "a").myBoard).toBeNull();
  });
});

describe("순위", () => {
  it("동점이면 선을 적게 맡은 사람이 앞선다", () => {
    const leaders = { 9: "a", 10: "a", 11: "b", 13: "c", 14: "c" } as GameState["leaders"];
    const r = ranking({ leaders, players: [{ id: "a", score: 5 }, { id: "b", score: 5 }, { id: "c", score: 5 }] });
    expect(r.map((x) => [x.playerId, x.rank])).toEqual([["b", 1], ["a", 2], ["c", 2]]);
  });
});
