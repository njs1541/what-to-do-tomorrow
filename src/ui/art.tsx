import type { ReactNode } from "react";
import type { Action, Place } from "../engine/types";

// art 폴더에 약속된 이름으로 그림을 넣으면 자동으로 쓰인다. 없으면 기본 그림이 나온다.
const files = import.meta.glob<string>("../../art/*.{png,jpg,jpeg,webp}", { eager: true, query: "?url", import: "default" });
const urls = new Map(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]));

export const PLACE_ART: Record<Place, string> = {
  떡볶이집: "place-tteokbokki", 문방구: "place-stationery", 제과점: "place-bakery", 전철역: "place-station", 롤러장: "place-roller",
};
export const ACTION_ART: Record<Action, string> = {
  놀기: "action-play", 만나기: "action-meet", 기다리기: "action-wait", "지각했다!": "action-late",
};

export function Art({ name, className, fallback = null }: { name: string; className: string; fallback?: ReactNode }) {
  const url = urls.get(name);
  return url ? <img src={url} className={className} alt="" /> : fallback;
}
