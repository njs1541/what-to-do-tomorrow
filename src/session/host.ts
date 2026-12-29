import { applyCommand, applyTimeout, createGame } from "../engine/game";
import { MAX_PLAYERS, MIN_PLAYERS, type Command, type GameState, type Mode, type PlayerId } from "../engine/types";
import { viewFor } from "../engine/view";
import { CodeTakenError, type PeerId, type Transport } from "../transport/types";
import {
  CALL_SECONDS, EVENT_SECONDS, GRACE_SECONDS, NEXT_SECONDS, PROTOCOL_VERSION, cleanName, randomCode, randomSeed, randomToken, stageOf,
  type ClientMessage, type ClosedReason, type HostMessage, type RoomView, type SavedHost, type Session, type SessionSnapshot,
} from "./protocol";

interface HostMember {
  id: PlayerId;
  name: string;
  token: string;
  /** 방장 자신은 항상 null */
  peer: PeerId | null;
}

const HOST_ID = "p1";

export interface HostOptions {
  name: string;
  code?: string;
  callSeconds?: number;
  saved?: SavedHost;
  save?: (data: SavedHost | null) => void;
}

/** 방장 기기에서 방과 게임을 진행한다. 전체 상태는 이 안에만 있다. */
export class HostSession implements Session {
  readonly isHost = true;
  private code = "";
  private members: HostMember[];
  private game: GameState | null;
  private mode: Mode;
  /** 시험용으로 고정한 "통했다!" 시간 */
  private callSeconds?: number;
  /** 재접속 후 제한 시간을 다시 재기 위한 번호 */
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerKey: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: SessionSnapshot = { status: "connecting", room: null, notice: null, closedText: null };

  constructor(private transport: Transport, private options: HostOptions) {
    const saved = options.saved;
    this.members = saved
      ? saved.members.map((m) => ({ ...m, peer: null }))
      : [{ id: HOST_ID, name: cleanName(options.name), token: randomToken(), peer: null }];
    this.game = saved?.game ?? null;
    // 대기실에서 복구하면 참가자는 새로 들어온다.
    if (!this.game) this.members = this.members.filter((m) => m.id === HOST_ID);
    this.mode = saved?.mode ?? "normal";
    this.callSeconds = saved?.callSeconds ?? options.callSeconds;
    transport.onMessage((peer, message) => this.receive(peer, message as ClientMessage));
    transport.onPeerChange((peer, connected) => {
      if (!connected) this.lost(peer);
    });
  }

  async open() {
    const wanted = this.options.saved?.code ?? this.options.code;
    for (let i = 0; ; i++) {
      const code = wanted ?? randomCode();
      try {
        await this.transport.host(code);
        this.code = code;
        break;
      } catch (e) {
        if (!(e instanceof CodeTakenError) || wanted || i >= 5) throw e;
      }
    }
    if (this.snapshot.status === "closed") return this.transport.close();
    this.update();
  }

  /** 새로고침한 방장이 같은 코드로 방을 다시 연다. 이전 연결이 정리될 때까지 잠시 걸릴 수 있다. */
  async reopen(tries = 30, waitMs = 2000) {
    for (let i = 0; i < tries && this.snapshot.status === "connecting"; i++) {
      try {
        return await this.open();
      } catch {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    if (this.snapshot.status === "connecting") this.close("방을 다시 열지 못했어요. 새 방을 만들어 주세요.");
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  getSnapshot = () => this.snapshot;

  act(command: Command) {
    this.command(HOST_ID, stageOf(this.game), command, (text) => this.notice(text));
  }

  start() {
    if (this.game && this.game.phase !== "result") return;
    if (this.members.length < MIN_PLAYERS) return this.notice("3명부터 시작할 수 있어요.");
    this.game = createGame(this.members.map((m) => ({ id: m.id, name: m.name })), randomSeed(), this.mode);
    this.update();
  }

  setMode(mode: Mode) {
    if (this.game) return;
    this.mode = mode;
    this.update();
  }

  /** 게임을 끝내고 연결된 사람들과 대기실로 돌아간다. */
  backToLobby() {
    this.game = null;
    this.members = this.members.filter((m) => m.id === HOST_ID || m.peer);
    this.update();
  }

  kick(id: PlayerId) {
    const m = this.members.find((x) => x.id === id);
    if (!m || m.id === HOST_ID || this.game) return;
    this.members = this.members.filter((x) => x !== m);
    if (m.peer) this.refuse(m.peer, "kicked");
    this.update();
  }

  leave() {
    this.close(null);
  }

  /** 업데이트가 시작되면 대기실을 닫는다. 진행 중인 게임은 건드리지 않는다. */
  closeForUpdate() {
    if (this.game || this.snapshot.status === "closed") return;
    this.snapshot = { ...this.snapshot, closedForUpdate: true };
    this.close(null, "update");
  }

  private close(text: string | null, reason: ClosedReason = "ended") {
    for (const m of this.members) if (m.peer) this.post(m.peer, { t: "closed", reason });
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.options.save?.(null);
    this.transport.close();
    this.snapshot = { ...this.snapshot, status: "closed", closedText: text };
    this.listeners.forEach((cb) => cb());
  }

  private receive(peer: PeerId, msg: ClientMessage) {
    const member = this.members.find((m) => m.peer === peer);
    if (msg?.t === "hello") {
      if (!member) this.hello(peer, msg);
    } else if (!member) return;
    else if (msg?.t === "cmd" && msg.command) {
      this.command(member.id, msg.stage, msg.command, (message) => this.post(peer, { t: "error", message }));
    } else if (msg?.t === "leave") this.transport.disconnect(peer);
  }

  private hello(peer: PeerId, msg: Extract<ClientMessage, { t: "hello" }>) {
    if (msg.v !== PROTOCOL_VERSION) return this.refuse(peer, "version");
    const back = msg.token ? this.members.find((m) => m.id !== HOST_ID && m.token === msg.token) : undefined;
    if (back) {
      const old = back.peer;
      back.peer = peer;
      if (old) this.refuse(old, "replaced");
      this.epoch++;
      this.post(peer, { t: "welcome", token: back.token });
      return this.update();
    }
    if (this.game) return this.refuse(peer, "playing");
    if (this.members.length >= MAX_PLAYERS) return this.refuse(peer, "full");

    const wanted = cleanName(msg.name);
    let name = wanted;
    for (let n = 2; this.members.some((m) => m.name === name); n++) name = `${wanted}${n}`;
    let n = 2;
    while (this.members.some((m) => m.id === `p${n}`)) n++;
    const member: HostMember = { id: `p${n}`, name, token: randomToken(), peer };
    this.members.push(member);
    this.post(peer, { t: "welcome", token: member.token });
    this.update();
  }

  private lost(peer: PeerId) {
    const m = this.members.find((x) => x.peer === peer);
    if (!m) return;
    m.peer = null;
    if (!this.game) this.members = this.members.filter((x) => x !== m);
    this.update();
  }

  private command(id: PlayerId, stage: string, command: Command, fail: (text: string) => void) {
    // 늦게 도착한 지난 단계의 행동은 조용히 버린다.
    if (!this.game || stage !== stageOf(this.game)) return;
    if (this.paused) return fail("모두 다시 접속하면 이어서 할 수 있어요.");
    let r;
    try {
      r = applyCommand(this.game, id, command);
    } catch {
      // 인터넷에서 온 잘못된 형식의 행동이 진행을 멈추지 않게 한다.
      return fail("알 수 없는 행동이에요.");
    }
    if (!r.ok) return fail(r.error);
    this.game = r.state;
    this.update();
  }

  private get paused() {
    return !!this.game && this.game.phase !== "result" && this.members.some((m) => m.id !== HOST_ID && !m.peer);
  }

  private clock(): RoomView["clock"] {
    const g = this.game;
    if (!g || this.paused) return null;
    const seconds = g.phase === "event" ? EVENT_SECONDS : g.phase === "call" ? (this.callSeconds ?? CALL_SECONDS[g.mode]) : g.phase === "reveal" || g.phase === "lunch" ? NEXT_SECONDS : 0;
    return seconds ? { key: `${stageOf(g)}#${this.epoch}`, seconds } : null;
  }

  private viewOf(id: PlayerId): RoomView {
    return {
      code: this.code,
      me: id,
      members: this.members.map((m) => ({ id: m.id, name: m.name, isHost: m.id === HOST_ID, connected: m.id === HOST_ID || !!m.peer })),
      mode: this.mode,
      paused: this.paused,
      stage: stageOf(this.game),
      clock: this.clock(),
      game: this.game && viewFor(this.game, id),
    };
  }

  private update() {
    this.schedule();
    this.options.save?.({
      role: "host", code: this.code, mode: this.mode, callSeconds: this.callSeconds, game: this.game,
      members: this.members.map(({ id, name, token }) => ({ id, name, token })),
    });
    this.snapshot = { ...this.snapshot, status: "joined", room: this.viewOf(HOST_ID) };
    for (const m of this.members) if (m.peer) this.post(m.peer, { t: "room", room: this.viewOf(m.id) });
    this.listeners.forEach((cb) => cb());
  }

  private schedule() {
    const clock = this.transport.strictTimeouts ? this.clock() : null;
    if ((clock?.key ?? null) === this.timerKey) return;
    if (this.timer) clearTimeout(this.timer);
    this.timerKey = clock?.key ?? null;
    this.timer = clock
      ? setTimeout(() => {
          if (!this.game) return;
          this.game = applyTimeout(this.game);
          this.update();
        }, (clock.seconds + GRACE_SECONDS) * 1000)
      : null;
  }

  private notice(text: string) {
    this.snapshot = { ...this.snapshot, notice: { id: (this.snapshot.notice?.id ?? 0) + 1, text } };
    this.listeners.forEach((cb) => cb());
  }

  private refuse(peer: PeerId, reason: ClosedReason) {
    this.post(peer, { t: "closed", reason });
    this.transport.disconnect(peer);
  }

  private post(peer: PeerId, message: HostMessage) {
    this.transport.send(peer, message);
  }
}
