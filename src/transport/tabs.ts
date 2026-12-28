import { CodeTakenError, HostNotFoundError, type PeerId, type Transport, type Unsubscribe } from "./types";

interface Packet {
  from: PeerId;
  to: PeerId | null;
  kind: "find" | "here" | "bye" | "data";
  /** 참가하려는 것인지, 코드가 쓰이는지 확인만 하는 것인지 */
  joining?: boolean;
  body?: unknown;
}

const ANSWER_MS = 300;

/** 같은 브라우저의 탭끼리 연결하는 시험용 통신 */
export class TabTransport implements Transport {
  readonly strictTimeouts = false;
  private readonly id: PeerId = Math.random().toString(36).slice(2);
  private channel: BroadcastChannel | null = null;
  private hosting = false;
  private peers = new Set<PeerId>();
  private onHere: ((peer: PeerId) => void) | null = null;
  private messageCbs = new Set<(peer: PeerId, message: unknown) => void>();
  private peerCbs = new Set<(peer: PeerId, connected: boolean) => void>();

  constructor() {
    if (typeof window !== "undefined") window.addEventListener("pagehide", this.leaveAll);
  }

  async host(code: string) {
    this.open(code);
    if (await this.find(false)) {
      this.closeChannel();
      throw new CodeTakenError();
    }
    this.hosting = true;
  }

  async join(code: string) {
    this.open(code);
    const host = await this.find(true);
    if (!host) {
      this.closeChannel();
      throw new HostNotFoundError();
    }
    this.peers.add(host);
    this.peerCbs.forEach((cb) => cb(host, true));
    return host;
  }

  send(peer: PeerId, message: unknown) {
    if (this.peers.has(peer)) this.post({ to: peer, kind: "data", body: message });
  }

  disconnect(peer: PeerId) {
    if (!this.peers.delete(peer)) return;
    this.post({ to: peer, kind: "bye" });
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
    this.leaveAll();
    this.closeChannel();
    this.messageCbs.clear();
    this.peerCbs.clear();
    if (typeof window !== "undefined") window.removeEventListener("pagehide", this.leaveAll);
  }

  private leaveAll = () => {
    for (const peer of this.peers) this.post({ to: peer, kind: "bye" });
    this.peers.clear();
  };

  private open(code: string) {
    this.closeChannel();
    this.channel = new BroadcastChannel(`tomorrow-${code}`);
    this.channel.onmessage = (e: MessageEvent<Packet>) => this.receive(e.data);
  }

  private closeChannel() {
    this.channel?.close();
    this.channel = null;
    this.hosting = false;
  }

  private post(p: Omit<Packet, "from">) {
    this.channel?.postMessage({ ...p, from: this.id });
  }

  private find(joining: boolean): Promise<PeerId | null> {
    return new Promise((resolve) => {
      const done = (peer: PeerId | null) => {
        clearTimeout(timer);
        this.onHere = null;
        resolve(peer);
      };
      const timer = setTimeout(() => done(null), ANSWER_MS);
      this.onHere = done;
      this.post({ to: null, kind: "find", joining });
    });
  }

  private receive(p: Packet) {
    if (p.to !== null && p.to !== this.id) return;
    if (p.kind === "find" && this.hosting) {
      if (p.joining) this.peers.add(p.from);
      this.post({ to: p.from, kind: "here" });
      if (p.joining) this.peerCbs.forEach((cb) => cb(p.from, true));
    } else if (p.kind === "here") {
      this.onHere?.(p.from);
    } else if (p.kind === "bye") {
      if (this.peers.delete(p.from)) this.peerCbs.forEach((cb) => cb(p.from, false));
    } else if (p.kind === "data" && this.peers.has(p.from)) {
      this.messageCbs.forEach((cb) => cb(p.from, p.body));
    }
  }
}
