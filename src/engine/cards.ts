import type { CardType } from "./types";

export interface CardInfo {
  name: string;
  icon: string;
  count: number;
  group: "점수" | "정보" | "방해";
  text: string;
  needs: "none" | "player" | "playerHour";
}

export const CARDS: Record<CardType, CardInfo> = {
  love: { name: "012486", icon: "📟", count: 3, group: "점수", needs: "none", text: "이번 시간 내 득점이 2배가 돼요." },
  anyone: { name: "아무나 나와라!", icon: "📢", count: 3, group: "점수", needs: "none", text: "선이 아닌 사람과도 비교해서 가장 높은 1건으로 득점해요. 선일 때는 쓸 수 없어요." },
  coin: { name: "주머니 속 500원", icon: "🪙", count: 2, group: "점수", needs: "none", text: "이번 시간 일치하지 않아도 1점을 받아요." },
  famous: { name: "우리 동네 명물", icon: "🏪", count: 2, group: "점수", needs: "none", text: "이번 시간 장소가 맞아 득점하면 1점을 더 받아요." },
  pager: { name: "삐삐 암호 확인", icon: "🔍", count: 2, group: "정보", needs: "playerHour", text: "한 사람의 남은 스틱 1개를 몰래 확인해요." },
  phone: { name: "공중전화 줄 서기", icon: "☎️", count: 2, group: "정보", needs: "none", text: "이번 시간 내 스틱을 주머니의 새 스틱과 바꿔요. 고정 약속은 바꿀 수 없어요." },
  patience: { name: "기다림의 미학", icon: "⏳", count: 1, group: "점수", needs: "none", text: "이번 시간 득점을 포기하고, 다음 시간에 득점하면 2점을 더 받아요." },
  teacher: { name: "학생주임 떴다!", icon: "👨‍🏫", count: 2, group: "방해", needs: "none", text: "이번 시간에는 선만 득점할 수 있어요." },
  rain: { name: "갑작스러운 소나기", icon: "🌧️", count: 2, group: "방해", needs: "none", text: "이번 시간 모두의 장소 일치가 무효예요. 행동이 맞으면 1점이에요." },
  comehere: { name: "너 일로 와봐!", icon: "👉", count: 1, group: "방해", needs: "player", text: "지목한 사람은 다음 시간에 득점할 수 없어요." },
};

export const CARD_TYPES = Object.keys(CARDS) as CardType[];
