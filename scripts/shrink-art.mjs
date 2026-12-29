// art 폴더의 원본 그림을 화면용 webp로 줄여 src/ui/art에 만든다. 그림을 바꾼 뒤 `npm run art`로 실행한다.
import { mkdir, readdir, stat } from "node:fs/promises";
import { parse } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const from = fileURLToPath(new URL("../art/", import.meta.url));
const to = fileURLToPath(new URL("../src/ui/art/", import.meta.url));
await mkdir(to, { recursive: true });
// 이름이 같고 확장자만 다른 그림이 있으면 가장 최근 것을 쓴다.
const newest = new Map();
for (const f of (await readdir(from)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))) {
  const { mtimeMs } = await stat(from + f);
  const old = newest.get(parse(f).name);
  if (!old || old.mtimeMs < mtimeMs) newest.set(parse(f).name, { f, mtimeMs });
}
const files = [...newest.values()].map((x) => x.f);

/** 빈 여백을 잘라 그림이 꽉 차 보이게 한다. 비율은 정사각형을 지킨다. */
async function subject(path) {
  const { width: W, height: H } = await sharp(path).metadata();
  const { info } = await sharp(path).removeAlpha().trim({ threshold: 40 }).toBuffer({ resolveWithObject: true });
  const side = Math.min(W, H, Math.round(Math.max(info.width, info.height) * 1.08));
  const at = (offset, size, max) => Math.max(0, Math.min(max - side, Math.round(-offset + size / 2 - side / 2)));
  return { left: at(info.trimOffsetLeft, info.width, W), top: at(info.trimOffsetTop, info.height, H), width: side, height: side };
}

const sizes = await Promise.all(files.map(async (f) => {
  const out = `${to}${parse(f).name}.webp`;
  await sharp(from + f).extract(await subject(from + f)).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 70, effort: 6, smartSubsample: true }).toFile(out);
  const { size } = await stat(out);
  console.log(`${f} → ${Math.round(size / 1024)}KB`);
  return size;
}));
console.log(`${files.length}장, 모두 ${(sizes.reduce((a, b) => a + b, 0) / 1048576).toFixed(1)}MB`);
