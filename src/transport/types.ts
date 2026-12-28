export type PeerId = string;
export type Unsubscribe = () => void;

/** 폰끼리 메시지를 주고받는 방법. 방장 한 명에 여러 참가자가 붙는다. */
export interface Transport {
  /** 방장이 제한 시간 뒤 응답 없는 사람을 강제로 넘길지. 탭 시험에서는 끈다. */
  readonly strictTimeouts: boolean;
  /** 이미 쓰이는 코드면 CodeTakenError */
  host(code: string): Promise<void>;
  /** 방장의 PeerId. 찾지 못하면 HostNotFoundError */
  join(code: string): Promise<PeerId>;
  send(peer: PeerId, message: unknown): void;
  disconnect(peer: PeerId): void;
  onMessage(cb: (peer: PeerId, message: unknown) => void): Unsubscribe;
  onPeerChange(cb: (peer: PeerId, connected: boolean) => void): Unsubscribe;
  close(): void;
}

export class CodeTakenError extends Error {}
export class HostNotFoundError extends Error {}
