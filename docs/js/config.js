// 배포 전에 정할 값과 동작 기준을 한곳에 모았다.
export const CONFIG = {
  // --- 아직 정해지지 않은 값 (비워 두면 해당 요소를 화면에서 숨긴다) ---
  SITE_URL: 'https://jisu9483.github.io/poke_address/',      // 공식 주소. 예: 'https://example.kr/'  (tools/set-domain.mjs가 채운다)
  CONTACT_URL: '',   // 문의 링크. 예: 'mailto:...' 또는 문의 양식 주소
  DONATE_URL: '',    // 후원 링크 (복귀 화면)

  // --- 동작 기준 ---
  CONFIRM_FRAMES: 2,              // 같은 번호가 연속 몇 번 읽혀야 확정하는지
  SCAN_TIMEOUT_MS: 10000,         // 이 시간 동안 못 읽으면 직접 입력으로 안내
  SCAN_MIN_INTERVAL_MS: 300,      // 프레임 사이 최소 간격
  FRAME_MAX_SIDE: 960,            // 인식에 넘기는 화면의 긴 변
  LAUNCH_FALLBACK_MS: 1500,       // 앱 열기 버튼 뒤에도 페이지가 보이면 복사 완료 안내로 물러서는 시간
  RETURN_WINDOW_MS: 30 * 60 * 1000, // 은행 앱에서 돌아온 것으로 보는 최대 시간

  COPY_WITH_BANK: false,          // true면 "은행 번호" 형태로 복사 (은행 앱 감지 시험 뒤 결정)
  TOSS_PREFILL: true,             // 토스를 계좌·은행이 채워진 송금 화면으로 여는 비공식 형식 사용

  // --- 인식 모델 파일 (용량은 진행률 계산용) ---
  MODEL_VERSION: 'v1',
  MODEL_FILES: [
    { key: 'wasm', url: 'vendor/ort-wasm-simd-threaded.wasm', size: 14848852 },
    { key: 'det', url: 'models/det.onnx', size: 4745517 },
    { key: 'rec', url: 'models/rec_ko.onnx', size: 13401252 },
    { key: 'dict', url: 'models/dict_ko.txt', size: 47451 },
  ],
  DOWNLOAD_MB: 17,                // 안내 문구에 쓰는 실제 전송량 (GitHub Pages가 압축해 보낸 크기를 잰 값)
};
