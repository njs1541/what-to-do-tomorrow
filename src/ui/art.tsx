import type { ReactNode } from "react";
import type { Action, Place } from "../engine/types";

// art 폴더의 원본을 `npm run art`로 줄인 그림. 없는 그림은 이모지가 대신 나온다.
const files = import.meta.glob<string>("./art/*.webp", { eager: true, query: "?url", import: "default" });
const urls = new Map(Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ""), url]));

export const PLACE_ART: Record<Place, string> = {
  떡볶이집: "place-tteokbokki", 문방구: "place-stationery", 제과점: "place-bakery", 전철역: "place-station", 롤러장: "place-roller",
};
export const ACTION_ART: Record<Action, string> = {
  놀기: "action-play", 만나기: "action-meet", 기다리기: "action-wait", "지각했다!": "action-late",
};

/** 스틱을 뽑거나 공개하는 순간 그림이 늦게 뜨지 않도록 대기실에서 미리 받는다. */
export function preloadArt() {
  for (const url of urls.values()) new Image().src = url;
}

export function Art({ name, className, fallback = null }: { name: string; className: string; fallback?: ReactNode }) {
  const url = urls.get(name);
  return url ? <img src={url} className={className} alt="" /> : fallback;
}
