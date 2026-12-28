// Windows에서 드라이브 문자가 소문자(c:)인 경로로 실행하면 Vitest가 실패하므로 실제 경로로 바꿔 실행한다.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";

const cwd = realpathSync.native(".").replace(/^[a-z]:/, (d) => d.toUpperCase());
const r = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(r.status ?? 1);
