import { expect } from "vitest";
import { applyCommand, applyTimeout, cardProblem, createGame, peekTargets, waitingFor } from "../src/engine/game";
import { HOURS, type Command, type GameState } from "../src/engine/types";
import { viewFor } from "../src/engine/view";

const people = (n: number) => ["a", "b", "c", "d"].slice(0, n).map((id) => ({ id, name: id }));
function must(s: GameState, id: string, c: Command): GameState {
  const r = applyCommand(s, id, c);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** 수십만 번 부르는 검사라 expect 대신 가볍게 확인한다. */
function check(ok: boolean, message: () => string) {
  if (!ok) throw new Error(message());
}

/** 아직 공개되면 안 되는 스틱이 화면 정보에 들어 있는지 검사한다. */
function checkSecrets(s: GameState) {
  for (const me of s.players) {
    const v = viewFor(s, me.id);
    const allowed = new Set<number>([
      ...(s.phase === "draw" ? me.hand.slice(0, me.drawn) : me.hand).map((x) => x.id),
      ...(s.mode === "normal" ? Object.values(me.board).map((x) => x.id) : []),
      ...s.players.flatMap((p) => (p.fixedHour ? [p.board[p.fixedHour]!.id] : [])),
      ...s.history.flatMap((h) => h.entries.map((e) => e.stick.id)),
      ...s.notes.filter((n) => n.viewer === me.id).map((n) => n.stick.id),
    ]);
    if (s.hour && (s.phase === "call" || s.phase === "reveal")) allowed.add(s.players.find((p) => p.id === s.leaders[s.hour!])!.board[s.hour]!.id);
    const seen = [...JSON.stringify(v).matchAll(/"id":(\d+),"place"/g)].map((m) => Number(m[1]));
    for (const id of seen) check(allowed.has(id), () => `${me.id}에게 스틱 ${id} 노출 (${s.phase})`);
    for (const key of ["bag", "eventDeck", "responses", "board"]) check(!(key in v), () => `${key} 노출`);
  }
}

export function playRandomGames(n: number) {
    const seen = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      let k = seed * 7919 + 1;
      const pick = (m: number) => (k = (k * 48271) % 2147483647) % m;
      let s = createGame(people(n), seed, seed % 2 ? "hard" : "normal");
      for (let step = 0; s.phase !== "result"; step++) {
        check(step < 250, () => `seed ${seed}: 끝나지 않음`);
        checkSecrets(s);
        const id = waitingFor(s)[pick(waitingFor(s).length)];
        const p = s.players.find((x) => x.id === id)!;
        if (s.phase === "draw") s = must(s, id, { type: "draw" });
        else if (s.phase === "fix") {
          const free = HOURS.filter((h) => !s.players.some((x) => x.fixedHour === h));
          s = must(s, id, { type: "fix", stickId: p.hand[pick(8)].id, hour: free[pick(free.length)] });
        } else if (s.phase === "place") {
          const hours = HOURS.filter((h) => h !== p.fixedHour);
          s = must(s, id, { type: "place", board: Object.fromEntries(hours.map((h, i) => [h, p.hand[i].id])) });
        } else if (s.phase === "event") {
          if (cardProblem(s, id) || pick(2)) s = must(s, id, { type: "event", choice: { use: false } });
          else {
            seen.add(p.card!);
            const t = peekTargets(s, id)[0];
            const other = s.players.find((x) => x.id !== id)!.id;
            s = must(s, id, { type: "event", choice: { use: true, ...(p.card === "pager" ? { target: t.playerId, hour: t.hours[0] } : { target: other }) } });
          }
        } else if (s.phase === "call") s = must(s, id, { type: "call", call: pick(2) === 0 });
        else s = pick(5) ? must(s, id, { type: "ready" }) : applyTimeout(s);
        const ids = [...s.bag, ...s.players.flatMap((x) => [...x.hand, ...Object.values(x.board)])].map((x) => x.id);
        check(ids.length === 40 && new Set(ids).size === 40, () => `seed ${seed}: 스틱 분실 또는 중복`);
      }
      expect(s.history.map((h) => h.hour)).toEqual([...HOURS]);
      for (const h of s.history)
        for (const e of h.entries) {
          const why = () => `seed ${seed} ${h.hour}시 ${e.playerId}: ${JSON.stringify(e)}`;
          check(e.reasons.length > 0, why);
          check(e.reasons.reduce((sum, r) => sum + r.points, 0) === e.delta, why);
        }
      const leads = s.players.map((p) => Object.values(s.leaders).filter((x) => x === p.id).length).sort();
      expect(leads).toEqual(n === 4 ? [2, 2, 2, 2] : [2, 3, 3]);
      for (const p of s.players) expect(s.leaders[p.fixedHour!]).toBe(p.id);
    }
    expect(seen.size).toBe(10);
}
