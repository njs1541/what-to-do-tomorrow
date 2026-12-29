import { CARDS } from "../engine/cards";
import type { PlayerId, Reason, RoundEntry } from "../engine/types";

const what = (r: { action: boolean }) => (r.action ? "장소와 행동이 모두" : "장소가");
const cardName = (type: keyof typeof CARDS) => `'${CARDS[type].name}' 카드`;
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function reasonText(r: Reason, entry: RoundEntry, leader: PlayerId, who: (id: PlayerId) => string): string {
  const isLeader = entry.playerId === leader;
  switch (r.kind) {
    case "match":
      return `${!isLeader && r.with !== leader ? `${cardName("anyone")}: ` : ""}${who(r.with)} ${what(r)} 같아요`;
    case "missed":
      return `${who(r.with)} ${what(r)} 같았지만 누르지 않았어요`;
    case "wrong":
      return "맞는 것이 없는데 눌렀어요";
    case "none":
      return isLeader ? "아무와도 맞지 않았어요" : "장소도 행동도 달라요";
    case "blocked":
      return r.card === "teacher" ? `${cardName(r.card)}: 이번 시간은 선만 득점해요`
        : r.card === "rain" ? `${cardName(r.card)}: 이번 시간은 아무도 득점할 수 없어요`
        : r.card === "patience" ? `${cardName(r.card)}: 이번 시간 득점을 포기했어요`
        : `${cardName(r.card)}: 이번 시간은 득점할 수 없어요`;
    case "apart":
      return `${who(r.with)} 행동은 같지만 장소가 달라요`;
    case "card":
      return r.card === "love" ? `${cardName(r.card)}: 득점이 2배`
        : r.card === "coin" ? `${cardName(r.card)}: 일치하지 않아도 1점`
        : r.card === "famous" ? `${cardName(r.card)}: 장소가 맞아 1점 더`
        : `${cardName(r.card)}: 기다린 보람으로 2점 더`;
    case "floor":
      return "0점 아래로는 내려가지 않아요";
  }
}

/** 이번 시간의 점수가 왜 그렇게 나왔는지 한 줄씩 보여 준다. */
export function Reasons({ entry, leader, me, nameOf }: { entry: RoundEntry; leader: PlayerId; me: PlayerId; nameOf: (id: PlayerId) => string }) {
  const who = (id: PlayerId) => (id === me ? "나와" : id === leader ? `선(${nameOf(id)})과` : `${nameOf(id)} 님과`);
  // 행동만 같다는 설명이 있으면 "다르다"는 말은 빼야 앞뒤가 맞는다.
  const list = entry.reasons.filter((r) => r.kind !== "none" || entry.reasons.length === 1);
  return (
    <ul className="why">
      {list.map((r, i) => (
        <li key={i}><span>{reasonText(r, entry, leader, who)}</span>{r.points !== 0 && r.kind !== "floor" && <b>{signed(r.points)}</b>}</li>
      ))}
    </ul>
  );
}
