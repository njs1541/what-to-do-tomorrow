import { useEffect, useSyncExternalStore } from "react";
import type { RoomView } from "../session/protocol";
import loops from "./bgm/loops.json";

export type Scene = "home" | "lobby" | "plan" | "play" | "lunch" | "result";
type Sting = "hit" | "miss" | "none" | "win";
type Side = "a" | "b";

// bgm 폴더의 곡을 `npm run bgm`으로 음량을 맞춘 것. a는 클로드, b는 제미나이가 만들었다.
const files = import.meta.glob<string>("./bgm/*/*.ogg", { eager: true, query: "?url", import: "default" });
const urls = new Map(Object.entries(files).map(([p, url]) => [p.replace(/^.*bgm\/|\.ogg$/g, ""), url]));
/** 되돌아갈 지점(초). 그 뒤에는 브라우저가 끝을 잘라도 괜찮게 여유분이 붙어 있다. */
const ends = new Map(Object.entries(loops).map(([id, end]) => [urls.get(id), end]));
/** 고른 쪽에 아직 없는 곡은 다른 쪽 곡을 튼다. */
const pick = (side: Side, id: string) => urls.get(`${side}/${id}`) ?? urls.get(`${side === "a" ? "b" : "a"}/${id}`);

const KEY = "tomorrow:sound";
const LEVEL = 0.5;
const UNDER = 0.25; // 짧은 음악이 나오는 동안의 배경음악
const FADE = 0.4;

interface State { side: Side; /** 직접 고르기 전에는 null */ on: boolean | null; scene: Scene; quiet: boolean }
function load(): Pick<State, "side" | "on"> {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { side: s.side === "b" ? "b" : "a", on: typeof s.on === "boolean" ? s.on : null };
  } catch {
    return { side: "a", on: null };
  }
}
let state: State = { ...load(), scene: "home", quiet: false };
/** 모여 앉은 폰들의 소리가 어긋나 겹치지 않게, 방 안에서는 방장 폰만 기본으로 켠다. */
const isOn = (s: State) => s.on ?? !s.quiet;

const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if ("on" in patch || "side" in patch)
    try {
      localStorage.setItem(KEY, JSON.stringify({ side: state.side, on: state.on }));
    } catch {
      // 저장이 막혀 있으면 이번에만 기억한다.
    }
  listeners.forEach((cb) => cb());
  void sync();
}

let ctx: AudioContext | null = null;
let playing: { url: string; gain: GainNode; source: AudioBufferSourceNode } | null = null;
let wanted: string | undefined;
let stinging: AudioBufferSourceNode | null = null;
/** 우승 음악이 끝난 뒤에 결과 음악을 시작한다. */
let holdUntil = 0;
let winReady: Promise<void> = Promise.resolve();
// 풀어 놓은 음악은 한 곡에 20MB가 넘어 최근 것만 남긴다.
const buffers = new Map<string, Promise<AudioBuffer>>();
function buffer(url: string): Promise<AudioBuffer> {
  const kept = buffers.get(url);
  const b = kept ?? fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((d) => ctx!.decodeAudioData(d));
  buffers.delete(url);
  buffers.set(url, b);
  if (!kept) b.catch(() => buffers.delete(url));
  while (buffers.size > 6) buffers.delete(buffers.keys().next().value!);
  return b;
}

function fade(gain: GainNode, to: number, seconds = FADE) {
  const now = ctx!.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(to, now + seconds);
}

async function sync() {
  if (!ctx) return;
  wanted = isOn(state) ? pick(state.side, state.scene) : undefined;
  if (!isOn(state) && stinging) stinging.stop();
  if (playing?.url === wanted) return;
  if (playing) {
    fade(playing.gain, 0);
    playing.source.stop(ctx.currentTime + FADE);
    playing = null;
  }
  const url = wanted;
  if (!url) return;
  try {
    const b = await buffer(url);
    if (state.scene === "result") await winReady;
    // 받는 동안 화면이나 선택이 바뀌었으면 그만둔다.
    if (wanted !== url || playing) return;
    const gain = ctx.createGain();
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.loop = true; // 끊김 없이 반복된다.
    source.loopEnd = ends.get(url) ?? 0;
    source.connect(gain).connect(ctx.destination);
    const at = Math.max(ctx.currentTime, state.scene === "result" ? holdUntil : 0);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(LEVEL, at + 0.05);
    source.start(at);
    playing = { url, gain, source };
    // 짧은 음악은 화면과 맞아야 하므로 미리 받아 둔다.
    if (state.scene === "play")
      for (const id of ["hit", "miss", "none", "win"]) {
        const u = pick(state.side, id);
        if (u) buffer(u).catch(() => {});
      }
  } catch {
    // 음악을 못 받아도 게임은 그대로 한다.
  }
}

async function sting(id: Sting) {
  const url = pick(state.side, id);
  if (!ctx || !url || !isOn(state)) return;
  const asked = ctx.currentTime;
  try {
    const b = await buffer(url);
    if (!isOn(state) || ctx.currentTime - asked > 2) return; // 너무 늦게 받으면 화면과 맞지 않는다.
    stinging?.stop();
    const gain = ctx.createGain();
    gain.gain.value = 0.7;
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.connect(gain).connect(ctx.destination);
    if (playing && id !== "win") fade(playing.gain, UNDER, 0.1);
    source.onended = () => {
      if (stinging !== source) return;
      stinging = null;
      if (playing) fade(playing.gain, LEVEL);
    };
    source.start();
    if (id === "win") holdUntil = ctx.currentTime + b.duration - 0.3;
    stinging = source;
  } catch {
    // 위와 같다.
  }
}

// 브라우저는 화면을 한 번 누르기 전에는 소리를 막는다.
function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    void sync();
  }
  if (ctx.state === "suspended" && !document.hidden) void ctx.resume();
}
for (const e of ["pointerup", "keydown"]) window.addEventListener(e, unlock);
document.addEventListener("visibilitychange", () => {
  if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume());
});

export function useScene(scene: Scene, quiet = false) {
  useEffect(() => {
    if (state.scene !== scene || state.quiet !== quiet) set({ scene, quiet });
  }, [scene, quiet]);
}

// 오후에는 시간마다 카드 화면이 나오므로, 곡이 자꾸 바뀌지 않게 게임 음악을 이어 간다.
const SCENES = { draw: "plan", fix: "plan", place: "plan", call: "play", reveal: "play", lunch: "lunch", event: "play", result: "result" } as const;

/** 방 안의 화면에 맞춰 배경음악을 바꾸고, 결과가 나오면 짧은 음악을 얹는다. */
export function useRoomSound(room: RoomView | null, isHost: boolean) {
  const game = room?.game;
  const stage = room?.stage;
  useEffect(() => {
    if (game?.phase === "result") winReady = sting("win");
    if (game?.phase !== "reveal") return;
    const mine = game.history.at(-1)?.entries.find((e) => e.playerId === game.me);
    if (mine) void sting(mine.delta > 0 ? "hit" : mine.result === "wrong" || mine.result === "missed" ? "miss" : "none");
    // 같은 단계에서 방 상태가 다시 와도 한 번만 낸다.
  }, [stage]);
  useScene(game ? SCENES[game.phase] : "lobby", !isHost);
}

const SIDES: { side: Side; name: string }[] = [{ side: "a", name: "클로드" }, { side: "b", name: "제미나이" }];

/** 화면 맨 위의 소리 켜기와 A/B 고르기 */
export function SoundBar() {
  const s = useSyncExternalStore((cb) => (listeners.add(cb), () => void listeners.delete(cb)), () => state);
  const on = isOn(s);
  return (
    <div className="sound" role="group" aria-label="배경음악">
      <button aria-pressed={on} onClick={() => set({ on: !on })}>{on ? "🔊 음악 켬" : "🔇 음악 끔"}</button>
      {SIDES.map(({ side, name }) => (
        <button key={side} aria-pressed={on && s.side === side} onClick={() => set({ side, on: true })}>
          <b>{side.toUpperCase()}</b> {urls.has(`${side}/${s.scene}`) ? name : "준비 중"}
        </button>
      ))}
    </div>
  );
}
