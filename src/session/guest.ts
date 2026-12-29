import type { Command } from "../engine/types";
import { HostNotFoundError, type PeerId, type Transport } from "../transport/types";
import {
  PROTOCOL_VERSION, cleanName,
  type ClientMessage, type ClosedReason, type HostMessage, type SavedGuest, type Session, type SessionSnapshot,
} from "./protocol";

const CLOSED_TEXT: Record<ClosedReason, string | null> = {
  full: "방이 가득 찼어요.",
  playing: "이미 게임이 시작된 방이에요.",
  version: "앱 버전이 달라요. 새로고침한 뒤 다시 들어와 주세요.",
  kicked: "방장이 방에서 내보냈어요.",
  ended: "방장이 방을 닫았어요.",
  replaced: "다른 화면에서 같은 자리로 들어왔어요.",
  update: null, // 문구 대신 안내 화면이 나온다.
};
const RETRY_MS = 1000;

export interface GuestOptions {
  name: string;
  code: string;
  token?: string;
  playing?: boolean;
  /** 처음 접속할 때 방을 못 찾으면 다시 시도할 횟수 */
  tries?: number;
  save?: (data: SavedGuest | null) => void;
}

export class GuestSession implements Session {
  readonly isHost = false;
  private host: PeerId | null = null;
  private token?: string;
  private closed = false;
  private playing: boolean;
  private listeners = new Set<() => void>();
  private snapshot: SessionSnapshot = { status: "connecting", room: null, notice: null, closedText: null };

  constructor(private transport: Transport, private options: GuestOptions) {
    this.token = options.token;
    this.playing = options.playing ?? false;
    transport.onMessage((peer, message) => {
      if (peer === this.host) this.receive(message as HostMessage);
    });
    transport.onPeerChange((peer, connected) => {
      if (connected || peer !== this.host || this.closed) return;
      this.host = null;
      this.set({ status: "reconnecting" });
      void this.connect(Infinity);
    });
  }

  async open() {
    // 저장된 자리로 돌아가는 경우에는 방장이 돌아올 때까지 계속 찾는다.
    if (this.token) this.set({ status: "reconnecting" });
    await this.connect(this.token ? Infinity : (this.options.tries ?? 3));
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  };
  getSnapshot = () => this.snapshot;

  act(command: Command) {
    const stage = this.snapshot.room?.stage;
    if (this.host && stage) this.post({ t: "cmd", stage, command });
  }

  leave() {
    if (this.host) this.post({ t: "leave" });
    this.end(null);
  }

  private async connect(tries: number) {
    let found = false;
    for (let i = 0; i < tries && !this.closed; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, RETRY_MS));
      if (this.closed) return;
      try {
        const host = await this.transport.join(this.options.code);
        if (this.closed) return;
        this.host = host;
        this.post({ t: "hello", v: PROTOCOL_VERSION, name: cleanName(this.options.name), token: this.token });
        return;
      } catch (e) {
        // 방은 있는데 연결이 안 되는 경우를 구분해 안내한다.
        found = !(e instanceof HostNotFoundError);
      }
    }
    this.end(found ? "연결하지 못했어요. 와이파이나 모바일 데이터로 바꿔서 다시 시도해 주세요." : "방을 찾지 못했어요. 코드를 확인해 주세요.");
  }

  private receive(msg: HostMessage) {
    if (msg.t === "welcome") {
      this.token = msg.token;
      this.keep(this.playing);
    } else if (msg.t === "room") {
      const playing = !!msg.room.game;
      if (playing !== this.playing) this.keep(playing);
      this.set({ status: "joined", room: msg.room });
    }
    else if (msg.t === "error") this.set({ notice: { id: (this.snapshot.notice?.id ?? 0) + 1, text: msg.message } });
    else if (msg.t === "closed") {
      if (msg.reason === "update") this.set({ closedForUpdate: true });
      this.end(CLOSED_TEXT[msg.reason], msg.reason === "replaced");
    }
  }

  private keep(playing: boolean) {
    this.playing = playing;
    if (this.token) this.options.save?.({ role: "guest", code: this.options.code, name: this.options.name, token: this.token, playing });
  }

  private end(text: string | null, keepSaved = false) {
    if (this.closed) return;
    this.closed = true;
    if (!keepSaved) this.options.save?.(null);
    this.transport.close();
    this.set({ status: "closed", closedText: text });
  }

  private set(patch: Partial<SessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((cb) => cb());
  }

  private post(message: ClientMessage) {
    if (this.host) this.transport.send(this.host, message);
  }
}
