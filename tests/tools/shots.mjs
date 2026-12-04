// 화면별 스크린샷을 찍어 한 장으로 붙인다 (화면을 눈으로 확인하는 용도).
// 사용: node tests/tools/shots.mjs  → tests/.results/shots/*.png, overview.png
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare, UA, SIGN, expectView, leave, comeBack } from '../e2e/helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '../.results/shots');
fs.mkdirSync(out, { recursive: true });
const port = 4392;
const server = spawn('node', [path.join(here, '../serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const base = `http://localhost:${port}`;
const browser = await chromium.launch();
const size = process.argv[2] ? process.argv[2].split('x').map(Number) : [390, 844];

async function ctx(opts = {}) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: UA.android, permissions: ['clipboard-read', 'clipboard-write'], ...opts });
  return c;
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });

// 01 첫 화면, 02 스캔, 03 확인, 04 은행, 10 복사 완료, 05 복귀
{
  const c = await ctx();
  const page = await c.newPage();
  await prepare(page, { image: '/__fixtures/signs/001.png' });
  await page.goto(base + '/');
  await page.waitForTimeout(500);
  await shot(page, '01-first');
  await page.evaluate(() => { window.__hold = true; });
  await page.getByRole('button', { name: '입금하기' }).click();
  await page.waitForFunction(() => document.getElementById('scan-read').textContent.length > 0, null, { timeout: 30000 }).catch(() => {});
  await shot(page, '02-scan');
  await expectView(page, 'confirm');
  await page.evaluate(() => localStorage.setItem('kokjjik:app', 'toss'));
  await page.goBack();
  await expectView(page, 'confirm');
  await shot(page, '03-confirm');
  await page.getByRole('button', { name: '다른 은행 앱 고르기' }).click();
  await shot(page, '04-bank');
  await page.getByRole('button', { name: /신한 SOL/ }).click();
  await expectView(page, 'copied');
  await shot(page, '10-copied');
  await leave(page); await comeBack(page);
  await page.waitForURL('**/return.html');
  await page.waitForTimeout(300);
  await shot(page, '05-return');
  await c.close();
}
// 06 인앱
{
  const c = await ctx({ userAgent: UA.kakaoAndroid });
  const page = await c.newPage();
  await prepare(page);
  await page.goto(base + '/');
  await page.waitForTimeout(400);
  await shot(page, '06-inapp');
  await c.close();
}
// 07 내려받는 중
{
  const c = await ctx();
  const page = await c.newPage();
  await prepare(page);
  await page.route('**/models/rec_ko.onnx', () => {});
  await page.goto(base + '/');
  await page.getByRole('button', { name: '입금하기' }).click();
  await page.waitForTimeout(1500);
  await shot(page, '07-loading');
  await c.close();
}
// 08 권한 거부, 09 직접 입력
{
  const c = await ctx();
  const page = await c.newPage();
  await prepare(page, { error: 'NotAllowedError' });
  await page.goto(base + '/');
  await page.getByRole('button', { name: '입금하기' }).click();
  await expectView(page, 'permission');
  await shot(page, '08-permission');
  await page.getByRole('button', { name: '직접 입력할게요' }).click();
  await shot(page, '09-manual');
  await c.close();
}
// 여러 계좌, 은행 모름
{
  const c = await ctx();
  const page = await c.newPage();
  await prepare(page, { lines: SIGN.two });
  await page.goto(base + '/');
  await page.getByRole('button', { name: '입금하기' }).click();
  await expectView(page, 'confirm');
  await shot(page, '11-two-accounts');
  await c.close();
}

// 한 장으로 붙이기
const names = fs.readdirSync(out).filter((f) => /^\d\d-.*\.png$/.test(f)).sort();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
const imgs = names.map((n) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(out, n)).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('');
await page.setContent(`<style>body{margin:0;background:#e9ebf0;display:grid;grid-template-columns:repeat(6,1fr);gap:16px;padding:16px;font:14px sans-serif}figure{margin:0}img{width:100%;display:block}</style>${imgs}`);
await page.screenshot({ path: path.join(out, '../overview.png'), fullPage: true });
await browser.close();
server.kill();
console.log('shots:', names.join(', '));
