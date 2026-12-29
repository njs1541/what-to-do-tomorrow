// 배포할 사이트를 만든다: node scripts/site.mjs <지금 공개된 주소> [커밋]
//   site/    새 버전. 하던 게임을 마칠 수 있게 이전 버전도 old/버전/ 에 남긴다.
//   notice/  지금 공개된 사이트에 "업데이트 중" 표시만 더한 것. 먼저 올린다.
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** 남겨 둘 이전 버전 수 */
const KEEP = 2;
/** 배포가 실패해도 이 시간이 지나면 "업데이트 중"이 풀린다. */
const NOTICE_MS = 10 * 60 * 1000;

export function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

export async function makeSite({ dist, out, live, commit, version, now = Date.now() }) {
  const get = async (file) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${live}${file}?t=${now}`, { signal: AbortSignal.timeout(30_000) });
        if (r.ok) return Buffer.from(await r.arrayBuffer());
        if (r.status === 404) return null;
        throw new Error(`${file}: ${r.status}`);
      } catch (e) {
        if (i >= 2) throw e;
        await new Promise((done) => setTimeout(done, 1000));
      }
    }
  };
  const put = async (dir, file, data) => {
    const to = path.resolve(out, dir, file);
    if (!to.startsWith(path.resolve(out, dir) + path.sep)) throw new Error(`잘못된 경로: ${file}`);
    await mkdir(path.dirname(to), { recursive: true });
    await writeFile(to, data);
  };
  const json = async (file) => JSON.parse((await get(file)) ?? "null");

  await rm(path.join(out, "site"), { recursive: true, force: true });
  await rm(path.join(out, "notice"), { recursive: true, force: true });

  const status = await json("status.json");
  // 같은 커밋을 다시 배포하는 것은 업데이트가 아니다.
  const again = !!status && status.commit === commit && status.version === version;
  if (status && !again && !newer(version, status.version))
    throw new Error(`버전 ${version}은(는) 공개된 ${status.version}보다 높아야 해요. src/versions.json 맨 위에 새 버전과 바뀐 점을 적어 주세요.`);

  const files = { [version]: await readdir(path.join(dist, "assets")) };
  const old = !status ? [] : (again ? status.old : [status.version, ...status.old]).slice(0, KEEP);
  await cp(dist, path.join(out, "site"), { recursive: true });

  if (status) {
    const liveFiles = await json("files.json");
    const pages = new Map([["index.html", await get("index.html")]]);
    for (const v of status.old) pages.set(`old/${v}/index.html`, await get(`old/${v}/index.html`));
    const names = [...new Set(Object.values(liveFiles).flat())];
    const assets = new Map();
    const queue = [...names];
    await Promise.all(Array.from({ length: 12 }, async () => {
      for (let n; (n = queue.pop()); ) assets.set(n, await get(`assets/${n}`));
    }));
    for (const [n, data] of [...pages, ...assets]) if (!data) throw new Error(`공개된 사이트에 ${n} 파일이 없어요.`);

    for (const v of old) {
      files[v] = liveFiles[v];
      const page = v === status.version ? pages.get("index.html").toString().replaceAll('"./assets/', '"../../assets/') : pages.get(`old/${v}/index.html`);
      await put("site", `old/${v}/index.html`, page);
      for (const n of files[v]) await put("site", `assets/${n}`, assets.get(n));
    }
    if (!again) {
      for (const [n, data] of pages) await put("notice", n, data);
      for (const [n, data] of assets) await put("notice", `assets/${n}`, data);
      await put("notice", "files.json", JSON.stringify(liveFiles));
      await put("notice", "status.json", JSON.stringify({ ...status, updating: { version, until: now + NOTICE_MS } }));
    }
  }
  await put("site", "files.json", JSON.stringify(files));
  await put("site", "status.json", JSON.stringify({ version, commit, updating: null, old }));
  return { notice: !!status && !again, old, ...(status && { liveCommit: status.commit }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [live, commit = ""] = process.argv.slice(2);
  const [{ version }] = JSON.parse(await readFile("src/versions.json", "utf8"));
  const r = await makeSite({ dist: "dist", out: "release", live: live.replace(/\/*$/, "/"), commit, version });
  console.log(`버전 ${version}, 남긴 이전 버전: ${r.old.join(", ") || "없음"}, 업데이트 안내: ${r.notice ? "올림" : "없음"}`);
  if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, `notice=${r.notice}\nlive_commit=${r.liveCommit ?? ""}\n`, { flag: "a" });
}
