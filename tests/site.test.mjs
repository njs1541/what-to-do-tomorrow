import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { makeSite, newer } from "../scripts/site.mjs";

let dir, server, live;
const at = (...p) => path.join(dir, ...p);
const text = (...p) => readFile(at(...p), "utf8");
const json = async (...p) => JSON.parse(await text(...p));

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "site-"));
  await mkdir(at("live"));
  server = createServer(async (req, res) => {
    try {
      res.end(await readFile(at("live", new URL(req.url, "http://x").pathname)));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  live = `http://127.0.0.1:${server.address().port}/`;
});
afterAll(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

async function release(version, commit = version) {
  await rm(at("dist"), { recursive: true, force: true });
  await mkdir(at("dist", "assets"), { recursive: true });
  await writeFile(at("dist", "index.html"), `<script src="./assets/${version}.js"></script>`);
  await writeFile(at("dist", "assets", `${version}.js`), version);
  await writeFile(at("dist", "assets", "same.webp"), "그림");
  return makeSite({ dist: at("dist"), out: at("release"), live, commit, version, now: 1000 });
}
async function publish() {
  await rm(at("live"), { recursive: true, force: true });
  await cp(at("release", "site"), at("live"), { recursive: true });
}

it("버전을 숫자로 비교한다", () => {
  expect([newer("0.10.0", "0.9.0"), newer("0.4.0", "0.4.0"), newer("0.4.1", "0.5.0")]).toEqual([true, false, false]);
});

it("안내용 사이트와 이전 버전이 남은 새 사이트를 만든다", async () => {
  expect(await release("0.1.0")).toEqual({ notice: false, old: [] });
  await publish();

  expect(await release("0.2.0")).toEqual({ notice: true, old: ["0.1.0"], liveCommit: "0.1.0" });
  expect(await text("release", "notice", "index.html")).toBe(await text("live", "index.html"));
  expect(await json("release", "notice", "status.json")).toMatchObject({ version: "0.1.0", updating: { version: "0.2.0", until: 601_000 } });
  expect(await json("release", "site", "status.json")).toMatchObject({ version: "0.2.0", updating: null, old: ["0.1.0"] });
  expect(await text("release", "site", "old", "0.1.0", "index.html")).toBe(`<script src="../../assets/0.1.0.js"></script>`);
  expect((await readdir(at("release", "site", "assets"))).sort()).toEqual(["0.1.0.js", "0.2.0.js", "same.webp"]);
  await publish();

  await release("0.3.0");
  await publish();
  expect(await release("0.4.0")).toEqual({ notice: true, old: ["0.3.0", "0.2.0"], liveCommit: "0.3.0" });
  expect((await readdir(at("release", "site", "assets"))).sort()).toEqual(["0.2.0.js", "0.3.0.js", "0.4.0.js", "same.webp"]);
  expect(await text("release", "notice", "old", "0.1.0", "index.html")).toContain("0.1.0.js");
});

it("버전을 올리지 않으면 멈추고, 같은 커밋은 안내 없이 다시 올린다", async () => {
  await expect(release("0.3.0", "다른 커밋")).rejects.toThrow("높아야 해요");
  expect(await release("0.3.0")).toEqual({ notice: false, old: ["0.2.0", "0.1.0"], liveCommit: "0.3.0" });
});
