import { it } from "vitest";
import { playRandomGames } from "./random";

it("4인 300판이 끝까지 진행되고 비밀이 지켜진다", () => playRandomGames(4), 60000);
