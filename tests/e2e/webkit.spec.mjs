// 아이폰 사파리와 같은 엔진(WebKit)에서 핵심 흐름이 도는지 확인한다.
// WebKit 시험 환경은 클립보드 읽기 권한을 줄 수 없어, 복사 명령의 내용과 성공 여부를 기록해 확인한다.
import { test, expect, webkit } from '@playwright/test';
import { prepare, UA, navs, expectView, leave, comeBack } from './helpers.mjs';

test('WebKit: 스캔 → 확인 → 토스 열기 → 복귀', async () => {
  test.setTimeout(120000);
  const browser = await webkit.launch();
  const context = await browser.newContext({ userAgent: UA.ios, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, baseURL: 'http://localhost:4173', permissions: [] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await prepare(page);
  await page.addInitScript(() => {
    // 실제 복사 명령을 그대로 실행하면서, 무엇을 복사했고 성공했는지 기록한다
    window.__copied = [];
    const orig = document.execCommand.bind(document);
    document.execCommand = (cmd, ...rest) => {
      const value = document.activeElement && document.activeElement.value;
      const ok = orig(cmd, ...rest);
      window.__copied.push([cmd, value, ok]);
      return ok;
    };
  });
  await page.goto('/');
  await page.locator('#btn-start').click();
  await expectView(page, 'confirm');
  await expect(page.locator('#confirm-bank')).toHaveText('NH농협');
  await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
  await page.locator('#btn-send').click();
  await page.locator('[data-app="toss"]').click();
  expect(await navs(page)).toEqual(['supertoss://send?bank=%EB%86%8D%ED%98%91&accountNo=3021234567891&origin=qr']);
  expect(await page.evaluate(() => window.__copied)).toEqual([['copy', '3021234567891', true]]);
  await leave(page);
  await comeBack(page);
  await page.waitForURL('**/return.html');
  expect(errors).toEqual([]);
  await browser.close();
});
