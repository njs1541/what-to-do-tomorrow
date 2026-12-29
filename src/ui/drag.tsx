import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { HOURS, type Hour, type Stick } from "../engine/types";
import { StickFace } from "./parts";

export type DropTarget = Hour | "tray" | null;

const START_PX = 6; // 이만큼 움직여야 끌기로 본다. 그 전에는 그냥 누른 것이다.
const EDGE_PX = 56;
const EDGE_WAIT_MS = 200;

/** 손가락 아래의 시간 칸(data-hour)이나 스틱 상자(.tray)를 찾는다. */
function targetAt(x: number, y: number): DropTarget {
  const el = document.elementFromPoint(x, y);
  if (el?.closest(".tray")) return "tray";
  const hour = Number(el?.closest<HTMLElement>("[data-hour]")?.dataset.hour);
  return HOURS.find((h) => h === hour) ?? null;
}

/** 스틱을 손이나 마우스로 끌어 옮긴다. 누르기만 했을 때는 원래의 클릭이 그대로 동작한다. */
export function useStickDrag(onDrop: (stick: Stick, to: DropTarget) => void) {
  const [drag, setDrag] = useState<{ stick: Stick; x: number; y: number; over: DropTarget } | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const stop = useRef<(() => void) | null>(null);
  const moved = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const grab = (stick: Stick, e: ReactPointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    stop.current?.();
    moved.current = false;
    const id = e.pointerId;
    const from = { x: e.clientX, y: e.clientY };
    let at = from;
    let frame = 0;
    let edgeSince = 0;

    const show = () => setDrag({ stick, ...at, over: targetAt(at.x, at.y) });
    // 화면 끝에 잠시 머물면 시간표를 밀어 올리거나 내린다.
    const scroll = (now: number) => {
      const bottom = document.querySelector(".tray")?.getBoundingClientRect().top ?? innerHeight;
      const step = at.y < EDGE_PX ? -6 : at.y > bottom - EDGE_PX && at.y < bottom ? 6 : 0;
      if (!step) edgeSince = 0;
      else if (!edgeSince) edgeSince = now;
      else if (now - edgeSince > EDGE_WAIT_MS) {
        const before = scrollY;
        scrollBy(0, step);
        if (scrollY !== before) show();
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      at = { x: ev.clientX, y: ev.clientY };
      if (!moved.current) {
        if (Math.hypot(at.x - from.x, at.y - from.y) < START_PX) return;
        moved.current = true;
        frame = requestAnimationFrame(scroll);
      }
      show();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop.current?.();
      // 옮긴 스틱이 화면에서 사라지면 클릭이 따라오지 않으므로, 다음에 누르는 것까지 막지 않게 곧 푼다.
      setTimeout(() => (moved.current = false), 60);
      if (moved.current && ev.type === "pointerup") drop.current(stick, targetAt(ev.clientX, ev.clientY));
    };
    stop.current = () => {
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      stop.current = null;
      setDrag(null);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };

  /** 끌기가 끝난 직후 따라오는 클릭은 누른 것으로 치지 않는다. */
  const skipClick = (e: { stopPropagation: () => void }) => {
    if (!moved.current) return;
    moved.current = false;
    e.stopPropagation();
  };

  const ghost = drag && <div className="ghost" style={{ left: drag.x, top: drag.y }} aria-hidden><StickFace stick={drag.stick} /></div>;
  return { grab, skipClick, ghost, held: drag?.stick.id, over: drag?.over ?? null };
}
