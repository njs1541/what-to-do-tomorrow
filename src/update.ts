import history from "./versions.json";

export const HISTORY: { version: string; date: string; changes: string[] }[] = history;
export const VERSION = HISTORY[0].version;

/** 배포 때 scripts/site.mjs가 사이트 맨 위에 만드는 파일. 개발 서버에는 없다. */
export interface SiteStatus {
  version: string;
  updating: { version: string; until: number } | null;
  /** 하던 게임을 마칠 수 있게 old/버전/ 에 남겨 둔 이전 버전 */
  old: string[];
}

// 이전 버전 화면(old/버전/)에서도 사이트 맨 위를 가리킨다.
const ROOT = location.origin + location.pathname.replace(/(old\/[^/]+\/)?[^/]*$/, "");
const TRIED = "tomorrow:tried";

/** 알 수 없으면 null. 확인이 안 된다고 게임을 막지는 않는다. */
export async function fetchStatus(): Promise<SiteStatus | null> {
  try {
    const r = await fetch(`${ROOT}status.json?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    const s = (await r.json()) as SiteStatus;
    return r.ok && typeof s.version === "string" ? s : null;
  } catch {
    return null;
  }
}

/** updating: 올리는 중, new: 이 화면보다 새로운 버전이 올라와 있음 */
export function updateState(s: SiteStatus | null): "updating" | "new" | null {
  if (!s) return null;
  // 배포가 실패해도 기한이 지나면 저절로 풀린다.
  if (s.updating && s.updating.until > Date.now()) return "updating";
  return s.version === VERSION ? null : "new";
}

function go(path: string, version: string) {
  const q = new URLSearchParams(location.search);
  q.set("v", version); // 브라우저에 남은 예전 화면이 열리지 않게 주소를 바꾼다.
  location.replace(`${ROOT}${path}?${q}`);
}

export const openNew = (version: string) => go("", version);

/** 새 버전으로 한 번만 저절로 옮긴다. 그래도 예전 화면이면 false. */
export function openNewOnce(version: string): boolean {
  try {
    if (sessionStorage.getItem(TRIED) === version) return false;
    sessionStorage.setItem(TRIED, version);
  } catch {
    return false;
  }
  openNew(version);
  return true;
}

/** 하던 게임의 버전이 남아 있으면 그 화면으로 옮긴다. */
export async function openOld(version: string): Promise<boolean> {
  const s = await fetchStatus();
  if (s?.version === version) openNew(version);
  else if (s?.old.includes(version)) go(`old/${version}/`, version);
  else return false;
  return true;
}

export function cleanAddress() {
  const url = new URL(location.href);
  if (!url.searchParams.has("v")) return;
  url.searchParams.delete("v");
  window.history.replaceState(null, "", url);
}
