import { useEffect, useState, type ReactNode } from "react";
import { HISTORY, fetchStatus, openNew, openNewOnce, updateState, type SiteStatus } from "../update";
import { Modal, Tag } from "./parts";
import { useScene } from "./sound";

const CHECK_MS = 10_000;

/** 켜져 있는 동안 사이트 상태를 되풀이해 확인한다. */
export function useSiteStatus(on: boolean): SiteStatus | null {
  const [status, setStatus] = useState<SiteStatus | null>(null);
  useEffect(() => {
    if (!on) return setStatus(null);
    let over = false;
    const check = () => void fetchStatus().then((s) => !over && s && setStatus(s));
    check();
    const timer = setInterval(check, CHECK_MS);
    // 다른 앱에 갔다 오면 바로 다시 확인한다.
    document.addEventListener("visibilitychange", check);
    return () => {
      over = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [on]);
  return status;
}

/** 홈 화면 대신 나오는 업데이트 안내 */
export function Updating({ status, children }: { status: SiteStatus; children?: ReactNode }) {
  const ready = updateState(status) === "new";
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (ready) setStuck(!openNewOnce(status.version));
  }, [ready, status.version]);
  return (
    <main className="page home">
      <Tag label={ready ? "새 버전" : "업데이트 중"}>버전 {ready ? status.version : status.updating?.version}</Tag>
      <h1 className="small">{ready ? "새 버전이 나왔어요" : "업데이트 중이에요"}</h1>
      <p className="lead" role="status">
        {ready ? "새 화면으로 바꾸고 있어요." : "1~2분쯤 걸려요. 끝나면 저절로 새 화면으로 바뀌어요. 그동안 새 방은 만들 수 없어요."}
      </p>
      {stuck && <button className="primary" onClick={() => openNew(status.version)}>새 버전으로 열기</button>}
      {children}
    </main>
  );
}

const MOVE_SECONDS = 5;

/** 대기실에 있던 사람들에게 잠시 보여 주고 홈으로 보낸다. */
export function Moving({ onDone }: { onDone: () => void }) {
  useScene("home");
  const [left, setLeft] = useState(MOVE_SECONDS);
  useEffect(() => {
    if (left <= 0) return onDone();
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onDone]);
  return (
    <main className="page home">
      <Tag label="알림">업데이트</Tag>
      <h1 className="small">업데이트가 시작돼요</h1>
      <p className="lead" role="status">방을 닫고 홈 화면으로 이동할게요. 업데이트가 끝나면 방을 다시 만들어 주세요.</p>
      <button className="primary" onClick={onDone}>홈 화면으로 ({left})</button>
    </main>
  );
}

export function History({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="업데이트 기록" onClose={onClose}>
      {HISTORY.map((h) => (
        <section key={h.version} className="version">
          <h3>버전 {h.version}</h3>
          <small>{h.date.replaceAll("-", ".")}</small>
          <ul>{h.changes.map((c) => <li key={c}>{c}</li>)}</ul>
        </section>
      ))}
    </Modal>
  );
}
