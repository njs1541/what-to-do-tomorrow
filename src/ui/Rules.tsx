import { CARDS, CARD_TYPES } from "../engine/cards";
import { Art } from "./art";
import { Modal } from "./parts";

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="놀이 방법" onClose={onClose}>
      <ol className="rules">
        <li><b>뽑기</b> 상자를 눌러 스틱 8개를 하나씩 뽑아요.</li>
        <li><b>고정 약속</b> 차례대로 스틱 1개와 시간을 골라 모두에게 공개해요.</li>
        <li><b>비밀 일정</b> 남은 스틱 7개를 끌어서 시간마다 놓아요. "정하기 완료"를 누르기 전까지 순서를 바꿀 수 있어요.</li>
        <li><b>통했다!</b> 매시간 선이 스틱을 공개해요. 내 일정과 장소가 같다면 "통했다!"를 누르세요.</li>
        <li><b>점심시간</b> 12시에 이벤트 카드를 1장 받아 오후에 한 번 쓸 수 있어요.</li>
        <li>17시 일정까지 끝나면 총점이 가장 높은 사람이 이겨요.</li>
      </ol>
      <p><b>노말</b>은 배치한 내 스틱을 눌러서 하나씩 다시 볼 수 있고, <b>하드</b>는 전부 외워야 해요.</p>
      <table>
        <tbody>
          <tr><td>장소와 행동 일치</td><td>3점</td></tr>
          <tr><td>장소만 일치</td><td>2점</td></tr>
          <tr><td>장소가 다른데 눌렀을 때</td><td>-1점</td></tr>
        </tbody>
      </table>
      <p>장소가 다르면 만나지 못한 거라, 행동만 같아서는 점수가 없어요.</p>
      <p>맞게 누르면 선도 같은 점수를 받아요. 일치했는데 누르지 않으면 둘 다 0점이에요.</p>
      <h3>이벤트 카드</h3>
      <ul className="cardlist">
        {CARD_TYPES.map((t) => (
          <li key={t}><Art name={`card-${t}`} className="thumb" fallback={<i className="thumb" aria-hidden>{CARDS[t].icon}</i>} /><div><b>{CARDS[t].name}</b><p>{CARDS[t].text}</p></div></li>
        ))}
      </ul>
    </Modal>
  );
}
