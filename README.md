# 콕찍

종이에 적힌 계좌번호를 카메라로 비추면 읽어서 복사하고 은행 앱을 열어 주는 모바일 웹사이트. 서버·DB·분석 도구가 없는 정적 사이트다.

## 폴더

| 경로 | 내용 |
| --- | --- |
| `docs/` | 배포 폴더. GitHub Pages에서 이 폴더를 그대로 내보낸다 (빌드 단계 없음) |
| `docs/js/banks.js` | 은행 이름 사전, 번호 형식 추정 규칙, 은행 앱 주소 목록. 주소가 바뀌면 여기만 고친다 |
| `docs/js/config.js` | 도메인·문의·후원 주소와 동작 기준(확정 프레임 수, 제한 시간 등) |
| `docs/js/parser.js` | 인식된 글자에서 은행·계좌 후보를 찾는 규칙 |
| `docs/js/ocr-core.js`, `ocr-worker.js` | 글자 인식 (PP-OCR 모델을 브라우저에서 실행) |
| `tests/` | 단위 시험, 브라우저 시험, 합성 팻말 생성기 |
| `tools/set-domain.mjs` | 도메인이 정해지면 메타 태그와 설정을 한 번에 바꾼다 |

## 실행과 시험

```sh
npm install
npx playwright install chromium webkit
npm run serve          # http://localhost:4173 (컴퓨터 브라우저에서 웹캠으로 확인 가능)
npm test               # 단위 시험 + 브라우저 시험
node tests/tools/make-signs.mjs && node tests/tools/bench-ocr.mjs   # 합성 팻말 인식 정확도·속도
node tests/tools/shots.mjs                                          # 화면별 스크린샷
```

폰에서 확인하려면 HTTPS 주소가 필요하다(카메라는 HTTPS에서만 켜진다). GitHub Pages에 올린 뒤 확인한다.

## 배포 전에 정할 것

- 도메인: `node tools/set-domain.mjs https://주소/`
- `docs/js/config.js`의 `CONTACT_URL`(문의), `DONATE_URL`(후원). 비어 있으면 화면에서 숨긴다
- 광고: `docs/return.html`의 `#ad-slot` 안에만 광고 코드를 넣고 `hidden`을 뺀다. 다른 페이지에는 넣지 않는다
- 화면 문구나 은행 이름을 바꾸면 `sh tests/tools/subset-font.sh Jua-Regular.ttf`로 글꼴을 다시 만든다

## 실제 폰에서 확인해야 하는 것

자동 시험으로는 확인할 수 없는 항목이다.

- [ ] 실제 손글씨 팻말 20곳 이상에서 인식률, 프레임당 인식 시간 (기준: 1초 안팎, 수정 없이 맞는 비율 80% 이상)
- [ ] 첫 방문에서 모델을 받는 시간 (이동통신 기준, 약 17MB)
- [ ] 카카오톡·인스타그램·네이버 앱 안에서 열었을 때 기본 브라우저로 넘어가는지 (아이폰, 안드로이드)
- [ ] 은행 앱별 열림 여부: 토스, 카카오뱅크, KB스타뱅킹, 우리WON뱅킹, 씨티모바일
- [ ] 토스 송금 주소(`supertoss://send?bank=…&accountNo=…`)가 계좌와 은행을 채워 여는지, 은행 표기(`banks.js`의 `toss` 값)가 맞는지. 안 되면 `config.js`의 `TOSS_PREFILL`을 `false`로
- [ ] 은행 앱이 복사한 계좌번호를 감지하는지 (숫자만 복사하는 현재 형식 기준)
- [ ] 아이폰에서 앱이 설치되지 않았을 때 뜨는 오류 창과 그 뒤 화면
- [ ] 손전등 버튼 (지원 기기에서만 보임), 뒤로 가기, 은행 앱에 다녀온 뒤 복귀 화면
