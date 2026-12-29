// bgm/claude(A), bgm/gemini(B)의 곡을 같은 음량의 ogg로 바꿔 src/ui/bgm/{a,b}/ 에 넣는다: npm run bgm (ffmpeg 필요)
// 브라우저가 파일 맨 끝을 조금 잘라먹기도 해서, 반복 음악은 끝에 첫 0.2초를 덧붙이고 되돌아갈 지점을 loops.json에 적는다.
// 한쪽이 더 크면 그쪽이 좋게 들리기 쉬우므로 음량을 맞춘다. 전체에 같은 크기만 더해 반복 지점은 그대로다.
import { execFile } from "node:child_process";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const LOOPS = ["home", "lobby", "plan", "play", "lunch", "result"];
const STINGS = ["hit", "miss", "none", "win"];
const SIDES = { a: "claude", b: "gemini" };
const LUFS = -16, PEAK = -1;
const run = (args) => promisify(execFile)("ffmpeg", ["-hide_banner", "-y", ...args], { maxBuffer: 1 << 26 }).then((r) => r.stderr);

const loops = {};
async function make(side, id) {
  const dir = path.join("bgm", SIDES[side]);
  const found = (await readdir(dir)).filter((f) => new RegExp(`^${id}\\.(ogg|mp3|wav|m4a)$`, "i").test(f));
  const out = path.join("src/ui/bgm", side, `${id}.ogg`);
  await rm(out, { force: true });
  if (!found.length) return `${side} ${id}: 없음`;
  const times = await Promise.all(found.map(async (f) => (await stat(path.join(dir, f))).mtimeMs));
  const src = path.join(dir, found[times.indexOf(Math.max(...times))]);
  // 짧은 음악은 앞뒤의 조용한 부분을 잘라 화면과 맞춘다. 반복 음악은 길이를 바꾸면 이음매가 어긋나므로 두지 않는다.
  const cut = STINGS.includes(id)
    ? "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse,"
    : "";
  // 짧은 음악은 측정 구간(0.4초)이 모자라지 않게 뒤에 빈 소리를 붙여 잰다.
  const log = await run(["-i", src, "-af", `${cut}apad=pad_dur=${cut ? 1 : 0},ebur128=peak=true`, "-f", "null", "-"]);
  const loud = Number(log.match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s)/)[1]);
  const peak = Number(log.match(/Peak:\s+(-?[\d.]+) dBFS(?![\s\S]*Peak:)/)[1]);
  const gain = Math.min(LUFS - loud, PEAK - peak);
  const vol = `volume=${gain.toFixed(2)}dB`;
  if (!cut) {
    const raw = await promisify(execFile)("ffmpeg", ["-v", "quiet", "-i", src, "-ar", "48000", "-ac", "1", "-f", "s16le", "-"], { maxBuffer: 1 << 28, encoding: "buffer" });
    loops[`${side}/${id}`] = raw.stdout.length / 2 / 48000;
  }
  const graph = cut
    ? `[0:a:0]${cut}${vol}[o]`
    : `[0:a:0]aresample=48000,asetpts=N/SR/TB,${vol},asplit[x][y];[y]atrim=end=0.2[t];[x][t]concat=n=2:v=0:a=1[o]`;
  await run(["-i", src, "-filter_complex", graph, "-map", "[o]", "-map_metadata", "-1", "-ar", "48000", "-ac", "2", "-c:a", "libvorbis", "-q:a", "3", out]);
  const { size } = await stat(out);
  return `${side} ${id}: ${loud} LUFS → ${(loud + gain).toFixed(1)} LUFS, ${Math.round(size / 1024)}KB`;
}

for (const side of Object.keys(SIDES)) await mkdir(path.join("src/ui/bgm", side), { recursive: true });
const jobs = Object.keys(SIDES).flatMap((s) => [...LOOPS, ...STINGS].map((id) => [s, id]));
const lines = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j; (j = jobs.shift()); ) lines.push(await make(...j));
}));
await writeFile("src/ui/bgm/loops.json", JSON.stringify(Object.fromEntries(Object.entries(loops).sort()), null, 2) + "\n");
console.log(lines.sort().join("\n"));
