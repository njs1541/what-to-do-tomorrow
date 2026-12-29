import type { Command, GameState, Hour, Mode, Phase, PlayerId } from "../engine/types";
import type { PlayerView } from "../engine/view";

export const PROTOCOL_VERSION = 4;
export const EVENT_SECONDS = 20;
/** 노말은 내 스틱을 열어 볼 시간이 필요해 더 길다. */
export const CALL_SECONDS: Record<Mode, number> = { normal: 10, hard: 5 };
export const NEXT_SECONDS = 30;
/** 통신 지연을 고려해 방장이 더 기다리는 시간 */
export const GRACE_SECONDS = 3;
export const MAX_NAME = 8;

export interface Member {
  id: PlayerId;
  name: string;
  connected: boolean;
  isHost: boolean;
}

/** 한 사람에게 보내는 방 전체 상태 */
export interface RoomView {
  code: string;
  me: PlayerId;
  members: Member[];
  mode: Mode;
  paused: boolean;
  /** 현재 단계 표시. 늦게 도착한 지난 단계의 행동을 가려낸다. */
  stage: string;
  /** 각자의 화면에서 재는 제한 시간. key가 바뀌면 처음부터 다시 잰다. */
  clock: { key: string; seconds: number } | null;
  game: PlayerView | null;
}

export type ClosedReason = "full" | "playing" | "version" | "kicked" | "ended" | "replaced" | "update";

export type ClientMessage =
  | { t: "hello"; v: number; name: string; token?: string }
  | { t: "cmd"; stage: string; command: Command }
  | { t: "leave" };

export type HostMessage =
  | { t: "welcome"; token: string }
  | { t: "room"; room: RoomView }
  | { t: "closed"; reason: ClosedReason }
  | { t: "error"; message: string };

export interface SessionSnapshot {
  status: "connecting" | "joined" | "reconnecting" | "closed";
  room: RoomView | null;
  notice: { id: number; text: string } | null;
  closedText: string | null;
  /** 업데이트 때문에 방이 닫혔으면 참 */
  closedForUpdate?: boolean;
}

/** 화면이 방장과 참가자를 같은 방법으로 다루기 위한 공통 형태 */
export interface Session {
  readonly isHost: boolean;
  subscribe: (cb: () => void) => () => void;
  getSnapshot: () => SessionSnapshot;
  act(command: Command): void;
  leave(): void;
}

export const stageOf = (s: { phase: Phase; hour: Hour | null } | null) => (s ? `${s.phase}:${s.hour ?? ""}` : "lobby");

export interface SavedHost {
  role: "host";
  code: string;
  mode: Mode;
  callSeconds?: number;
  members: { id: PlayerId; name: string; token: string }[];
  game: GameState | null;
}
export interface SavedGuest {
  role: "guest";
  code: string;
  name: string;
  token: string;
  /** 게임이 시작된 방인지 */
  playing: boolean;
}

export function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
export function randomCode(): string {
  return String(100000 + (randomSeed() % 900000));
}
export function cleanName(name: unknown): string {
  return (typeof name === "string" ? name.trim() : "").slice(0, MAX_NAME) || "친구";
}
