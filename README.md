# Holdem

현재 운영 기준은 **Cloudflare Workers + Durable Objects + D1**이다.

- 사이트: https://holdem-cloudflare.loong-kid.workers.dev
- 레인지 트레이너: https://holdem-cloudflare.loong-kid.workers.dev/trainer/
- 서버 버전: `v38-cloudflare`, `/health`에서 확인.
- 기존 Render + Supabase 버전은 `../Holdem`의 `main`과
  `backup/render-supabase-v37-20261023`에 보존한다.
- Cloudflare 개발 브랜치: `cloudflare-migration`. `main`은 기존 Render 배포와
  연결되어 있으므로 Cloudflare 작업을 무심코 main에 합쳐 기존 서버를 바꾸지 않는다.
- 2026-10-23 승인한 디자인 시안을 입장·테이블·설정/복기 화면에 적용했다.
  정적 화면 리비전은 `39`; 게임 서버 버전은 `v38-cloudflare`를 유지한다.
  원본 시안은 `design-preview/`에 보존하며 운영 빌드에는 포함하지 않는다.
- 브랜치·커밋·배포의 차이는 [Git과 배포 안내](docs/git-and-deployments.md)를 참고한다.

## Cloudflare 개발·배포

필요 도구: Node.js, uv. 저장소에서 다음을 실행한다.

```powershell
npm.cmd install
uv sync --group test
py tools/cloudflare_manage.py dev
```

`dev`는 정적 자산·Python 패키지를 준비하고 로컬 D1 스키마를 적용한 뒤
http://127.0.0.1:8787 에서 실제 Cloudflare 런타임을 실행한다.
프로젝트에 고정한 uv/Workers 도구를 사용하므로 전역 uv를 바꾸지 않는다.

```powershell
npm.cmd exec wrangler -- login
py tools/cloudflare_manage.py deploy
```

`deploy`는 D1 마이그레이션 확인 후 Worker와 정적 파일을 함께 배포한다.
다른 계정에서는 먼저 D1을 생성하고 `wrangler.jsonc`의 DB ID를 바꿔야 한다.
인증 비밀값은 저장소에 넣지 않는다. Cloudflare 빌드는 원본 PDF·백업·개발 도구를 포함하지 않는다.

```powershell
uv run --group test python -m unittest discover -s tests -p "test_*.py"
uv run --group test python tests/cloudflare_integration.py
uv run --group test python tests/cloudflare_browser.py http://127.0.0.1:8787
uv run --group test python tests/theme_browser.py http://127.0.0.1:8787
```

브라우저 검증은 설치된 Chrome을 사용한다. 통합 검증은 별도 로컬 저장 경로에서
실제 workerd 재시작·D1 장애·영구 대기열 복구를 확인한다.
브라우저 검증은 지정한 주소의 고유한 테스트 방에서 6핸드를 만든다.
`theme_browser.py`는 실제 엔진이 만든 2·6·9인 상태를 브라우저에서만 렌더링한다.
8개 화면 폭과 종목/스트리트 144개 조합의 가로 넘침·좌석/보드 겹침을 검사하며,
게임방 연결이나 운영 DB 쓰기는 하지 않는다.

## 데이터와 복구

Supabase의 332핸드·7개 방을 전체 백업하고 D1에 이관했다(2026-10-23).
원본 식별 키와 이벤트 SHA256 및 운영 HTTP 조회 결과의 모든 메타데이터·이벤트를 대조했다.
원본 파일은 `../Holdem/backups/20261023-render-supabase-v37/holdem-all-hands.json`,
해시·건수는 같은 폴더의 `database-manifest.json`에 있다. 백업에는 개인 카드가 있으므로 공개하지 않는다.

```powershell
py tools/import_legacy.py <전체백업.json> --remote
```

가져오기는 원본 ID로 중복을 막고 이벤트 해시를 검증한다.
진행 중인 게임은 Durable Object에 저장하고, 완료 핸드는 영구 outbox를 거쳐 D1에 저장한다.
D1 장애 중에도 outbox를 유지해 재시도한다. 새 핸드 번호는 테이블 세션 ID와 함께 식별한다.
대용량 복기/GTO 연산은 게임방과 다른 Durable Object에서 처리한다.

기존 Render와 새 Cloudflare의 진행 중인 방·새 기록은 실시간 동기화하지 않는다.
전환 이후에는 새 Cloudflare 주소로 함께 접속한다. 기존 버전으로 돌아갈 때는 새 기록도 별도로 백업한다.
트레이너 점수는 기존과 같이 브라우저 localStorage이며 도메인이 달라지면 별도 기록으로 시작한다.

세부 설계는 [Cloudflare 이전 문서](docs/cloudflare-migration.md)를 참고한다.

---

아래는 기존 Render 버전의 구조·실행 참고다. 해당 서버의 원래 의존성은
`legacy/requirements-render.txt`에 남겨두었다.

웹 멀티플레이 텍사스 홀덤 (No-Limit). Python FastAPI + WebSocket 백엔드, vanilla JS 프론트.
같은 방 이름으로 접속한 사람들이 한 테이블에서 같이 플레이한다.

## 구조

```
poker/
  cards.py       카드 & 덱
  evaluator.py   7장 -> 최강 5장 핸드 평가
  game.py        게임 엔진 (블라인드~쇼다운, 사이드팟). 네트워크와 무관한 순수 로직
server.py        FastAPI + WebSocket (방 관리 + 상태 브로드캐스트)
static/          index.html / style.css / app.js (포커 테이블 UI)
```

서버가 게임의 single source of truth. 각 브라우저는 상태를 받아 그리기만 한다.
본인 홀카드는 본인에게만 전송되어 상대가 볼 수 없다.

## 레인지 트레이너

입장 화면의 **레인지 트레이너**, 게임 상단의 **레인지 연습** 버튼으로 `/trainer/`를 새 탭에서 연다. 방 입장이나 암호 없이 사용할 수 있다. 원래 홀덤 탭의 WebSocket은 유지된다.

- 토너먼트 프리플랍 단일 핸드 8단계와 오픈 레인지 그리기, 174개 차트 출제 + 전체 177개 차트 라이브러리.
- 오픈·푸시/폴드·오픈 대응·리잼/리잼콜·헤즈업·블라인드 배틀·BB 디펜스·공격적 블라인드 상대 BTN 전략.
- 기존 경계 핸드 가중 출제와 오답 복습, 후속 3벳/4벳/림프 대응, 칩 EV 해설을 그대로 사용.
- 학습 기록은 사이트를 연 브라우저의 localStorage에 개인별로 저장된다. 계정·기기 간 동기화는 없다. 로컬 파일(`file://`)에서 쌓은 기록은 웹사이트 저장소와 별개다.

원본 앱은 `../range-trainer`, 배포용 파일은 `trainer/`. 원본 수정 후 `py sync_trainer.py`로 동기화하고 `py sync_trainer.py --check`로 확인한다. 배포 저장소에 실행 파일·차트 데이터·승률표가 포함되어, Render는 형제 프로젝트 없이 이 저장소만으로 실행한다. 원본 PDF·핸드 히스토리·로컬 테스트 스크린샷은 묶지 않는다.

전체 차트 목록은 UTG → UTG+1 → UTG+2 → MP → HJ → CO → BTN → SB → BB 순이다. 같은 포지션에서는 테이블 유형·상황별로 묶고 상대 포지션과 스택 순으로 정렬한다. 검색과 차트 휠 탐색도 이 순서를 유지하며 퀴즈 출제 순서에는 영향을 주지 않는다.

전체 차트의 상황 버튼으로 오픈 후 3벳 대응, 3벳 후 4벳 대응, 올인 대응, 림프 후 대응을 확인한다. 원본에 조건이 있으면 IP/OOP와 상대 레이즈 크기를 구분한다. 기본은 원본 표기 기준이며 퀴즈의 맥락 추론을 켜면 추가된 칸에 점선을 표시한다. 어두운 칸은 선행 액션 범위 밖이고 빗금은 대응 기록이 없는 핸드다. 밸류·블러프가 명시된 일반 4벳만 각각 구분한다. 후속 차트의 비율은 선행 액션의 가중 콤보 합계 기준이다. 단일 핸드 후속 퀴즈 해설의 비율은 기존 1,326콤보 기준을 유지한다.

스택 상한이 100bb인 차트는 전체 차트에서 100bb까지 선택할 수 있다. 보유한 PDF 중 BB vs CO 전용은 20BB 탭뿐이며 트레이너에서는 15~30bb 구간으로 해석한다. BB vs BTN/CO 공용 자료는 2x, 2.5x, 3x 오픈별 자료이며 100bb 전용 표기가 없다. 검증은 `node tests/trainer_library_follow.cjs`와 `uv run --group test python tests/trainer_library_follow_browser.py [트레이너URL]`로 실행한다.

전체 차트와 문제 해설 차트 바로 위에는 액션별 콤보 수와 전체 1,326콤보 대비 비율을 표시한다. 페어 6·수딧 4·오프수트 12콤보에 차트의 혼합 빈도를 곱하며 스택/오픈 크기를 바꾸면 다시 계산한다. 후속 대응은 선행 액션 빈도도 반영한다. 올인은 일반 레이즈/3벳과 별도이며 기록 없는 조건은 별도로 집계한다. 카드 제거는 적용하지 않는다. 계산 검증: `node tests/trainer_combos.cjs`. 표시 위치 회귀 검증: `uv run --group test python tests/trainer_combos_browser.py [트레이너URL]`.

오픈 대응 첫 액션의 일반 3벳은 밸류, 원본에 명시된 블러프, 블러프 후보, 미분류로 나눈다. 각 비율의 분모는 해당 차트의 일반 3벳 콤보 수다. AA·AKs·AKo·KK·QQ는 일반 3벳 빈도만큼 항상 밸류로 계산한다. 원본에 밸류로 명시되지 않아 고정 기준으로 추가된 핸드는 상세 목록에 따로 표시한다. 나머지 핸드는 원본의 밸류·블러프 표기를 따르며 첫 액션이 추론된 구간은 미분류로 둔다. 후보는 `3B / Fold` 중 낮은 카드가 9 이하이고 수딧 여부가 같으며 높은 카드가 같거나 한 단계 높고 키커가 더 높은 순수 콜이 있을 때만 표시한다. 이 기준은 학습용 추정이다. 4벳 콜·5벳·올인만으로 밸류를 추정하지 않는다. 차트 액션과 채점에는 영향을 주지 않는다.

**오픈 레인지 그리기**는 풀링 기본 차트 21개에서 UTG부터 BTN까지 7개 포지션을 연습한다. 한 자리를 선택하면 고정하고 여러 자리를 선택하면 그 안에서 직전 자리를 제외하고 무작위로 출제한다. 전체 버튼을 누르거나 마지막 선택을 해제하면 7개 자리로 돌아간다. 그리기를 시작할 때 포지션 선택을 브라우저에 저장한다.

유효스택은 10~100bb 정수로 지정하거나 10~19, 20~39, 40~100bb 구간에서 섞는다. 전체 섞기는 세 구간을 같은 확률로 뽑은 다음 구간 안에서 스택을 균등하게 고른다. 일반 레이즈만 고르거나 올인도 함께 고를 수 있다. 클릭·터치·드래그로 선택과 해제를 하고 방향키와 스페이스로도 조작할 수 있다.

**정답 콤보 보기**를 누르면 현재 유효스택과 올인 포함 여부에 맞춰 일곱 포지션별 정답 콤보 수가 표시된다. 같은 버튼으로 다시 가릴 수 있고 매 문제는 숨김 상태로 시작한다. 힌트는 선택 내용과 채점에 영향을 주지 않는다.

제출하면 100점에서 누락 및 초과 콤보마다 1점씩 빼고 최저 0점을 적용한다. 같은 수의 콤보를 서로 바꿔 골라도 두 오류를 모두 센다. 한 판을 한 문제로 기록하고 만점일 때만 정답과 연속 기록을 올린다. 그리기 점수는 별도 유형 `openChart`로 합산하며 배율은 없다. 한 핸드씩 푸는 기존 단계의 숙련도·복습 목록·해금에는 반영하지 않는다. 검증은 `node tests/trainer_chart_quiz.cjs`, `uv run --group test python tests/trainer_chart_quiz_browser.py [트레이너URL]`로 실행한다.

단일 핸드 점수·연속 정답·배율은 8개 유형별로 독립 계산하며, 플레이 상단은 선택한 유형의 점수·연속·정확도를 보여준다. 홈에는 유형별 점수와 전체 합계를 표시한다. 후속 대응은 출제한 부모 유형에 누적한다. 기존 통합 점수는 유형별로 역산할 수 없어 `legacyScore`로 따로 보존하며 유형별 점수는 업데이트 이후부터 누적한다. 기존 학습 횟수·정확도·복습·해금·설정과 `rangeTrainer.v1` 저장 키는 유지한다(`scoreVersion: 2`로 중복 이관 방지).

홈의 **점수 초기화**에서 전체/유형을 선택하거나 플레이 중 **점수 초기화**로 현재 유형만 초기화할 수 있다. 점수·연속 기록만 지우고 학습/해금은 보존한다. 설정의 **학습 기록 전체 초기화**는 기존처럼 학습 기록/해금도 초기화하며 설정은 유지한다. 어느 초기화도 다른 브라우저의 기록을 변경하지 않는다. 검증: `node tests/trainer_scores.cjs`, `uv run --group test python tests/trainer_scores_browser.py [트레이너URL]`(격리된 브라우저 저장소만 사용).

검증: `python -m unittest discover -s tests -p "test_*.py"`; Playwright가 설치된 Python으로 `python tests/trainer_browser.py`(Chrome, 데스크톱/폰). 테스트 서버용 Python은 `SERVER_PYTHON`으로 지정 가능하며 기본은 `.venv/Scripts/python.exe`이다.

## Render 배포

1. 이 코드를 GitHub 저장소에 push.
2. https://render.com 로그인 -> **New +** -> **Web Service** -> GitHub 저장소 선택.
3. 설정:
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn server:app --host 0.0.0.0 --port $PORT`
   - **Instance Type**: Free
4. **Create Web Service** -> 빌드 후 `https://<이름>.onrender.com` 주소 발급.
   누구나 이 주소로 접속해 같이 플레이.

(`render.yaml` 이 있어서 Blueprint 방식으로도 배포 가능.)

> 무료 티어는 일정 시간 미사용 시 잠들고(첫 접속 시 30~60초 콜드스타트),
> 게임 상태가 메모리에 있어 재시작되면 진행 중이던 테이블은 초기화된다. 초기 단계에선 충분.
