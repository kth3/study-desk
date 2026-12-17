# 검증과 재현

Node.js 24 이상, npm을 사용합니다. 개발 환경에서는 프로젝트 루트에서 실행합니다.

```powershell
npm ci --ignore-scripts
npm run check
npm test
npm run build
npx playwright install chromium
npm run e2e
powershell -NoProfile -ExecutionPolicy Bypass -File tests/native.ps1
npm run release
```

- **단위·저장 테스트**: SQLite 트랜잭션, 답안 선저장, 힌트와 대화 재개, 동시 수정·중단·중복, FSRS, 백업 재생, 자료 선택, 외부 코치의 상태 전이와 오래된 입력, 사용량 형식, 웹·자막 대조를 검사합니다.
- **브라우저 데모**: 가상 과목을 5가지 화면 너비에서 엽니다. 오답 → 힌트 → 새 대화와 페이지 새로고침 → 통과 → 일지·복습·백업·보관·복원을 검사합니다. 데모는 AI 응답을 사용하지 않습니다.
- **Windows Native Messaging**: 별도 Chrome for Testing 프로필과 임시 등록명, 가상 CLI로 시험합니다. 실행 후 이번 테스트가 만든 등록만 원복합니다. 시간 가속으로 5분 갱신과 수동 갱신에 모델 요청이 없는지 확인하며, 중지·Codex→Claude 전환·외부 코치 결과 반영도 검사합니다. 실제 개인정보나 로그인은 필요 없습니다.
- **실제 Codex**: 별도로 `tests/native.ps1 -RealCodex`를 실행하면 구독 사용량이 발생합니다. 해당 계정에서 테스트 모델을 쓸 수 있어야 합니다. 설치한 브라우저 확장에서 가상 산술평균 수업 생성, 출처 확인, 오답, 힌트, 대화 및 탭 재개, 통과, 진도와 일지, 실제 사용량 창 조회를 시험했습니다. 외부 검색과 모델 응답은 매번 달라질 수 있습니다.
- **범위**: Claude Code는 CLI 실행 파일 및 비로그인 상태 확인과 모의 응답 검증까지입니다. 실제 Claude 수업, 개인 Dot의 실행 및 알림, 영상 화면 판독은 검증하지 않았습니다. [CS50 HTML](https://cs50.harvard.edu/x/2025/shorts/html/)의 공개 자막과 영상 ID를 대조해 [1분 14초](https://www.youtube.com/watch?v=YK78KhMf7bs&t=74s) 링크가 생성되는 것은 따로 확인했습니다.

릴리스는 허용 목록으로만 구성합니다. 릴리스 ZIP을 별도 디렉터리에 푼 뒤 `tests/native.ps1 -Package <Install.ps1이 있는 폴더>`로 같은 설치 테스트를 실행할 수 있습니다. 테스트 산출물과 로컬 데이터는 커밋하지 않습니다.
