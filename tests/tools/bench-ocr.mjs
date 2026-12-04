// 합성 팻말로 인식 정확도와 속도를 잰다 (브라우저 안에서 실제 배포 파일로 실행).
// 사용: node tests/tools/bench-ocr.mjs   (먼저 make-signs.mjs 실행)
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const labels = JSON.parse(fs.readFileSync(path.join(here, '../fixtures/signs/labels.json'), 'utf8'));
const port = 4391;
const server = spawn('node', [path.join(here, '../serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
await page.goto(`http://localhost:${port}/privacy.html`).catch(() => {});
await page.goto(`http://localhost:${port}/__fixtures/blank.html`);

const results = await page.evaluate(async (labels) => {
  const ort = await import('/vendor/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = '/vendor/';
  ort.env.wasm.numThreads = 1;
  const { createEngine } = await import('/js/ocr-core.js');
  const { parseLines } = await import('/js/parser.js');
  const buf = async (u) => new Uint8Array(await (await fetch(u)).arrayBuffer());
  const engine = await createEngine({
    ort,
    detModel: await buf('/models/det.onnx'),
    recModel: await buf('/models/rec_ko.onnx'),
    dictText: await (await fetch('/models/dict_ko.txt')).text(),
  });
  const out = [];
  for (const l of labels) {
    const bmp = await createImageBitmap(await (await fetch('/__fixtures/signs/' + l.file)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    const r = await engine.recognize(img);
    const parsed = parseLines(r.lines.map((x) => x.text));
    out.push({ ...l, ms: Math.round(r.ms), detMs: Math.round(r.detMs), lines: r.lines.map((x) => x.text), parsed: parsed.candidates });
  }
  return out;
}, labels);

let okNum = 0, wrongNum = 0, none = 0, okBank = 0, okHolder = 0, ms = 0;
const byCond = {};
for (const r of results) {
  const c = r.parsed[0];
  const numOk = c && c.digits === r.digits;
  byCond[r.cond] ??= { n: 0, ok: 0 };
  byCond[r.cond].n++;
  if (!c) none++;
  else if (numOk) { okNum++; byCond[r.cond].ok++; } else wrongNum++;
  if (numOk && c.bankId === r.bankId) okBank++;
  if (numOk && c.holder === r.holder) okHolder++;
  ms += r.ms;
  if (!numOk || c.bankId !== r.bankId || process.argv.includes('-v')) {
    console.log(`${r.file} [${r.font}/${r.cond}] 기대 ${r.bankId} ${r.digits} → ${c ? `${c.bankId} ${c.digits}` : '없음'}\n   줄: ${JSON.stringify(r.lines)}`);
  }
}
const n = results.length;
console.log(`\n장수 ${n} | 번호 정확 ${okNum} (${(100 * okNum / n).toFixed(1)}%) | 틀린 번호 제시 ${wrongNum} | 못 읽음 ${none}`);
console.log(`은행까지 정확 ${okBank} | 예금주까지 정확 ${okHolder} | 프레임당 평균 ${(ms / n).toFixed(0)}ms (데스크톱 단일 스레드)`);
console.log('조건별', JSON.stringify(byCond));
await browser.close();
server.kill();
