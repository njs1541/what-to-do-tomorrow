import { PeerTransport } from "../transport/peer";
import { TabTransport } from "../transport/tabs";
import { GuestSession } from "./guest";
import { HostSession } from "./host";
import type { SavedGuest, SavedHost, Session } from "./protocol";

const params = new URLSearchParams(location.search);
// 시험판에서는 한 페이지에 화면이 여러 개라 저장 칸을 나눈다.
const slot = params.get("slot") ?? "";
const KEY = `tomorrow:v2:${slot}`;
const KEEP_MS = 3 * 60 * 60 * 1000;

type Saved = SavedHost | SavedGuest;
type Kept = { at: number; data: Saved };

const save = (data: Saved | null) => {
  try {
    if (data) {
      sessionStorage.setItem(KEY, JSON.stringify(data));
      // 탭을 닫았다가 다시 여는 경우를 위해 따로 남긴다.
      if (!slot) localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data } satisfies Kept));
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

/** 새로고침 전에 있던 방이나, 시험판이 지정한 방으로 들어간다. */
export async function resume(): Promise<Session | null> {
  const auto = params.get("auto");
  const code = params.get("code") ?? undefined;
  const name = params.get("name") ?? "친구";
  const saved = read<Saved>(() => sessionStorage);
  if (saved && (!auto || saved.code === code)) return restore(saved);
  if (auto === "host") return hostRoom(name, { code, callSeconds: Number(params.get("call")) || undefined });
  if (auto === "join" && code) return joinRoom(name, code, 15);
  return null;
}

/** 탭을 닫기 전에 있던 방. 최근 것만 돌려준다. */
export function lastRoom(): { code: string; back: () => Session } | null {
  const kept = slot ? null : read<Kept>(() => localStorage);
  if (!kept?.data?.code || Date.now() - kept.at > KEEP_MS) return null;
  return { code: kept.data.code, back: () => restore(kept.data) };
}
