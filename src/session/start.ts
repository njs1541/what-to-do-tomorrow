import { PeerTransport } from "../transport/peer";
import { TabTransport } from "../transport/tabs";
import { GuestSession } from "./guest";
import { HostSession } from "./host";
import { VERSION, openOld } from "../update";
import type { SavedGuest, SavedHost, Session } from "./protocol";

const params = new URLSearchParams(location.search);
// 시험판에서는 한 페이지에 화면이 여러 개라 저장 칸을 나눈다.
const slot = params.get("slot") ?? "";
const KEY = `tomorrow:room:${slot}`;
const KEEP_MS = 3 * 60 * 60 * 1000;

type Saved = SavedHost | SavedGuest;
type Kept = { at: number; version: string; data: Saved };
const playing = (d: Saved) => (d.role === "host" ? !!d.game : d.playing);

const save = (data: Saved | null) => {
  try {
    if (data) {
      const kept = JSON.stringify({ at: Date.now(), version: VERSION, data } satisfies Kept);
      sessionStorage.setItem(KEY, kept);
      // 탭을 닫았다가 다시 여는 경우를 위해 따로 남긴다.
      if (!slot) localStorage.setItem(KEY, kept);
    } else {
      sessionStorage.removeItem(KEY);
      if (!slot) localStorage.removeItem(KEY);
    }
  } catch {
    // 저장이 막힌 브라우저에서는 복귀 기능만 빠진다.
  }
};
function read<T>(storage: () => Storage): T | null {
  try {
    return JSON.parse(storage().getItem(KEY) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** 시험판은 탭끼리, 실제 화면은 인터넷으로 연결한다. */
const makeTransport = () => (slot && !params.has("net") ? new TabTransport() : new PeerTransport());

export async function hostRoom(name: string, options: { code?: string; callSeconds?: number } = {}): Promise<HostSession> {
  const s = new HostSession(makeTransport(), { name, save, ...options });
  try {
    await s.open();
  } catch (e) {
    s.leave();
    throw e;
  }
  return s;
}

export function joinRoom(name: string, code: string, tries?: number): GuestSession {
  const s = new GuestSession(makeTransport(), { name, code, tries, save });
  void s.open();
  return s;
}

function restore(saved: Saved): Session {
  if (saved.role === "guest") {
    const s = new GuestSession(makeTransport(), { ...saved, save });
    void s.open();
    return s;
  }
  const s = new HostSession(makeTransport(), { name: "", saved, save });
  void s.reopen();
  return s;
}

/** 저장된 방으로 돌아간다. 다른 버전에서 하던 게임이면 그 버전의 화면으로 옮긴다. */
async function back(kept: Kept): Promise<Session | null> {
  if (kept.version === VERSION) return restore(kept.data);
  if (!playing(kept.data)) return null;
  // 옮겨 간 화면이 이어받을 수 있게 이 탭에 남긴다.
  sessionStorage.setItem(KEY, JSON.stringify(kept));
  if (await openOld(kept.version)) return new Promise(() => {}); // 곧 화면이 바뀐다.
  sessionStorage.removeItem(KEY);
  return null;
}

/** 새로고침 전에 있던 방이나, 시험판이 지정한 방으로 들어간다. */
export async function resume(): Promise<Session | null> {
  const auto = params.get("auto");
  const code = params.get("code") ?? undefined;
  const name = params.get("name") ?? "친구";
  const kept = read<Kept>(() => sessionStorage);
  if (kept?.data && (!auto || kept.data.code === code)) {
    const session = await back(kept);
    if (session || !auto) return session;
  }
  if (auto === "host") return hostRoom(name, { code, callSeconds: Number(params.get("call")) || undefined });
  if (auto === "join" && code) return joinRoom(name, code, 15);
  return null;
}

/** 탭을 닫기 전에 있던 방. 최근 것만 돌려준다. */
export function lastRoom(): { code: string; playing: boolean; back: () => Promise<Session | null> } | null {
  const kept = slot ? null : read<Kept>(() => localStorage);
  if (!kept?.data?.code || Date.now() - kept.at > KEEP_MS) return null;
  if (kept.version !== VERSION && !playing(kept.data)) return null;
  return { code: kept.data.code, playing: playing(kept.data), back: () => back(kept) };
}
