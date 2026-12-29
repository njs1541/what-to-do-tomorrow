// "업데이트 중" 사이트를 먼저 올린다: node scripts/deploy-notice.mjs <artifact id>
// deploy-pages 동작은 커밋 하나를 한 번 올리는 용도라, 다른 이름으로 배포하려고 API를 직접 부른다.
const { ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN, GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_SHA, GH_TOKEN } = process.env;
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const call = async (url, token, body) => {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${new URL(url).pathname}: ${r.status} ${await r.text()}`);
  return r.json();
};

const { value: oidc_token } = await call(ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN);
const api = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/pages/deployments`;
const made = await call(api, GH_TOKEN, {
  artifact_id: Number(process.argv[2]),
  pages_build_version: `${GITHUB_SHA}-notice-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}`,
  oidc_token,
});
const id = made.id ?? made.status_url.split("/").pop();
for (let i = 0; ; i++) {
  await wait(5);
  const { status } = await call(`${api}/${id}`, GH_TOKEN);
  console.log(status);
  if (status === "succeed") break;
  if (/^deployment_(failed|content_failed|cancelled|lost)$/.test(status) || i >= 36) throw new Error(`안내 배포 실패: ${status}`);
}
// 대기실과 홈 화면이 10초마다 확인하므로, 모두 안내를 볼 시간을 둔다.
await wait(30);
