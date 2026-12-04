// 인식 워커를 다루는 창구. 화면 쪽은 이 파일만 쓴다.
import { CONFIG } from './config.js';

let worker = null;
let state = 'idle'; // idle | loading | ready | error
let progress = { loaded: 0, total: 1, cached: false };
let errorMessage = '';
const listeners = new Set();
const pending = new Map();
let seq = 0;

function emit() {
  for (const fn of listeners) fn(status());
}

export function status() {
  return { state, percent: Math.floor((100 * progress.loaded) / progress.total), cached: progress.cached, error: errorMessage };
}

export function onStatus(fn) {
  listeners.add(fn);
  fn(status());
  return () => listeners.delete(fn);
}

// 모델 내려받기를 시작한다. 이미 받는 중이거나 끝났으면 아무 일도 하지 않는다.
export function preload() {
  if (state === 'loading' || state === 'ready') return;
  state = 'loading';
  errorMessage = '';
  progress = { loaded: 0, total: 1, cached: false };
  emit();
  try {
    worker = new Worker(new URL('./ocr-worker.js', import.meta.url), { type: 'module' });
  } catch (err) {
    fail(err);
    return;
  }
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') {
      progress = { loaded: m.loaded, total: m.total, cached: m.cached };
      emit();
    } else if (m.type === 'ready') {
      state = 'ready';
      progress = { ...progress, loaded: progress.total };
      emit();
    } else if (m.type === 'result') {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (p) p.resolve(m);
    } else if (m.type === 'error') {
      if (m.phase === 'init') {
        fail(m.message);
      } else {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (p) p.reject(new Error(m.message));
      }
    }
  };
  worker.onerror = (e) => fail(e.message || 'worker error');
  worker.postMessage({
    type: 'init',
    files: CONFIG.MODEL_FILES,
    version: CONFIG.MODEL_VERSION,
    base: new URL('../', import.meta.url).href,
  });
}

function fail(err) {
  state = 'error';
  errorMessage = String((err && err.message) || err);
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const p of pending.values()) p.reject(new Error(errorMessage));
  pending.clear();
  emit();
}

export function retry() {
  if (state === 'error') {
    state = 'idle';
    preload();
  }
}

// 화면 한 장을 읽는다. image: {data: Uint8ClampedArray, width, height}
export function recognize(image) {
  if (state !== 'ready' || !worker) return Promise.reject(new Error('not ready'));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ type: 'frame', id, image }, [image.data.buffer]);
  });
}
