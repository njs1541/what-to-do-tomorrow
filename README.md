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

`main` 브랜치에 올리면 시험을 거쳐 GitHub Pages에 자동으로 배포됩니다.

방 코드로 서로를 찾을 때 [PeerJS](https://peerjs.com) 공개 서버를 사용합니다.

## 시험과 빌드

```bash
npm test
npm run build
```
