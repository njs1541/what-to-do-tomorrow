import { afterEach, describe, expect, it, vi } from "vitest";
import { HOURS } from "../src/engine/types";
import { GuestSession } from "../src/session/guest";
import { HostSession } from "../src/session/host";
import type { SavedGuest, SavedHost, Session } from "../src/session/protocol";
import { TabTransport } from "../src/transport/tabs";

const open: Session[] = [];
afterEach(() => open.splice(0).forEach((s) => s.leave()));

const room = (s: Session) => s.getSnapshot().room!;
const game = (s: Session) => room(s).game!;
const until = (f: () => boolean) => vi.waitFor(() => { if (!f()) throw new Error("아직"); }, { timeout: 4000, interval: 5 });

async function makeRoom(guests: number) {
  const store: { host: SavedHost | null; guests: (SavedGuest | null)[] } = { host: null, guests: [] };
  const hostTransport = new TabTransport();
  const host = new HostSession(hostTransport, { name: "방장", save: (d) => (store.host = d) });
  open.push(host);
  await host.open();
  const code = room(host).code;
  const list: { s: GuestSession; t: TabTransport }[] = [];
  for (let i = 0; i < guests; i++) {
    const t = new TabTransport();
    const s = new GuestSession(t, { name: "친구", code, tries: 1, save: (d) => (store.guests[i] = d) });
    open.push(s);
    await s.open();
    await until(() => s.getSnapshot().status !== "connecting");
    list.push({ s, t });
  }
  return { host, hostTransport, code, guests: list, store };
}

function step(all: Session[]) {
  const waiting = game(all[0]).waiting;
  const s = all.find((x) => room(x).me === waiting[0])!;
  const g = game(s);
  if (g.phase === "draw") s.act({ type: "draw" });
  else if (g.phase === "fix") {
    const hour = HOURS.find((h) => !g.players.some((p) => p.fixed?.hour === h))!;
    s.act({ type: "fix", stickId: g.hand[0].id, hour });
  } else if (g.phase === "place") {
    const mine = g.players.find((p) => p.id === g.me)!.fixed!.hour;
    s.act({ type: "place", board: Object.fromEntries(HOURS.filter((h) => h !== mine).map((h, i) => [h, g.hand[i].id])) });
  } else if (g.phase === "event") s.act({ type: "event", choice: { use: false } });
  else if (g.phase === "call") s.act({ type: "call", call: true });
  else s.act({ type: "ready" });
}

/** 모두의 화면이 같은 단계가 될 때까지 기다리며 진행한다. */
async function play(all: Session[], stop: () => boolean) {
  for (let i = 0; i < 200 && !stop(); i++) {
    const before = JSON.stringify([room(all[0]).stage, game(all[0]).waiting, game(all[0]).players]);
    step(all);
    await until(() => JSON.stringify([room(all[0]).stage, game(all[0]).waiting, game(all[0]).players]) !== before);
    await until(() => all.every((s) => room(s).stage === room(all[0]).stage && game(s).waiting.join() === game(all[0]).waiting.join()));
  }
  expect(stop()).toBe(true);
}

describe("방", () => {
  it("코드로 들어오고, 이름이 겹치면 번호를 붙이고, 5번째는 거절한다", async () => {
    const { host, guests, code } = await makeRoom(4);
    expect(code).toMatch(/^\d{6}$/);
    expect(room(host).members.map((m) => m.name)).toEqual(["방장", "친구", "친구2", "친구3"]);
    expect(guests[3].s.getSnapshot()).toMatchObject({ status: "closed", closedText: "방이 가득 찼어요." });
  });
  it("없는 코드는 찾지 못했다고 알린다", async () => {
    const s = new GuestSession(new TabTransport(), { name: "a", code: "111111", tries: 1 });
    await s.open();
    expect(s.getSnapshot().closedText).toMatch("찾지 못했어요");
  });
  it("3명보다 적으면 시작할 수 없고, 내보내면 자리가 빈다", async () => {
    const { host, guests } = await makeRoom(2);
    host.kick("p2");
    await until(() => guests[0].s.getSnapshot().status === "closed");
    expect(room(host).members).toHaveLength(2);
    host.start();
    expect(room(host).game).toBeNull();
    expect(host.getSnapshot().notice?.text).toMatch("3명부터");
  });
});

describe("같은 자리", () => {
  it("다른 화면에서 같은 자리로 들어오면 이전 화면은 닫힌다", async () => {
    const { host, guests, code, store } = await makeRoom(2);
    const token = store.guests[0]!.token;
    const again = new GuestSession(new TabTransport(), { name: "친구", code, token });
    open.push(again);
    await again.open();
    await until(() => guests[0].s.getSnapshot().status === "closed" && again.getSnapshot().status === "joined");
    expect(guests[0].s.getSnapshot().closedText).toMatch("다른 화면");
    expect(store.guests[0]).not.toBeNull();
    expect(room(host).members).toHaveLength(3);
  });
});

describe("게임 진행", () => {
  it("4명이 끝까지 하면 모두의 점수가 같고, 다시 할 수 있다", async () => {
    const { host, guests } = await makeRoom(3);
    host.start();
    const all = [host, ...guests.map((g) => g.s)];
    await until(() => all.every((s) => room(s).game));
    await play(all, () => game(host).phase === "result");
    await until(() => all.every((s) => game(s).phase === "result"));
    for (const s of all) expect(game(s).players.map((p) => p.score)).toEqual(game(host).players.map((p) => p.score));
    host.backToLobby();
    await until(() => all.every((s) => room(s).game === null));
    expect(room(host).members).toHaveLength(4);
  });

  it("참가자가 끊기면 멈추고, 새로고침해도 자기 자리로 돌아온다", async () => {
    const { host, guests, code, store } = await makeRoom(2);
    host.start();
    const all: Session[] = [host, guests[0].s, guests[1].s];
    await until(() => all.every((s) => room(s).game));
    await play(all, () => game(host).phase === "call");
    const token = store.guests[0]!.token;
    guests[0].t.close(); // 탭이 닫힌 상황
    await until(() => room(host).paused);
    host.act({ type: "call", call: true });
    expect(host.getSnapshot().notice?.text ?? "").toMatch(/다시 접속/);

    const stranger = new GuestSession(new TabTransport(), { name: "x", code, tries: 1 });
    await stranger.open();
    await until(() => stranger.getSnapshot().status === "closed");
    expect(stranger.getSnapshot().closedText).toMatch("이미 게임이 시작");

    const back = new GuestSession(new TabTransport(), { name: "친구", code, token });
    open.push(back);
    await back.open();
    await until(() => !room(host).paused && back.getSnapshot().status === "joined");
    expect(room(back).me).toBe("p2");
    all[1] = back;
    await play(all, () => game(host).phase === "result");
  });

  it("방장이 새로고침해도 이어진다", async () => {
    const { host, hostTransport, guests, store } = await makeRoom(2);
    host.start();
    const all: Session[] = [host, guests[0].s, guests[1].s];
    await until(() => all.every((s) => room(s).game));
    await play(all, () => game(host).phase === "place");
    const saved = structuredClone(store.host!);
    hostTransport.close();
    await until(() => guests.every((g) => g.s.getSnapshot().status === "reconnecting"));
    const host2 = new HostSession(new TabTransport(), { name: "", saved });
    open.push(host2);
    await host2.reopen(5, 50);
    expect(room(host2).paused).toBe(true);
    await until(() => !room(host2).paused && guests.every((g) => g.s.getSnapshot().status === "joined"));
    all[0] = host2;
    await play(all, () => game(host2).phase === "result");
  });

  it("지난 단계의 늦은 행동은 무시한다", async () => {
    const { host, guests } = await makeRoom(2);
    host.start();
    const all: Session[] = [host, guests[0].s, guests[1].s];
    await until(() => all.every((s) => room(s).game));
    await play(all, () => game(host).phase === "call");
    const before = JSON.stringify(game(host));
    const g = guests[0].s as unknown as { post(m: unknown): void };
    g.post({ t: "cmd", stage: "place:", command: { type: "call", call: true } });
    g.post(null);
    g.post({ t: "cmd" });
    for (const command of [{ type: "event" }, { type: "place", board: null }, { type: "toString" }, 7]) g.post({ t: "cmd", stage: room(host).stage, command });
    await new Promise((r) => setTimeout(r, 50));
    expect(JSON.stringify(game(host))).toBe(before);
  });

  it("엄격한 통신에서는 응답 없는 사람을 시간이 지나면 넘긴다", async () => {
    const t = new TabTransport();
    Object.defineProperty(t, "strictTimeouts", { value: true });
    const host = new HostSession(t, { name: "방장", callSeconds: -2.9 }); // 여유 3초와 합쳐 0.1초
    open.push(host);
    await host.open();
    const all: Session[] = [host];
    for (let i = 0; i < 2; i++) {
      const s = new GuestSession(new TabTransport(), { name: "친구", code: room(host).code, tries: 1 });
      open.push(s);
      await s.open();
      all.push(s);
    }
    await until(() => room(host).members.length === 3);
    host.start();
    await until(() => all.every((s) => s.getSnapshot().room?.game));
    await play(all, () => game(host).phase === "call");
    await until(() => game(host).phase === "reveal");
    expect(game(host).history[0].entries.filter((e) => e.result === "missed" || e.result === "pass")).toHaveLength(2);
  });

  it("업데이트가 시작되면 대기실은 닫고, 하던 게임은 그대로 둔다", async () => {
    const lobby = await makeRoom(1);
    lobby.host.closeForUpdate();
    await until(() => lobby.guests[0].s.getSnapshot().status === "closed");
    for (const s of [lobby.host, lobby.guests[0].s]) expect(s.getSnapshot()).toMatchObject({ status: "closed", closedForUpdate: true, closedText: null });
    expect([lobby.store.host, lobby.store.guests[0]]).toEqual([null, null]);

    const { host, guests, store } = await makeRoom(2);
    expect(store.guests[0]!.playing).toBe(false);
    host.start();
    const all: Session[] = [host, guests[0].s, guests[1].s];
    await until(() => all.every((s) => room(s).game));
    expect(store.guests[0]!.playing).toBe(true);
    host.closeForUpdate();
    await play(all, () => game(host).phase === "result");
    host.backToLobby();
    await until(() => store.guests[0]!.playing === false);
    host.closeForUpdate();
    await until(() => all.every((s) => s.getSnapshot().closedForUpdate));
  });
});
