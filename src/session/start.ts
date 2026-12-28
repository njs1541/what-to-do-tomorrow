import { TabTransport } from "../transport/tabs";
import { GuestSession } from "./guest";
import { HostSession } from "./host";
import type { SavedGuest, SavedHost, Session } from "./protocol";

// 시험판에서는 한 페이지에 화면이 여러 개라 저장 칸을 나눈다.
const params = new URLSearchParams(location.search);
const KEY = `tomorrow:v2:${params.get("slot") ?? ""}`;

type Saved = SavedHost | SavedGuest;
const save = (data: Saved | null) => {
  if (data) sessionStorage.setItem(KEY, JSON.stringify(data));
  else sessionStorage.removeItem(KEY);
};
function load(): Saved | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}

// 웹 공개 단계에서 PeerJS 통신으로 바꿀 곳
const makeTransport = () => new TabTransport();

export async function hostRoom(name: string, options: { code?: string; callSeconds?: number } = {}): Promise<HostSession> {
  const s = new HostSession(makeTransport(), { name, save, ...options });
  await s.open();
  return s;
}

export function joinRoom(name: string, code: string, tries?: number): GuestSession {
  const s = new GuestSession(makeTransport(), { name, code, tries, save });
  void s.open();
  return s;
}

/** 새로고침 전에 있던 방이나, 시험판이 지정한 방으로 들어간다. */
export async function resume(): Promise<Session | null> {
  const auto = params.get("auto");
  const code = params.get("code") ?? undefined;
  const name = params.get("name") ?? "친구";
  const saved = load();
  if (saved && (!auto || saved.code === code)) {
    if (saved.role === "guest") {
      const s = new GuestSession(makeTransport(), { ...saved, save });
      void s.open();
      return s;
    }
    const s = new HostSession(makeTransport(), { name: "", saved, save });
    try {
      await s.open();
      return s;
    } catch {
      save(null);
      return null;
    }
  }
  if (auto === "host") return hostRoom(name, { code, callSeconds: Number(params.get("call")) || undefined });
  if (auto === "join" && code) return joinRoom(name, code, 15);
  return null;
}
