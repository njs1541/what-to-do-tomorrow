import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { MAX_PLAYERS, MIN_PLAYERS, type Mode } from "../engine/types";
import { HostSession } from "../session/host";
import { MAX_NAME, type RoomView, type Session } from "../session/protocol";
import { VERSION, fetchStatus, updateState, type SiteStatus } from "../update";
import { hostRoom, joinRoom, lastRoom } from "../session/start";
import { Art, preloadArt } from "./art";
import { Game } from "./Game";
import { Tag } from "./parts";
import { SoundBar, useRoomSound, useScene } from "./sound";
import { Rules } from "./Rules";
import { History, Moving, Updating, useSiteStatus } from "./Update";

export function App({ initial }: { initial: Session | null }) {
  return (
    <>
      <SoundBar />
      <Screens initial={initial} />
    </>
  );
}

function Screens({ initial }: { initial: Session | null }) {
  const [session, setSession] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const stay = useCallback(() => setMoving(false), []);
  if (moving) return <Moving onDone={stay} />;
  return session ? (
    <Room session={session} onClosed={(text, forUpdate) => { setSession(null); setMessage(text); setMoving(forUpdate); }} />
  ) : (
    <Home message={message} onSession={(s) => { setMessage(null); setSession(s); }} />
  );
}

function Home({ message, onSession }: { message: string | null; onSession: (s: Session) => void }) {
  useScene("home");
  const [name, setName] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState(message);
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState(false);
  const [history, setHistory] = useState(false);
  const [status, setStatus] = useState<SiteStatus | null>(null);
  const latest = useSiteStatus(true);
  useEffect(() => setStatus(latest), [latest]);
  const [last] = useState(lastRoom);

  const needName = () => {
    if (name.trim()) return false;
    setError("이름을 먼저 적어 주세요.");
    return true;
  };
  const host = async () => {
    if (needName()) return;
    setBusy(true);
    // 마지막 확인 뒤에 업데이트가 시작됐을 수 있어 한 번 더 본다.
    const now = await fetchStatus();
    if (updateState(now)) {
      setStatus(now);
      setBusy(false);
      return;
    }
    try {
      onSession(await hostRoom(name));
    } catch {
      setError("방을 만들지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      setBusy(false);
    }
  };

  const goBack = async () => {
    setBusy(true);
    const s = await last!.back();
    if (s) return onSession(s);
    setError("하던 게임의 버전이 더 이상 없어서 돌아갈 수 없어요.");
    setBusy(false);
  };
  const lastButton = last && (
    <button className="secondary" disabled={busy} onClick={goBack}>하던 {last.playing ? "게임" : "방"}({last.code})으로 돌아가기</button>
  );

  if (status && updateState(status))
    return (
      <Updating status={status}>
        {error && <p className="error" role="alert">{error}</p>}
        {last?.playing && lastButton}
      </Updating>
    );

  if (code !== null)
    return (
      <main className="page home">
        <h1 className="small">친구 방에 들어가기</h1>
        <Tag label="방 코드"><span className="digits">{code.padEnd(6, "·")}</span></Tag>
        <div className="keypad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} onClick={() => setCode((code + d).slice(0, 6))}>{d}</button>
          ))}
          <button className="word" onClick={() => setCode(null)}>뒤로</button>
          <button onClick={() => setCode((code + "0").slice(0, 6))}>0</button>
          <button className="word" onClick={() => setCode(code.slice(0, -1))}>지우기</button>
        </div>
        <button className="primary" disabled={code.length !== 6} onClick={() => onSession(joinRoom(name, code))}>들어가기</button>
      </main>
    );

  return (
    <main className="page home">
      <h1>우리 내일<br />뭐할까</h1>
      <div className="hero"><Art name="hero" className="heroart" fallback={<span aria-hidden>🏪</span>} /></div>
      <p className="lead">휴대폰이 없던 시절, 말없이 통하는 약속 잡기</p>
      <label className="field">
        이름
        <input value={name} maxLength={MAX_NAME} placeholder="친구들이 부르는 이름" autoComplete="off"
          onChange={(e) => { setName(e.target.value); setError(null); }} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {lastButton}
      <button className="primary" disabled={busy} onClick={host}>{busy ? "방을 만드는 중…" : "방 만들기"}</button>
      <button className="secondary" disabled={busy} onClick={() => { if (!needName()) { setError(null); setCode(""); } }}>코드로 들어가기</button>
      <button className="link" onClick={() => setRules(true)}>놀이 방법</button>
      <button className="link small" onClick={() => setHistory(true)}>버전 {VERSION} · 업데이트 기록</button>
      {rules && <Rules onClose={() => setRules(false)} />}
      {history && <History onClose={() => setHistory(false)} />}
    </main>
  );
}

function Room({ session, onClosed }: { session: Session; onClosed: (text: string | null, forUpdate: boolean) => void }) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [toast, setToast] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { status, closedText, closedForUpdate = false, notice, room } = snap;

  useEffect(() => {
    if (status === "closed") onClosed(closedText, closedForUpdate);
  }, [status, closedText, closedForUpdate, onClosed]);

  // 방장만 대기실에서 확인한다. 게임 중에는 보지 않으므로 하던 게임은 끝까지 간다.
  const waiting = session instanceof HostSession && !!room && !room.game;
  const update = updateState(useSiteStatus(waiting));
  useEffect(() => {
    if (update && session instanceof HostSession) session.closeForUpdate();
  }, [update, session]);
  useEffect(() => {
    if (!notice) return;
    setToast(notice.text);
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(preloadArt, []);
  useRoomSound(room, session.isHost);

  // 게임 중에 화면이 꺼지면 연결이 끊기므로 켜 둔다. 지원하지 않는 브라우저에서는 넘어간다.
  const playing = !!room?.game;
  useEffect(() => {
    if (!playing || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const keep = () => {
      if (document.hidden) return;
      navigator.wakeLock.request("screen").then((l) => (over ? void l.release() : (lock = l)), () => {});
    };
    keep();
    document.addEventListener("visibilitychange", keep);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", keep);
      void lock?.release();
    };
  }, [playing]);

  if (!room)
    return (
      <main className="page home">
        <Tag label="호출 중">{session.isHost ? "방을 다시 여는 중…" : status === "reconnecting" ? "방장을 기다리는 중…" : "방을 찾는 중…"}</Tag>
        <button className="secondary" onClick={() => session.leave()}>그만두기</button>
      </main>
    );

  const host = session instanceof HostSession ? session : null;
  const away = room.members.filter((m) => !m.connected).map((m) => m.name);
  return (
    <>
      {room.game ? (
        <Game key={room.game.phase === "fix" ? "new" : "on"} room={room} game={room.game} act={(c) => session.act(c)}
          onAgain={host ? () => host.backToLobby() : null} onLeave={() => setAsking(true)} />
      ) : (
        <Lobby room={room} host={host} onLeave={() => setAsking(true)} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      {status === "reconnecting" ? (
        <div className="overlay"><div className="sheet center">
          <h2>연결이 끊겼어요</h2>
          <p>방장을 다시 찾고 있어요. 이 화면을 그대로 두세요.</p>
          <button className="secondary" onClick={() => session.leave()}>방에서 나가기</button>
        </div></div>
      ) : room.paused ? (
        <div className="overlay"><div className="sheet center">
          <h2>잠깐 멈췄어요</h2>
          <p><b>{away.join(", ")}</b> 님이 돌아오면 이어서 할 수 있어요.</p>
          {host && <button className="secondary" onClick={() => host.backToLobby()}>기다리지 않고 게임 끝내기</button>}
        </div></div>
      ) : null}
      {asking && (
        <div className="overlay"><div className="sheet center">
          <h2>방에서 나갈까요?</h2>
          <p>{host ? "방장이 나가면 방이 닫혀요." : room.game && room.game.phase !== "result" ? "나가면 이 게임에 다시 들어올 수 없어요." : "코드를 알면 다시 들어올 수 있어요."}</p>
          <button className="primary" onClick={() => setAsking(false)}>계속 있기</button>
          <button className="secondary" onClick={() => session.leave()}>나가기</button>
        </div></div>
      )}
    </>
  );
}

const MODES: { mode: Mode; name: string; text: string }[] = [
  { mode: "normal", name: "노말", text: "내 스틱을 하나씩 다시 볼 수 있어요" },
  { mode: "hard", name: "하드", text: "내 일정을 전부 외워야 해요" },
];

function Lobby({ room, host, onLeave }: { room: RoomView; host: HostSession | null; onLeave: () => void }) {
  const count = room.members.length;
  return (
    <main className="page home">
      <Tag label="방 코드"><span className="digits">{room.code}</span></Tag>
      <p className="lead">친구들에게 이 코드를 불러 주세요.</p>
      <ul className="members">
        {room.members.map((m) => (
          <li key={m.id}>
            <b>{m.name}</b>
            {m.isHost && <em>방장</em>}
            {m.id === room.me && <em>나</em>}
            {host && !m.isHost && <button className="link" onClick={() => host.kick(m.id)} aria-label={`${m.name} 내보내기`}>내보내기</button>}
          </li>
        ))}
        {Array.from({ length: MAX_PLAYERS - count }, (_, i) => <li key={i} className="empty">빈자리</li>)}
      </ul>
      <div className="modes" role="group" aria-label="난이도">
        {MODES.map((m) => (
          <button key={m.mode} aria-pressed={room.mode === m.mode} disabled={!host} onClick={() => host?.setMode(m.mode)}>
            <b>{m.name}</b><small>{m.text}</small>
          </button>
        ))}
      </div>
      {host ? (
        <button className="primary" disabled={count < MIN_PLAYERS} onClick={() => host.start()}>
          {count < MIN_PLAYERS ? `${MIN_PLAYERS - count}명 더 필요해요` : `${count}명이 시작하기`}
        </button>
      ) : (
        <p className="waiting">방장이 시작하기를 기다리는 중…</p>
      )}
      <button className="link" onClick={onLeave}>방에서 나가기</button>
    </main>
  );
}
