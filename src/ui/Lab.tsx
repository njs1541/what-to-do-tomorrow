import { useState } from "react";
import { randomCode } from "../session/protocol";

const NAMES = ["진우", "민지", "현석", "수정"];

/** 한 화면에서 폰 3~4대를 나란히 놓고 해보는 시험판 */
export function Lab() {
  const [params, setParams] = useState(() => {
    const p = new URLSearchParams(location.search);
    if (!p.get("code")) p.set("code", randomCode());
    if (!p.get("n")) p.set("n", "4");
    if (!p.get("call")) p.set("call", "30");
    history.replaceState(null, "", `?${p}`);
    return p;
  });
  const change = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ code: randomCode(), ...patch })) v ? p.set(k, v) : p.delete(k);
    history.replaceState(null, "", `?${p}`);
    setParams(p);
  };
  const n = params.get("n") === "3" ? 3 : 4;
  const code = params.get("code")!;
  const call = params.get("call")!;
  return (
    <div className="lab">
      <header>
        <strong>시험판</strong>
        <label>
          인원{" "}
          <select value={n} onChange={(e) => change({ n: e.target.value })}>
            <option value="3">3명</option>
            <option value="4">4명</option>
          </select>
        </label>
        <label>
          통했다! 시간{" "}
          <select value={call} onChange={(e) => change({ call: e.target.value })}>
            <option value="0">실제 시간</option>
            <option value="30">30초</option>
          </select>
        </label>
        <label>
          연결{" "}
          <select value={params.get("net") ? "1" : ""} onChange={(e) => change({ net: e.target.value })}>
            <option value="">탭끼리</option>
            <option value="1">인터넷 (PeerJS)</option>
          </select>
        </label>
        <button onClick={() => change({})}>새 방으로 다시</button>
      </header>
      <div className="phones">
        {NAMES.slice(0, n).map((name, i) => {
          const q = new URLSearchParams({ slot: String(i + 1), auto: i ? "join" : "host", code, name, call });
          if (params.has("net")) q.set("net", "1");
          return <iframe key={`${code}-${i}`} title={`${name}의 폰`} src={`./?${q}`} />;
        })}
      </div>
    </div>
  );
}
