// 인식 모델을 내려받아 워커 안에서 실행한다. 화면이 멈추지 않게 하기 위해 분리했다.
// 받는 메시지: {type:'init', files, version, base} / {type:'frame', id, image}
// 보내는 메시지: progress, ready, error, result
import { createEngine } from './ocr-core.js';

let engine = null;

async function loadFile(cache, url, onChunk) {
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) {
        const buf = new Uint8Array(await hit.arrayBuffer());
        onChunk(buf.length, true);
        return buf;
      }
    } catch { /* 캐시를 못 쓰면 그냥 받는다 */ }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  let buf;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
      onChunk(value.length, false);
    }
    buf = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { buf.set(c, off); off += c.length; }
  } else {
    buf = new Uint8Array(await res.arrayBuffer());
    onChunk(buf.length, false);
  }
  if (cache) {
    try {
      await cache.put(url, new Response(buf.slice(), { headers: { 'content-type': 'application/octet-stream' } }));
    } catch { /* 저장 공간 부족 등: 다음에 다시 받는다 */ }
  }
  return buf;
}

async function init({ files, version, base }) {
  const cacheName = 'kokjjik-models-' + version;
  let cache = null;
  try {
    if (self.caches) {
      cache = await caches.open(cacheName);
      // 예전 판의 모델은 지운다
      for (const name of await caches.keys()) {
        if (name.startsWith('kokjjik-models-') && name !== cacheName) await caches.delete(name);
      }
    }
  } catch { cache = null; }

  const total = files.reduce((s, f) => s + f.size, 0);
  let loaded = 0;
  let allCached = true;
  const data = {};
  for (const f of files) {
    const url = new URL(f.url, base).href;
    let got = 0;
    data[f.key] = await loadFile(cache, url, (n, cached) => {
      if (!cached) allCached = false;
      got += n;
      loaded += n;
      self.postMessage({ type: 'progress', loaded: Math.min(loaded, total), total, cached: allCached });
    });
    // 실제 크기가 설정과 달라도 진행률이 어긋나지 않게 맞춘다
    loaded += f.size - got;
  }

  const ort = await import(new URL('vendor/ort.wasm.min.mjs', base).href);
  ort.env.wasm.wasmPaths = new URL('vendor/', base).href;
  ort.env.wasm.wasmBinary = data.wasm;
  ort.env.wasm.numThreads = 1; // GitHub Pages는 응답 헤더를 바꿀 수 없어 여러 스레드를 쓸 수 없다
  ort.env.wasm.proxy = false;

  try {
    engine = await createEngine({
      ort,
      detModel: data.det,
      recModel: data.rec,
      dictText: new TextDecoder('utf-8').decode(data.dict),
    });
  } catch (err) {
    // 저장해 둔 파일이 깨졌을 수 있다. 지워서 "다시 받기"가 새 파일을 받게 한다
    try { if (self.caches) await caches.delete(cacheName); } catch { /* 무시 */ }
    throw err;
  }
  self.postMessage({ type: 'ready', cached: allCached });
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      await init(msg);
    } else if (msg.type === 'frame') {
      if (!engine) throw new Error('not ready');
      const r = await engine.recognize(msg.image);
      self.postMessage({ type: 'result', id: msg.id, lines: r.lines.map((l) => l.text), ms: r.ms });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id ?? null, phase: msg.type, message: String((err && err.message) || err) });
  }
};
