import { Peer, type DataConnection } from "peerjs";
import { CodeTakenError, HostNotFoundError, type PeerId, type Transport, type Unsubscribe } from "./types";

type Packet = { k: "ping" } | { k: "msg"; body: unknown };

interface Link {
  conn: DataConnection;
  lastSeen: number;
}

const PREFIX = "what-to-do-tomorrow-";
const OPEN_MS = 15000;
const PING_MS = 2500;
/** 이 시간 동안 아무 소식이 없으면 끊긴 것으로 본다. */
const SILENT_MS = 10000;
/** 마지막 메시지가 전달된 뒤에 닫기 위한 여유 */
const FLUSH_MS = 500;
const MAX_LINKS = 12;

/**
 * 인터넷으로 서로 다른 기기를 잇는 통신.
 * PeerJS 공개 서버가 방 코드로 서로를 찾아 주고, 이후에는 기기끼리 직접 주고받는다.
 */
export class PeerTransport implements Transport {
  readonly strictTimeouts = true;
  private peer: Peer | null = null;
  private code: string | null = null;
  private closed = false;
  private links = new Map<PeerId, Link>();
  private messageCbs = new Set<(peer: PeerId, message: unknown) => void>();
  private peerCbs = new Set<(peer: PeerId, connected: boolean) => void>();
  private lastTick = Date.now();
  private timer = setInterval(() => this.tick(), PING_MS);

  constructor() {
    window.addEventListener("pagehide", this.leavePage);
    document.addEventListener("visibilitychange", this.wake);
    window.addEventListener("online", this.wake);
  }

  async host(code: string) {
    await this.openPeer(PREFIX + code);
    this.code = code;
  }

  async join(code: string): Promise<PeerId> {
    if (!this.peer || this.peer.destroyed || this.peer.disconnected) await this.openPeer();
    const peer = this.peer!;
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: "json" });
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer);
        peer.off("error", onError);
        if (error) {
          conn.close();
          reject(error);
        } else resolve();
      };
      const onError = (e: { type: string }) => finish(e.type === "peer-unavailable" ? new HostNotFoundError() : new Error(e.type));
      const timer = setTimeout(() => finish(new Error("timeout")), OPEN_MS);
      peer.on("error", onError);
      conn.once("open", () => finish());
      conn.once("error", (e) => finish(e));
    });
    this.attach(conn);
    return conn.connectionId;
  }

  send(peer: PeerId, message: unknown) {
    const link = this.links.get(peer);
    if (link) this.write(link, { k: "msg", body: message });
  }

  disconnect(peer: PeerId) {
    const link = this.links.get(peer);
    if (!link) return;
    this.links.delete(peer);
    setTimeout(() => link.conn.close(), FLUSH_MS);
    this.peerCbs.forEach((cb) => cb(peer, false));
  }

  onMessage(cb: (peer: PeerId, message: unknown) => void): Unsubscribe {
    this.messageCbs.add(cb);
    return () => this.messageCbs.delete(cb);
  }

  onPeerChange(cb: (peer: PeerId, connected: boolean) => void): Unsubscribe {
    this.peerCbs.add(cb);
    return () => this.peerCbs.delete(cb);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.links.clear();
    this.messageCbs.clear();
    this.peerCbs.clear();
    window.removeEventListener("pagehide", this.leavePage);
    document.removeEventListener("visibilitychange", this.wake);
    window.removeEventListener("online", this.wake);
    const peer = this.peer;
    setTimeout(() => peer?.destroy(), FLUSH_MS);
  }

  private leavePage = () => this.peer?.destroy();
  private wake = () => {
    if (!document.hidden) this.tick();
  };

  private async openPeer(id?: string) {
    this.peer?.destroy();
    const peer = id ? new Peer(id) : new Peer();
    this.peer = peer;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error("timeout")), OPEN_MS);
      const fail = (error: Error) => {
        clearTimeout(timer);
        peer.destroy();
        reject(error);
      };
      peer.once("open", () => {
        clearTimeout(timer);
        resolve();
      });
      peer.once("error", (e) => fail(e.type === "unavailable-id" ? new CodeTakenError() : e));
    });
    if (this.closed) return peer.destroy();
    // 이후의 오류는 연결 확인(tick)이 처리한다.
    peer.on("error", () => {});
    if (id)
      peer.on("connection", (conn) => {
        if (this.links.size >= MAX_LINKS) return conn.close();
        conn.once("open", () => this.attach(conn));
      });
  }

  private attach(conn: DataConnection) {
    const id = conn.connectionId;
    const link: Link = { conn, lastSeen: Date.now() };
    this.links.set(id, link);
    conn.on("data", (data) => {
      if (this.links.get(id) !== link) return;
      link.lastSeen = Date.now();
      const packet = data as Packet | null;
      if (packet?.k === "msg") this.messageCbs.forEach((cb) => cb(id, packet.body));
    });
    conn.on("close", () => this.disconnect(id));
    conn.on("error", () => this.disconnect(id));
    this.peerCbs.forEach((cb) => cb(id, true));
  }

  private write(link: Link, packet: Packet) {
    try {
      if (link.conn.open) link.conn.send(packet);
    } catch {
      this.disconnect(link.conn.connectionId);
    }
  }

  private tick() {
    if (this.closed) return;
    const now = Date.now();
    // 화면이 꺼져 이 기기가 멈춰 있었다면, 그동안의 침묵을 상대 탓으로 보지 않는다.
    const slept = now - this.lastTick > PING_MS * 2;
    this.lastTick = now;
    for (const [id, link] of [...this.links]) {
      if (slept) link.lastSeen = now;
      if (now - link.lastSeen > SILENT_MS) this.disconnect(id);
      else this.write(link, { k: "ping" });
    }
    // 방장은 중계 서버와 끊기면 다시 등록해야 참가자가 돌아올 수 있다.
    if (!this.code || !this.peer) return;
    if (this.peer.destroyed) {
      const code = this.code;
      this.code = null; // 다시 여는 동안 중복 시도를 막는다.
      void this.host(code).catch(() => (this.code = code));
    } else if (this.peer.disconnected) {
      try {
        this.peer.reconnect();
      } catch {
        // 다음 확인 때 다시 시도한다.
      }
    }
  }
}
