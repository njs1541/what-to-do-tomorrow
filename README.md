# 우리 내일 뭐할까

휴대폰이 없던 시절처럼 말없이 약속을 맞추는 3~4인 게임입니다.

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
| `http://localhost:5173/` | 실제 화면. 같은 브라우저의 탭끼리만 방에 들어올 수 있음 |

서로 다른 기기 간 접속은 아직 지원하지 않습니다(설계서 8장의 3단계).

## 시험과 빌드

```bash
npm test
npm run build
```
