// 카메라를 켜고, 가이드 박스 안의 화면을 주기적으로 읽어, 같은 번호가 연속으로 나오면 확정한다.
import { CONFIG } from './config.js';
import * as ocr from './ocr.js';
import { parseLines } from './parser.js';
import { createTracker } from './confirm.js';

export class CameraError extends Error {
  constructor(kind, cause) {
    super(kind);
    this.kind = kind; // 'denied' | 'nocamera' | 'unsupported' | 'busy'
    this.cause = cause;
  }
}

export function createScanner({ video, guide, onStatus, onConfirmed, onTimeout, onTorch, onQr }) {
  let stream = null;
  let track = null;
  let running = false;
  let session = 0;
  let timer = null;
  let deadline = 0;
  let extended = false;
  let torchOn = false;
  let qrDetector = null;
  let qrTick = 0;
  const tracker = createTracker(CONFIG.CONFIRM_FRAMES);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  async function start() {
    stop();
    const my = ++session;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new CameraError('unsupported');
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    } catch (err) {
      const name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') throw new CameraError('denied', err);
      if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') throw new CameraError('nocamera', err);
      if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') throw new CameraError('busy', err);
      throw new CameraError('unsupported', err);
    }
    if (my !== session) {
      // 켜지는 사이에 화면을 떠났다
      s.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = s;
    track = s.getVideoTracks()[0] || null;
    video.srcObject = s;
    try {
      await video.play();
    } catch { /* 자동 재생이 막혀도 프레임은 그릴 수 있는 경우가 있다 */ }
    if (my !== session) return;

    let caps = {};
    try {
      caps = track && track.getCapabilities ? track.getCapabilities() : {};
    } catch { /* 지원하지 않는 브라우저 */ }
    torchOn = false;
    onTorch && onTorch({ supported: !!caps.torch, on: false });
    if (track) track.addEventListener('ended', () => { if (my === session) stop(); });

    try {
      qrDetector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    } catch { qrDetector = null; }

    running = true;
    extended = false;
    tracker.reset();
    deadline = Date.now() + CONFIG.SCAN_TIMEOUT_MS;
    onStatus && onStatus({ phase: 'searching', streak: 0, candidate: null });
    loop(my);
  }

  function stop() {
    session++;
    running = false;
    clearTimeout(timer);
    timer = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    track = null;
    try {
      video.pause();
      video.srcObject = null;
    } catch { /* 무시 */ }
  }

  async function setTorch(on) {
    if (!track) return false;
    try {
      await track.applyConstraints({ advanced: [{ torch: !!on }] });
      torchOn = !!on;
    } catch { /* 켜지지 않으면 그대로 둔다 */ }
    onTorch && onTorch({ supported: true, on: torchOn });
    return torchOn;
  }

  // 화면에 보이는 가이드 박스가 영상의 어느 부분인지 계산해 잘라낸다.
  function grab() {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    const vr = video.getBoundingClientRect();
    const gr = guide.getBoundingClientRect();
    if (!vr.width || !vr.height) return null;
    const scale = Math.max(vr.width / vw, vr.height / vh); // object-fit: cover
    const offX = (vw * scale - vr.width) / 2;
    const offY = (vh * scale - vr.height) / 2;
    let sx = (gr.left - vr.left + offX) / scale;
    let sy = (gr.top - vr.top + offY) / scale;
    let sw = gr.width / scale;
    let sh = gr.height / scale;
    sx = Math.max(0, sx);
    sy = Math.max(0, sy);
    sw = Math.min(vw - sx, sw);
    sh = Math.min(vh - sy, sh);
    if (sw < 16 || sh < 16) return null;
    const k = Math.min(1, CONFIG.FRAME_MAX_SIDE / Math.max(sw, sh));
    const dw = Math.max(16, Math.round(sw * k));
    const dh = Math.max(16, Math.round(sh * k));
    canvas.width = dw;
    canvas.height = dh;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
    const img = ctx.getImageData(0, 0, dw, dh);
    return { data: img.data, width: dw, height: dh };
  }

  async function checkQr() {
    if (!qrDetector || !onQr) return;
    if (++qrTick % 3 !== 0) return;
    try {
      const found = await qrDetector.detect(video);
      if (found && found.length) onQr();
    } catch { /* 무시 */ }
  }

  async function loop(my) {
    if (my !== session || !running) return;
    const began = Date.now();
    let candidates = [];
    try {
      const frame = grab();
      if (frame) {
        const res = await ocr.recognize(frame);
        if (my !== session) return;
        candidates = parseLines(res.lines).candidates;
        checkQr();
      }
    } catch {
      if (my !== session) return;
    }

    const { confirmed, streak, candidate } = tracker.push(candidates);
    if (confirmed) {
      running = false;
      onStatus && onStatus({ phase: 'confirmed', streak, candidate: confirmed[0] });
      onConfirmed && onConfirmed(confirmed);
      return;
    }
    onStatus && onStatus({ phase: streak ? 'checking' : 'searching', streak, candidate });

    if (Date.now() > deadline) {
      if (streak && !extended) {
        // 막 읽기 시작했다면 한 번만 조금 더 기다린다
        extended = true;
        deadline = Date.now() + 2500;
      } else {
        running = false;
        onTimeout && onTimeout();
        return;
      }
    }
    const wait = Math.max(0, CONFIG.SCAN_MIN_INTERVAL_MS - (Date.now() - began));
    timer = setTimeout(() => loop(my), wait);
  }

  return { start, stop, setTorch, get torchOn() { return torchOn; }, get active() { return !!stream; } };
}
