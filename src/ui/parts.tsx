import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Action, Hour, Place, Stick } from "../engine/types";
import { ACTION_ART, Art, PLACE_ART } from "./art";

export const PLACE_ICON: Record<Place, string> = { 떡볶이집: "🍢", 문방구: "✏️", 제과점: "🍞", 전철역: "🚇", 롤러장: "🕺" };
export const ACTION_ICON: Record<Action, string> = { 놀기: "🎵", 만나기: "🤝", 기다리기: "⏳", "지각했다!": "💦" };
const PLACE_CLASS: Record<Place, string> = { 떡볶이집: "p1", 문방구: "p2", 제과점: "p3", 전철역: "p4", 롤러장: "p5" };

export const hourText = (h: Hour) => `${h}시`;

export function StickFace({ stick, big }: { stick: Stick; big?: boolean }) {
  if (!big)
    return (
      <span className={`stick ${PLACE_CLASS[stick.place]}`}>
        <Art name={PLACE_ART[stick.place]} className="thumb" fallback={<i className="thumb" aria-hidden>{PLACE_ICON[stick.place]}</i>} />
        <span className="place">{stick.place}</span>
        <span className="action">{stick.action}</span>
      </span>
    );
  return (
    <span className={`stick big ${PLACE_CLASS[stick.place]}`}>
      <Art name={PLACE_ART[stick.place]} className="stickart" fallback={<i className="stickart" aria-hidden>{PLACE_ICON[stick.place]}</i>} />
      <span className="place">{stick.place}</span>
      <span className="action"><Art name={ACTION_ART[stick.action]} className="actionart" fallback={<i aria-hidden>{ACTION_ICON[stick.action]}</i>} />{stick.action}</span>
    </span>
  );
}

/** 화면이 보이는 동안에만 줄어드는 제한 시간 */
export function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    let last = performance.now();
    let remain = seconds;
    const timer = setInterval(() => {
      const now = performance.now();
      if (!document.hidden) remain -= (now - last) / 1000;
      last = now;
      setLeft(Math.max(0, remain));
      if (remain <= 0) {
        clearInterval(timer);
        end.current();
      }
    }, 100);
    return () => clearInterval(timer);
  }, [seconds]);
  return (
    <div className={`countdown ${left <= 2 ? "hurry" : ""}`} role="timer" aria-label={`${Math.ceil(left)}초 남음`}>
      <div style={{ width: `${(left / seconds) * 100}%` }} />
      <b>{Math.ceil(left)}</b>
    </div>
  );
}

/** 방 코드나 안내를 적는 문방구 가격표 */
export function Tag({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tag">
      <small>{label}</small>
      <div>{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet">
        <h2>{title}</h2>
        {children}
        <button className="primary" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
