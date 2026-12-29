# 우리 내일 뭐할까

휴대폰이 없던 시절처럼 말없이 약속을 맞추는 3~4인 게임입니다.

**게임 하기: https://njs1541.github.io/what-to-do-tomorrow/**

- [요구사항](docs/요구사항.md)
- [설계](docs/설계.md)

## 실행

Node.js가 필요합니다.

```bash
npm install
npm run dev
```

| 주소 | 용도 |
|---|---|
| `http://localhost:5173/?lab` | 한 화면에서 폰 3~4대를 나란히 놓고 시험 |
| `http://localhost:5173/` | 실제 화면. 서로 다른 기기도 방 코드로 연결됨(인터넷 필요) |

## 업데이트 올리기

1. [src/versions.json](src/versions.json) 맨 위에 새 버전, 날짜, 바뀐 점을 적습니다. 기능이 늘면 가운데 숫자를, 고치기만 했으면 끝 숫자를 올립니다.
2. `main` 브랜치에 올립니다. 시험을 거쳐 "업데이트 중" 안내가 먼저 나가고, 이어서 새 버전이 GitHub Pages에 배포됩니다.

버전을 올리지 않으면 배포가 멈추고 공개된 사이트는 그대로 남습니다. `docs`, `art`, `bgm`, 마크다운 문서만 바꾸면 배포하지 않습니다.

방 코드로 서로를 찾을 때 [PeerJS](https://peerjs.com) 공개 서버를 사용합니다.

## 배경음악

`bgm/claude`(A)와 `bgm/gemini`(B)에 `home`, `lobby`, `plan`, `play`, `lunch`, `result`, `hit`, `miss`, `none`, `win` 이름의 ogg, mp3, wav, m4a 파일을 넣고 `npm run bgm`을 실행합니다(FFmpeg 필요). 두 쪽의 음량을 맞춘 파일이 `src/ui/bgm`에 생깁니다. `bgm/비교.html`에서 나란히 들어 볼 수 있습니다.

## 시험과 빌드

```bash
npm test
npm run build
```
