import { useState, type PointerEvent } from "react";
import { CARDS } from "../engine/cards";
import { nextHour, ranking } from "../engine/game";
import { HOURS, type ActiveCard, type CallResult, type Command, type Hour, type PlayerId, type RoundResult, type Stick } from "../engine/types";
import type { PlayerView } from "../engine/view";
import type { RoomView } from "../session/protocol";
import { Art } from "./art";
import { useStickDrag, type DropTarget } from "./drag";
import { Countdown, StickFace, hourText } from "./parts";
import { Reasons, signed } from "./reasons";
import { Rules } from "./Rules";

interface Props {
  room: RoomView;
  game: PlayerView;
  act: (c: Command) => void;
  onAgain: (() => void) | null;
  onLeave: () => void;
}
type NameOf = (id: PlayerId) => string;

export function Game({ room, game, act, onAgain, onLeave }: Props) {
  const [rules, setRules] = useState(false);
  const nameOf: NameOf = (id) => (id === game.me ? "나" : (game.players.find((p) => p.id === id)?.name ?? "?"));
  const p = { game, act, nameOf, room };
  return (
    <main className="page game">
      <div className="band">
        <header className="bar">
          <button className="link" onClick={onLeave}>나가기</button>
          <ul className="scores">
            {game.players.map((x) => (
              <li key={x.id} className={`${x.id === game.leader ? "leader" : ""} ${x.id === game.me ? "me" : ""}`}>
                <span>{nameOf(x.id)}</span>
                <b>{x.id === game.leader && <i className="lead-mark">선</i>}{x.score}{x.hasCard && <i aria-label="카드 있음">🎴</i>}</b>
              </li>
            ))}
          </ul>
          <button className="link" onClick={() => setRules(true)}>규칙</button>
        </header>
        {game.hour && game.phase !== "result" && (
          <ol className="day" aria-label="하루 진행">
            {HOURS.map((h) => <li key={h} className={h === game.hour ? "now" : h < game.hour! ? "past" : ""}>{h}</li>)}
          </ol>
        )}
      </div>
      {game.phase === "draw" && <Draw {...p} />}
      {game.phase === "fix" && <Fix key={game.players.filter((x) => x.fixed).length} {...p} />}
      {game.phase === "place" && <Place {...p} />}
      {game.phase === "lunch" && <Lunch {...p} />}
      {game.phase === "event" && <EventStep key={room.stage} {...p} />}
      {game.phase === "call" && <Call key={room.stage} {...p} />}
      {game.phase === "reveal" && <Reveal {...p} />}
      {game.phase === "result" && <Final {...p} onAgain={onAgain} />}
      {rules && <Rules onClose={() => setRules(false)} />}
    </main>
  );
}

interface StepProps { room: RoomView; game: PlayerView; act: (c: Command) => void; nameOf: NameOf }

function Waiting({ game, nameOf }: StepProps) {
  const names = game.waiting.filter((id) => id !== game.me).map(nameOf);
  return names.length ? <p className="waiting">{names.join(", ")} 기다리는 중…</p> : null;
}

type Grab = (stick: Stick, e: PointerEvent) => void;

function Timetable({ game, nameOf, mine, picked, onHour, canPick, grab, held, over }: {
  game: PlayerView; nameOf: NameOf; mine: Partial<Record<Hour, Stick>>; picked?: Hour | null;
  onHour?: (h: Hour) => void; canPick: (h: Hour) => boolean;
  /** 놓은 스틱을 끌어 옮길 때 쓴다. held는 끌고 있는 스틱, over는 그 아래의 칸 */
  grab?: Grab; held?: number; over?: DropTarget;
}) {
  return (
    <div className="timetable">
      {HOURS.map((h) => {
        const owner = game.players.find((p) => p.fixed?.hour === h);
        const own = owner?.id === game.me;
        const stick = own ? owner!.fixed!.stick : mine[h];
        return (
          <div key={h} className="hourwrap">
            {h === 13 && <div className="lunchline">12시 점심시간</div>}
            <button className={`hour ${picked === h ? "picked" : ""} ${over === h ? "over" : ""}`} disabled={!onHour || !canPick(h)}
              data-hour={onHour && canPick(h) ? h : undefined} onClick={() => onHour?.(h)}>
              <b>{hourText(h)}</b>
              <span className="slot">
                {stick ? (
                  <span className={grab && !own ? `grab ${held === stick.id ? "held" : ""}` : ""} onPointerDown={grab && !own ? (e) => grab(stick, e) : undefined}><StickFace stick={stick} /></span>
                ) : <span className="hole">{picked === h ? "이 시간으로" : ""}</span>}
                {own && <small className="note">📌 공개함</small>}
                {owner && !own && (
                  <small className="note">📌 {nameOf(owner.id)}: {owner.fixed!.stick.place} · {owner.fixed!.stick.action}</small>
                )}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Draw(props: StepProps) {
  const { game, act, nameOf } = props;
  const total = HOURS.length;
  const left = total - game.hand.length;
  const last = game.hand.at(-1);
  return (
    <section className="step center">
      <h2>{left ? "상자에서 스틱을 뽑으세요" : "다 뽑았어요!"}</h2>
      <div className="drawn" aria-live="polite">
        {last ? <span key={last.id} className="pop"><StickFace stick={last} big /></span> : <p className="hint">상자를 누를 때마다 하나씩 나와요.</p>}
      </div>
      <button className="box" disabled={!left} onClick={() => act({ type: "draw" })} aria-label={`스틱 뽑기, ${left}개 남음`}>
        <span className="boxline"><Art name="box" className="boxart" fallback={<span className="boxbody" aria-hidden><span className="boxhole" /><span className="boxname">약속 상자</span></span>} /></span>
        <b>{left ? `눌러서 뽑기 (${game.hand.length}/${total})` : "8개 모두 뽑았어요"}</b>
      </button>
      {game.hand.length > 0 && <Hand sticks={game.hand} />}
      <ul className="progress">
        {game.players.filter((p) => p.id !== game.me).map((p) => <li key={p.id}>{nameOf(p.id)} <b>{p.drawn}/{total}</b></li>)}
      </ul>
    </section>
  );
}

/** 노말 모드: 뒤집어 둔 내 스틱을 한 번에 하나씩만 열어 본다. */
function MySchedule({ game }: { game: PlayerView }) {
  const [open, setOpen] = useState<Hour | null>(null);
  if (!game.myBoard) return null;
  return (
    <div className="mine">
      <p>내 일정 <small>누르면 하나씩 볼 수 있어요</small></p>
      <div>
        {HOURS.map((h) => (
          <button key={h} className={`${h === game.hour ? "now" : ""} ${open === h ? "open" : ""}`} aria-expanded={open === h}
            onClick={() => setOpen(open === h ? null : h)}>{hourText(h)}</button>
        ))}
      </div>
      {open && <div className="peeked"><b>{hourText(open)}</b><StickFace stick={game.myBoard[open]!} /></div>}
    </div>
  );
}

/** "통했다!"를 누르기 전에 지금 시간의 내 스틱만 확인한다. */
function PeekNow({ game }: { game: PlayerView }) {
  const [open, setOpen] = useState(false);
  if (!game.myBoard) return null;
  return open ? (
    <div className="peeked"><b>내 {hourText(game.hour!)}</b><StickFace stick={game.myBoard[game.hour!]!} /></div>
  ) : (
    <button className="secondary" onClick={() => setOpen(true)}>내 {hourText(game.hour!)} 스틱 보기</button>
  );
}

function Fix(props: StepProps) {
  const { game, act, nameOf } = props;
  const [stick, setStick] = useState<Stick | null>(null);
  const [hour, setHour] = useState<Hour | null>(null);
  const myTurn = game.waiting[0] === game.me;
  const taken = (h: Hour) => game.players.some((p) => p.fixed?.hour === h);
  const { grab, skipClick, ghost, held, over } = useStickDrag((s, to) => {
    if (to === "tray") setHour(null);
    if (to === null || to === "tray") return;
    setStick(s);
    setHour(to);
  });
  return (
    <section className="step" onClickCapture={skipClick}>
      {ghost}
      <h2>{myTurn ? "내 고정 약속을 정하세요" : `${nameOf(game.waiting[0])} 님이 고정 약속을 정하는 중`}</h2>
      <p className="hint">스틱 1개를 시간에 끌어다 놓으세요. 모두에게 공개되고, 그때 내가 선이 돼요.</p>
      <Timetable game={game} nameOf={nameOf} mine={hour && stick ? { [hour]: stick } : {}} picked={hour}
        onHour={myTurn ? setHour : undefined} canPick={(h) => !taken(h)} grab={myTurn ? grab : undefined} held={held} over={over} />
      <div className="tray">
        <Hand sticks={game.hand.filter((s) => !(hour && s.id === stick?.id))} picked={stick?.id} onPick={myTurn ? setStick : undefined} grab={myTurn ? grab : undefined} held={held} />
        {myTurn && (
          <button className="primary" disabled={!stick || !hour} onClick={() => act({ type: "fix", stickId: stick!.id, hour: hour! })}>
            {stick && hour ? `${hourText(hour)}에 공개하기` : "스틱과 시간을 고르세요"}
          </button>
        )}
      </div>
    </section>
  );
}

function Hand({ sticks, picked, onPick, grab, held }: { sticks: Stick[]; picked?: number; onPick?: (s: Stick) => void; grab?: Grab; held?: number }) {
  return (
    <div className="hand" aria-label="내 스틱">
      {sticks.map((s) => (
        <button key={s.id} className={`${picked === s.id ? "picked" : ""} ${grab ? "grab" : ""} ${held === s.id ? "held" : ""}`} aria-pressed={picked === s.id}
          disabled={!onPick} onClick={() => onPick?.(s)} onPointerDown={grab && ((e) => grab(s, e))}>
          <StickFace stick={s} />
        </button>
      ))}
    </div>
  );
}

function Place(props: StepProps) {
  const { game, act, nameOf } = props;
  const [board, setBoard] = useState<Partial<Record<Hour, Stick>>>({});
  /** 눌러서 고른 스틱. 이어서 시간을 누르면 그 자리로 간다. */
  const [picked, setPicked] = useState<Stick | null>(null);
  const hourOf = (s: Stick) => HOURS.find((h) => board[h]?.id === s.id);
  /** 다른 스틱이 있던 칸에 놓으면 서로 자리를 바꾼다. */
  const put = (s: Stick, to: DropTarget) => {
    setPicked(null);
    if (to === null) return;
    const from = hourOf(s);
    const next = { ...board };
    if (from) delete next[from];
    if (to !== "tray") {
      if (from && board[to] && to !== from) next[from] = board[to];
      next[to] = s;
    }
    setBoard(next);
  };
  const { grab, skipClick, ghost, held, over } = useStickDrag(put);
  const myHour = game.players.find((p) => p.id === game.me)!.fixed!.hour;
  if (game.hand.length === 0)
    return (
      <section className="step center">
        <Art name="action-wait" className="spot" fallback={<div className="bigicon" aria-hidden>🤫</div>} />
        <h2>일정을 숨겼어요</h2>
        <p className="hint">{game.mode === "hard" ? "어느 시간에 무엇을 놓았는지 잊지 마세요!" : "게임 중에 하나씩 다시 볼 수 있어요."}</p>
        <Waiting {...props} />
        <MySchedule game={game} />
      </section>
    );
  const rest = game.hand.filter((s) => !Object.values(board).some((b) => b.id === s.id));
  const tap = (h: Hour) => {
    if (picked) put(picked, h);
    else if (board[h]) setPicked(board[h]!);
  };
  return (
    <section className="step" onClickCapture={skipClick}>
      {ghost}
      <h2>비밀 일정을 채우세요</h2>
      <p className="hint">
        {rest.length ? "스틱을 끌어서 원하는 시간에 놓으세요." : "스틱을 끌면 순서를 바꿀 수 있어요."}
        {game.mode === "hard" && " 완료하면 나도 다시 볼 수 없으니 외워 두세요."}
      </p>
      <Timetable game={game} nameOf={nameOf} mine={board} picked={picked ? hourOf(picked) : null} onHour={tap} canPick={(h) => h !== myHour} grab={grab} held={held} over={over} />
      <div className={`tray ${over === "tray" ? "over" : ""}`}>
        {rest.length > 0 && <Hand sticks={rest} picked={picked?.id} onPick={(s) => setPicked(picked?.id === s.id ? null : s)} grab={grab} held={held} />}
        <button className="primary" disabled={rest.length > 0}
          onClick={() => act({ type: "place", board: Object.fromEntries(Object.entries(board).map(([h, s]) => [h, s.id])) })}>
          {rest.length ? `${rest.length}개 더 놓아 주세요` : "정하기 완료"}
        </button>
      </div>
    </section>
  );
}

function CardFace({ type, wide }: { type: NonNullable<PlayerView["card"]>; wide?: boolean }) {
  const c = CARDS[type];
  return (
    <div className={`card ${wide ? "wide" : ""}`}>
      <div className="cardhead"><span>{c.name}</span><em>{c.group}</em></div>
      <Art name={`card-${type}`} className="cardart" fallback={<div className="cardart" aria-hidden>{c.icon}</div>} />
      <p>{c.text}</p>
    </div>
  );
}

function Lunch(props: StepProps) {
  const { game, act } = props;
  return (
    <section className="step center">
      <h2>12시, 점심시간!</h2>
      <p className="hint">이벤트 카드를 받았어요. 오후에 한 번 쓸 수 있어요.</p>
      {game.card && <CardFace type={game.card} />}
      {game.waiting.includes(game.me) ? <button className="primary" onClick={() => act({ type: "ready" })}>오후 시작하기</button> : <Waiting {...props} />}
    </section>
  );
}

function EventStep(props: StepProps) {
  const { game, act, nameOf, room } = props;
  const [target, setTarget] = useState<PlayerId | null>(null);
  const [hour, setHour] = useState<Hour | null>(null);
  const pass = () => act({ type: "event", choice: { use: false } });
  if (!game.waiting.includes(game.me) || !game.card)
    return (
      <section className="step center">
        <h2>{hourText(game.hour!)} 카드 시간</h2>
        <p className="hint">이번 시간의 선: <b>{nameOf(game.leader!)}</b></p>
        <Waiting {...props} />
      </section>
    );
  const { needs } = CARDS[game.card];
  const hours = game.peekTargets.find((t) => t.playerId === target)?.hours ?? [];
  const targets = needs === "playerHour" ? game.peekTargets.map((t) => t.playerId) : game.players.filter((p) => p.id !== game.me).map((p) => p.id);
  const ready = needs === "none" || (target && (needs === "player" || hour));
  const blocked = game.players.find((p) => p.id === game.me)!.blocked;
  return (
    <section className="step center">
      <h2>{hourText(game.hour!)}, 카드를 쓸까요?</h2>
      {room.clock && <Countdown key={room.clock.key} seconds={room.clock.seconds} onEnd={pass} />}
      <p className="hint">이번 시간의 선: <b>{nameOf(game.leader!)}</b>{blocked && <><br />나는 이번 시간에 득점할 수 없어요.</>}</p>
      <CardFace type={game.card} wide />
      {game.cardProblem ? <p className="error">{game.cardProblem}</p> : needs !== "none" && (
        <div className="choices">
          <p>누구에게 쓸까요?</p>
          <div>{targets.map((id) => <button key={id} aria-pressed={target === id} onClick={() => { setTarget(id); setHour(null); }}>{nameOf(id)}</button>)}</div>
          {needs === "playerHour" && target && (
            <><p>몇 시 스틱을 볼까요?</p>
              <div>{hours.map((h) => <button key={h} aria-pressed={hour === h} onClick={() => setHour(h)}>{hourText(h)}</button>)}</div></>
          )}
        </div>
      )}
      <div className="pair">
        <button className="secondary" onClick={pass}>아껴 두기</button>
        <button className="primary" disabled={!!game.cardProblem || !ready}
          onClick={() => act({ type: "event", choice: { use: true, target: target ?? undefined, hour: hour ?? undefined } })}>카드 쓰기</button>
      </div>
      <MySchedule game={game} />
    </section>
  );
}

function UsedCards({ cards, nameOf }: { cards: ActiveCard[]; nameOf: NameOf }) {
  if (!cards.length) return null;
  return (
    <ul className="used">
      {cards.map((c) => (
        <li key={c.playerId}><Art name={`card-${c.type}`} className="thumb" fallback={<i className="thumb" aria-hidden>{CARDS[c.type].icon}</i>} /><span><b>{nameOf(c.playerId)}</b> {CARDS[c.type].name}{c.target && ` → ${nameOf(c.target)}`}</span></li>
      ))}
    </ul>
  );
}

function Notes({ game, nameOf }: StepProps) {
  return game.notes.map((n, i) => (
    <div className="secret" key={i}>
      <small>{n.kind === "peek" ? `나만 보는 정보: ${nameOf(n.owner)}의 ${hourText(n.hour)}` : "나만 보는 정보: 바뀐 내 스틱"}</small>
      <StickFace stick={n.stick} />
    </div>
  ));
}

function Call(props: StepProps) {
  const { game, act, nameOf, room } = props;
  const mine = game.leader === game.me;
  const blocked = game.players.find((p) => p.id === game.me)!.blocked;
  const canCall = game.waiting.includes(game.me);
  return (
    <section className="step center">
      <h2>{hourText(game.hour!)}, {mine ? "내가" : `${nameOf(game.leader!)} 님이`} 공개했어요</h2>
      <UsedCards cards={game.active} nameOf={nameOf} />
      <StickFace stick={game.leaderStick!} big />
      <Notes {...props} />
      {canCall ? (
        <>
          {room.clock && <Countdown key={room.clock.key} seconds={room.clock.seconds} onEnd={() => act({ type: "call", call: false })} />}
          <p className="hint">내 {hourText(game.hour!)} 일정과 장소나 행동이 같나요?</p>
          <PeekNow game={game} />
          <button className="shout" onClick={() => act({ type: "call", call: true })}>통했다!</button>
          <button className="secondary" onClick={() => act({ type: "call", call: false })}>안 통했어</button>
        </>
      ) : (
        <>
          <p className="hint">{mine ? "친구들과 통했을까요?" : blocked ? "이번 시간에는 득점할 수 없어요." : "골랐어요!"}</p>
          <Waiting {...props} />
        </>
      )}
    </section>
  );
}

const RESULT_TEXT: Record<CallResult, string> = { leader: "선", hit: "통했다!", wrong: "착각했다", missed: "놓쳤다", pass: "안 통함", blocked: "득점 불가" };

function Round({ round, me, nameOf }: { round: RoundResult; me: PlayerId; nameOf: NameOf }) {
  const sorted = [...round.entries].sort((a, b) => Number(b.playerId === round.leader) - Number(a.playerId === round.leader));
  return (
    <ul className="round">
      {sorted.map((e) => (
        <li key={e.playerId} className={e.result}>
          <span className="who"><b>{nameOf(e.playerId)}</b><small>{RESULT_TEXT[e.result]}</small></span>
          <StickFace stick={e.stick} />
          <strong>{signed(e.delta)}</strong>
          <Reasons entry={e} leader={round.leader} me={me} nameOf={nameOf} />
        </li>
      ))}
    </ul>
  );
}

function Reveal(props: StepProps) {
  const { game, act, nameOf } = props;
  const round = game.history.at(-1)!;
  const next = nextHour(round.hour);
  const mine = round.entries.find((e) => e.playerId === game.me)!;
  return (
    <section className="step">
      <h2 className="mid">{hourText(round.hour)} 결과</h2>
      {mine.delta > 0 && <div className="burst"><b>통했다!</b><span>{signed(mine.delta)}</span></div>}
      <UsedCards cards={round.cards} nameOf={nameOf} />
      <Round round={round} me={game.me} nameOf={nameOf} />
      {game.waiting.includes(game.me) ? (
        <button className="primary" onClick={() => act({ type: "ready" })}>{next === null ? "최종 결과 보기" : next === 13 ? "점심시간으로" : `${hourText(next)}로`}</button>
      ) : <Waiting {...props} />}
    </section>
  );
}

function Final({ game, nameOf, onAgain }: StepProps & { onAgain: (() => void) | null }) {
  const ranks = ranking(game);
  const winners = ranks.filter((r) => r.rank === 1);
  return (
    <section className="step">
      <div className="center">
        <h2 className="burst win"><span>{winners.map((w) => nameOf(w.playerId)).join(", ")}</span><b>{winners.length > 1 ? "공동 우승!" : "우승!"}</b></h2>
      </div>
      <ol className="ranks">
        {ranks.map((r) => <li key={r.playerId}><em>{r.rank}위</em><b>{nameOf(r.playerId)}</b><strong>{r.score}점</strong></li>)}
      </ol>
      {onAgain ? <button className="primary" onClick={onAgain}>대기실로 가서 다시 하기</button> : <p className="waiting">방장이 다음 게임을 준비하면 대기실로 돌아가요.</p>}
      <details>
        <summary>시간대별 기록</summary>
        {game.history.map((r) => <div key={r.hour}><h3>{hourText(r.hour)}</h3><UsedCards cards={r.cards} nameOf={nameOf} /><Round round={r} me={game.me} nameOf={nameOf} /></div>)}
      </details>
    </section>
  );
}
