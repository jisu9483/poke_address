import { test, expect } from '@playwright/test';
import { CONFIG } from '../../docs/js/config.js';
import { prepare, UA, SIGN, navs, clipboard, expectView, leave, comeBack, scanToConfirm } from './helpers.mjs';

const ACC = '3021234567891';
// 공유·인앱 전환에 쓰는 주소: 설정된 공식 주소가 있으면 그것, 없으면 지금 열린 주소
const SITE = CONFIG.SITE_URL || 'http://localhost:4173/';
const SITE_U = new URL(SITE);

test.describe('안드로이드 기본 흐름', () => {
  test.use({ userAgent: UA.android });

  test('손글씨 팻말 그림을 읽어 확인 화면에 보여준다', async ({ page }) => {
    await prepare(page, { image: '/__fixtures/signs/001.png' });
    await scanToConfirm(page);
    await expect(page.locator('#confirm-bank')).toHaveText('NH농협');
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
    await expect(page.locator('#confirm-holder')).toHaveText('팻말에 적힌 이름: 박영희');
    await expect(page.locator('#confirm-warn')).toBeHidden();
    // 처음에는 고른 앱이 없으므로 고르기 버튼만 보인다
    await expect(page.locator('#btn-send')).toHaveText('은행 앱 고르기');
    await expect(page.locator('#btn-other-app')).toBeHidden();
  });

  test('토스를 고르면 복사하고 송금 주소로 열고, 돌아오면 복귀 화면', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await expectView(page, 'bank');
    await page.locator('[data-app="toss"]').click();
    expect(await navs(page)).toEqual([
      `intent://send?bank=%EB%86%8D%ED%98%91&accountNo=${ACC}&origin=qr#Intent;scheme=supertoss;package=viva.republica.toss;end`,
    ]);
    expect(await clipboard(page)).toBe(ACC);
    expect(await page.evaluate(() => localStorage.getItem('kokjjik:app'))).toBe('toss');
    await leave(page);
    await comeBack(page);
    await page.waitForURL('**/return.html');
    await expect(page.getByRole('heading', { name: '잘 보내셨나요?' })).toBeVisible();
    // 복귀 화면 주소에 계좌번호가 없다
    expect(page.url()).not.toContain(ACC);
  });

  test('지난번에 고른 앱이 맨 위 버튼으로 나온다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => localStorage.setItem('kokjjik:app', 'kakaobank'));
    await scanToConfirm(page);
    await expect(page.locator('#btn-send')).toContainText('카카오뱅크로 보내기');
    await expect(page.locator('#btn-send')).toContainText('지난번에 쓴 앱');
    await expect(page.locator('#btn-other-app')).toBeVisible();
    await page.locator('#btn-send').click();
    expect(await navs(page)).toEqual(['intent://#Intent;scheme=kakaobank;package=com.kakaobank.channel;end']);
    expect(await clipboard(page)).toBe(ACC);
  });

  test('조사가 앱 이름에 맞게 붙는다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => localStorage.setItem('kokjjik:app', 'kbstar'));
    await scanToConfirm(page);
    await expect(page.locator('#btn-send')).toContainText('KB스타뱅킹으로 보내기');
  });

  test('저장된 앱이 목록에서 사라졌으면 고르기부터 다시 한다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => localStorage.setItem('kokjjik:app', 'no-such-app'));
    await scanToConfirm(page);
    await expect(page.locator('#btn-send')).toHaveText('은행 앱 고르기');
  });

  test('앱이 열리지 않으면 복사 완료 안내로 물러서고, 다른 앱을 고를 수 있다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => localStorage.setItem('kokjjik:app', 'toss'));
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await expectView(page, 'copied');
    await expect(page.locator('#copied-title')).toHaveText('계좌번호를 복사했어요');
    await expect(page.locator('#copied-lead')).toContainText('토스 앱이 열리지 않았다면');
    await expect(page.locator('#copied-account')).toHaveText('302-1234-5678-91');
    await page.locator('#btn-copied-other').click();
    await expectView(page, 'bank');
    await page.locator('[data-app="kbstar"]').click();
    expect((await navs(page)).at(-1)).toBe('intent://#Intent;scheme=kbbank;package=com.kbstar.kbbank;end');
    // 늦게라도 은행 앱에 다녀오면 복귀로 본다
    await leave(page);
    await comeBack(page);
    await page.waitForURL('**/return.html');
  });

  test('"복사 후 열기" 은행은 앱을 열지 않고 안내하며, 다녀오면 복귀 화면', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="shinhan"]').click();
    await expectView(page, 'copied');
    expect(await navs(page)).toEqual([]);
    expect(await clipboard(page)).toBe(ACC);
    await expect(page.locator('#copied-lead')).toContainText('은행 앱을 열고, 받는 계좌 칸에 붙여넣어 주세요');
    await leave(page);
    await comeBack(page);
    await page.waitForURL('**/return.html');
  });

  test('"계좌번호만 복사"는 복귀로 보지 않는다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-copy-only').click();
    await expectView(page, 'copied');
    expect(await clipboard(page)).toBe(ACC);
    await leave(page);
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(page.url()).not.toContain('return.html');
    await expectView(page, 'copied');
    await page.locator('#btn-recopy').click();
    await expect(page.locator('#toast')).toHaveText('다시 복사했어요');
  });

  test('30분이 지나 돌아오면 첫 화면으로 돌린다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="shinhan"]').click();
    await expectView(page, 'copied');
    await leave(page);
    await page.evaluate(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + 31 * 60 * 1000;
    });
    await comeBack(page);
    await expectView(page, 'first');
    expect(page.url()).not.toContain('return.html');
    // 계좌 정보가 남아 있지 않아, 앞으로 가기를 해도 확인 화면이 뜨지 않는다
    await page.goForward().catch(() => {});
    await expectView(page, 'first');
  });

  test('29분 뒤에 돌아오면 아직 복귀로 본다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="shinhan"]').click();
    await leave(page);
    await page.evaluate(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + 29 * 60 * 1000;
    });
    await comeBack(page);
    await page.waitForURL('**/return.html');
  });

  test('뒤로 가기: 확인 → 스캔 → 첫 화면', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    // 다시 스캔되어 확인으로 넘어가지 않게 빈 화면으로 바꾼다
    await page.evaluate(() => { window.__camera = { lines: [] }; });
    await page.goBack();
    await expectView(page, 'scan');
    expect(await page.evaluate(() => !!document.getElementById('video').srcObject)).toBe(true);
    await page.goBack();
    await expectView(page, 'first');
    // 스캔 화면을 벗어나면 카메라를 끈다
    expect(await page.evaluate(() => document.getElementById('video').srcObject)).toBeNull();
  });

  test('스캔 화면의 닫기 버튼은 첫 화면으로, 카메라는 꺼진다', async ({ page }) => {
    await prepare(page, { lines: SIGN.blank });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'scan');
    await page.locator('#btn-scan-close').click();
    await expectView(page, 'first');
    expect(await page.evaluate(() => document.getElementById('video').srcObject)).toBeNull();
  });

  test('스캔 중 화면이 가려지면 카메라를 끄고, 돌아오면 다시 켠다', async ({ page }) => {
    await prepare(page, { lines: SIGN.blank });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'scan');
    await expect.poll(() => page.evaluate(() => !!document.getElementById('video').srcObject)).toBe(true);
    await leave(page);
    expect(await page.evaluate(() => document.getElementById('video').srcObject)).toBeNull();
    await comeBack(page);
    await expect.poll(() => page.evaluate(() => !!document.getElementById('video').srcObject)).toBe(true);
    await expectView(page, 'scan');
    expect(page.url()).not.toContain('return.html');
  });

  test('고치기: 번호와 은행을 바꾸면 확인 화면에 반영되고, 뒤로 가면 스캔', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-edit').click();
    await expectView(page, 'manual');
    await expect(page.locator('#manual-account')).toHaveValue('302-1234-5678-91');
    await expect(page.locator('#manual-bank')).toHaveValue('nh');
    await page.locator('#manual-account').fill('302-1234-5678-99');
    await page.locator('#manual-bank').selectOption('kb');
    await page.locator('#btn-manual-next').click();
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-99');
    await expect(page.locator('#confirm-bank')).toHaveText('KB국민');
    // 번호가 바뀌었으므로 팻말에서 읽은 이름은 더 이상 보여주지 않는다
    await expect(page.locator('#confirm-holder')).toBeHidden();
    await page.locator('#btn-copy-only').click();
    expect(await clipboard(page)).toBe('3021234567899');
    await page.evaluate(() => { window.__camera = { lines: [] }; });
    await page.goBack();
    await expectView(page, 'confirm');
    await page.goBack();
    await expectView(page, 'scan');
  });

  test('계좌가 두 개 읽히면 모두 보여주고 고르게 한다', async ({ page }) => {
    await prepare(page, { lines: SIGN.two });
    await scanToConfirm(page);
    await expect(page.locator('#confirm-title')).toHaveText('어느 계좌로 보낼까요?');
    await expect(page.locator('.cand')).toHaveCount(2);
    await page.locator('.cand').nth(1).click();
    await expect(page.locator('#confirm-bank')).toHaveText('KB국민');
    await expect(page.locator('#confirm-account')).toHaveText('123456-04-123456');
    await expect(page.locator('#confirm-holder')).toContainText('김철수');
    await page.locator('#btn-copy-only').click();
    expect(await clipboard(page)).toBe('12345604123456');
  });

  test('은행을 알 수 없으면 비워 두고, 번호 복사는 된다', async ({ page }) => {
    await prepare(page, { lines: SIGN.noBank });
    await scanToConfirm(page);
    await expect(page.locator('#confirm-bank')).toHaveText('은행을 못 읽었어요');
    await expect(page.locator('#confirm-warn')).toContainText('은행은 은행 앱에서 직접 골라 주세요');
    await page.locator('#btn-send').click();
    await page.locator('[data-app="toss"]').click();
    // 은행을 모르면 토스를 송금 주소 없이 연다
    expect(await navs(page)).toEqual(['intent://#Intent;scheme=supertoss;package=viva.republica.toss;end']);
    expect(await clipboard(page)).toBe('987654321098');
  });

  test('번호 형식으로 추정한 은행에는 "추정" 표시를 붙인다', async ({ page }) => {
    await prepare(page, { lines: SIGN.guess });
    await scanToConfirm(page);
    await expect(page.locator('#confirm-bank')).toContainText('카카오뱅크');
    await expect(page.locator('#confirm-bank .badge')).toHaveText('추정');
    await expect(page.locator('#confirm-warn')).toContainText('추정했어요');
  });

  test('가격과 전화번호가 함께 적힌 팻말에서 계좌만 고른다', async ({ page }) => {
    await prepare(page, { lines: SIGN.noisy });
    await scanToConfirm(page);
    await expect(page.locator('.cand')).toHaveCount(0);
    await expect(page.locator('#confirm-bank')).toHaveText('신한');
    await expect(page.locator('#confirm-account')).toHaveText('110-123-456789');
  });

  test('은행 검색', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await expect(page.locator('#bank-popular .app-tile')).toHaveCount(4);
    await page.locator('#bank-search').fill('카카오');
    await expect(page.locator('[data-app]')).toHaveCount(1);
    await expect(page.locator('[data-app="kakaobank"]')).toBeVisible();
    await page.locator('#bank-search').fill('sol');
    await expect(page.locator('[data-app="shinhan"]')).toBeVisible();
    await page.locator('#bank-search').fill('없는은행');
    await expect(page.locator('[data-app]')).toHaveCount(0);
    await expect(page.locator('#bank-empty')).toBeVisible();
    await page.locator('#btn-bank-copy').click();
    await expectView(page, 'copied');
    expect(await clipboard(page)).toBe(ACC);
  });
});

test.describe('다시 점검하며 찾은 경우', () => {
  test.use({ userAgent: UA.android });

  test('한 줄에 계좌·이름·전화번호가 같이 적힌 팻말', async ({ page }) => {
    await prepare(page, { lines: ['농협 302-1234-5678-91', '박영희 010-9876-5432', '어묵 1000 떡볶이 4000'] });
    await scanToConfirm(page);
    await expect(page.locator('.cand')).toHaveCount(0);
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
  });

  test('[입금하기]를 연달아 눌러도 기록이 두 번 쌓이지 않는다', async ({ page }) => {
    await prepare(page, { lines: SIGN.blank });
    await page.goto('/');
    await page.evaluate(() => { const b = document.getElementById('btn-start'); b.click(); b.click(); b.click(); });
    await expectView(page, 'scan');
    await page.goBack();
    await expectView(page, 'first');
  });

  test('은행 버튼을 연달아 눌러도 앱 열기는 한 번만', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.evaluate(() => { const b = document.querySelector('[data-app="toss"]'); b.click(); b.click(); });
    expect((await navs(page)).length).toBe(1);
  });

  test('새로 스캔을 시작하면 앞선 송금 기록을 잊는다 (엉뚱한 복귀 화면 방지)', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="shinhan"]').click();
    await expectView(page, 'copied');
    await page.evaluate(() => { window.__camera = { lines: [] }; });
    await page.goBack(); // 은행 고르기
    await page.goBack(); // 확인
    await page.goBack(); // 스캔
    await expectView(page, 'scan');
    await leave(page);
    await comeBack(page);
    await page.waitForTimeout(400);
    expect(page.url()).not.toContain('return.html');
    await expectView(page, 'scan');
  });

  test('은행 고르기 화면에 다시 들어오면 검색어가 지워져 있다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('#bank-search').fill('카카오');
    await expect(page.locator('[data-app]')).toHaveCount(1);
    await page.goBack();
    await page.locator('#btn-send').click();
    await expect(page.locator('#bank-search')).toHaveValue('');
    await expect(page.locator('#bank-popular .app-tile')).toHaveCount(4);
  });

  test('모델을 받는 동안 화면이 가려지면, 다시 보일 때 카메라를 켠다', async ({ page }) => {
    await prepare(page);
    let release;
    const gate = new Promise((r) => { release = r; });
    await page.route('**/models/rec_ko.onnx', async (route) => { await gate; await route.continue(); });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'loading');
    await leave(page);
    release();
    await expectView(page, 'scan');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__streams)).toBe(0);
    await comeBack(page);
    await expectView(page, 'confirm');
    expect(await page.evaluate(() => window.__streams)).toBe(1);
  });

  test('저장해 둔 모델 파일이 깨졌으면 지우고, 다시 받기로 복구된다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    // 저장된 인식 모델을 쓰레기 값으로 바꾼다
    await page.evaluate(async () => {
      const name = (await caches.keys()).find((k) => k.startsWith('kokjjik-models-'));
      const cache = await caches.open(name);
      const key = (await cache.keys()).find((r) => r.url.endsWith('rec_ko.onnx'));
      await cache.put(key, new Response(new Uint8Array(1000)));
    });
    await page.reload();
    await page.locator('#btn-start').click();
    await expect(page.locator('#loading-title')).toHaveText('준비하지 못했어요');
    await page.locator('#btn-loading-retry').click();
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
  });

  test('화면 크기가 바뀌어도 후보 버튼이 다시 만들어지지 않는다', async ({ page }) => {
    await prepare(page, { lines: SIGN.two });
    await scanToConfirm(page);
    await page.evaluate(() => { document.querySelector('.cand').dataset.mark = '1'; });
    await page.setViewportSize({ width: 390, height: 700 });
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.querySelector('.cand').dataset.mark)).toBe('1');
  });
});

test.describe('아이폰', () => {
  test.use({ userAgent: UA.ios });

  test('URL 스킴으로 앱을 연다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="toss"]').click();
    expect(await navs(page)).toEqual([`supertoss://send?bank=%EB%86%8D%ED%98%91&accountNo=${ACC}&origin=qr`]);
    expect(await clipboard(page)).toBe(ACC);
  });

  test('권한 안내 문구가 아이폰용이다', async ({ page }) => {
    await prepare(page, { error: 'NotAllowedError' });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await expect(page.locator('#permission-how-text')).toContainText('가A');
  });
});

test.describe('컴퓨터 브라우저', () => {
  test('앱을 열 수 없으므로 복사만 하고 안내한다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="toss"]').click();
    await expectView(page, 'copied');
    expect(await navs(page)).toEqual([]);
    expect(await clipboard(page)).toBe(ACC);
  });
});

test.describe('카메라 문제', () => {
  test.use({ userAgent: UA.android });

  test('권한 거부 → 안내, 다시 시도, 직접 입력', async ({ page }) => {
    await prepare(page, { error: 'NotAllowedError' });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await expect(page.locator('#permission-lead')).toContainText('카메라 권한이 꺼져 있어요');
    await expect(page.locator('#permission-how')).toBeVisible();
    // 다시 시도해도 거부면 같은 화면
    await page.locator('#btn-permission-retry').click();
    await expectView(page, 'permission');
    // 권한을 켠 뒤 다시 시도하면 스캔된다
    await page.evaluate(() => { window.__camera = { lines: ['농협', '302-1234-5678-91'] }; });
    await page.locator('#btn-permission-retry').click();
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
  });

  test('권한 거부 → 직접 입력으로 끝까지', async ({ page }) => {
    await prepare(page, { error: 'NotAllowedError' });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await page.locator('#btn-permission-manual').click();
    await expectView(page, 'manual');
    await page.locator('#manual-bank').selectOption('kakao');
    await page.locator('#manual-account').fill('3333-01-2345678');
    await page.locator('#btn-manual-next').click();
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-bank')).toHaveText('카카오뱅크');
    await expect(page.locator('#confirm-warn')).toBeHidden();
    await page.locator('#btn-send').click();
    await page.locator('[data-app="toss"]').click();
    expect((await navs(page))[0]).toContain('accountNo=3333012345678');
    expect(await clipboard(page)).toBe('3333012345678');
  });

  test('카메라가 없는 기기', async ({ page }) => {
    await prepare(page, { error: 'NotFoundError' });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await expect(page.locator('#permission-lead')).toContainText('카메라를 찾지 못했어요');
    await expect(page.locator('#permission-how')).toBeHidden();
  });

  test('다른 앱이 카메라를 쓰는 중', async ({ page }) => {
    await prepare(page, { error: 'NotReadableError' });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await expect(page.locator('#permission-lead')).toContainText('다른 앱이 카메라를 쓰고');
  });

  test('카메라 기능이 없는 브라우저', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => { Object.defineProperty(navigator, 'mediaDevices', { get: () => undefined }); });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'permission');
    await expect(page.locator('#permission-lead')).toContainText('이 브라우저에서는 카메라를 쓸 수 없어요');
  });

  test('10초 동안 못 읽으면 직접 입력 화면으로 안내하고, 다시 스캔할 수 있다', async ({ page }) => {
    await prepare(page, { lines: SIGN.blank });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'scan');
    await expect(page.locator('#scan-status')).toHaveText('팻말을 찾고 있어요');
    await expectView(page, 'manual');
    await expect(page.locator('#manual-lead')).toContainText('잘 읽히지 않네요');
    expect(await page.evaluate(() => document.getElementById('video').srcObject)).toBeNull();
    await page.evaluate(() => { window.__camera = { lines: ['농협', '302-1234-5678-91'] }; });
    await page.locator('#btn-manual-scan').click();
    await expectView(page, 'confirm');
    // 뒤로 가면 스캔, 한 번 더 가면 첫 화면 (직접 입력 화면이 기록에 남지 않는다)
    await page.evaluate(() => { window.__camera = { lines: [] }; });
    await page.goBack();
    await expectView(page, 'scan');
    await page.goBack();
    await expectView(page, 'first');
  });
});

test.describe('직접 입력', () => {
  test.use({ userAgent: UA.android });

  async function openManual(page) {
    await prepare(page, { lines: SIGN.blank });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'scan');
    await page.locator('#btn-scan-manual').click();
    await expectView(page, 'manual');
  }

  test('너무 짧거나 긴 번호는 막는다', async ({ page }) => {
    await openManual(page);
    await page.locator('#btn-manual-next').click();
    await expect(page.locator('#manual-error')).toContainText('너무 짧아요');
    await page.locator('#manual-account').fill('12345');
    await page.locator('#btn-manual-next').click();
    await expect(page.locator('#manual-error')).toContainText('너무 짧아요');
    await page.locator('#manual-account').fill('12345678901234567');
    await page.locator('#btn-manual-next').click();
    await expect(page.locator('#manual-error')).toContainText('너무 길어요');
    await expectView(page, 'manual');
  });

  test('은행을 고르지 않아도 진행되고, 글자가 섞여도 숫자만 남긴다', async ({ page }) => {
    await openManual(page);
    await page.locator('#manual-account').fill(' 110 123 456789 원 ');
    await page.locator('#manual-account').press('Enter');
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-account')).toHaveText('110123456789');
    await expect(page.locator('#confirm-bank')).toHaveText('은행을 고르지 않았어요');
    await page.locator('#btn-copy-only').click();
    expect(await clipboard(page)).toBe('110123456789');
  });

  test('입력한 내용이 화면에 코드로 끼어들지 않는다', async ({ page }) => {
    await openManual(page);
    await page.locator('#manual-account').fill('<img src=x>1234567890');
    await page.locator('#btn-manual-next').click();
    await expectView(page, 'confirm');
    await expect(page.locator('#confirm-account')).toHaveText('1234567890');
    expect(await page.locator('#view-confirm img').count()).toBe(0);
  });
});

test.describe('인식 모델 내려받기', () => {
  test.use({ userAgent: UA.android });

  test('다 받기 전에 누르면 진행 상태를 보여주고, 끝나면 스캔으로 넘어간다', async ({ page }) => {
    await prepare(page);
    let release;
    const gate = new Promise((r) => { release = r; });
    await page.route('**/models/rec_ko.onnx', async (route) => { await gate; await route.continue(); });
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'loading');
    await expect(page.locator('#loading-lead')).toContainText('MB');
    await expect.poll(() => page.locator('#loading-bar').getAttribute('aria-valuenow').then(Number)).toBeGreaterThan(20);
    expect(Number(await page.locator('#loading-bar').getAttribute('aria-valuenow'))).toBeLessThan(100);
    release();
    await expectView(page, 'confirm');
    // 내려받는 화면은 기록에 남지 않는다
    await page.evaluate(() => { window.__camera = { lines: [] }; });
    await page.goBack();
    await expectView(page, 'scan');
    await page.goBack();
    await expectView(page, 'first');
  });

  test('받는 중에 직접 입력으로 갈 수 있다', async ({ page }) => {
    await prepare(page);
    await page.route('**/models/rec_ko.onnx', () => {});
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'loading');
    await page.locator('#btn-loading-manual').click();
    await expectView(page, 'manual');
    await page.locator('#manual-account').fill('3021234567891');
    await page.locator('#btn-manual-next').click();
    await expectView(page, 'confirm');
    await page.locator('#btn-copy-only').click();
    expect(await clipboard(page)).toBe(ACC);
  });

  test('받다가 실패하면 알리고, 다시 받기가 된다', async ({ page }) => {
    await prepare(page);
    let fail = true;
    await page.route('**/models/det.onnx', (route) => (fail ? route.abort() : route.continue()));
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expectView(page, 'loading');
    await expect(page.locator('#loading-title')).toHaveText('준비하지 못했어요');
    await expect(page.locator('#btn-loading-retry')).toBeVisible();
    await expect(page.locator('#loading-bar')).toBeHidden();
    fail = false;
    await page.locator('#btn-loading-retry').click();
    await expectView(page, 'confirm');
  });

  test('서버가 오류를 돌려줘도 같은 방식으로 처리한다', async ({ page }) => {
    await prepare(page);
    await page.route('**/models/dict_ko.txt', (route) => route.fulfill({ status: 404, body: 'nope' }));
    await page.goto('/');
    await page.locator('#btn-start').click();
    await expect(page.locator('#loading-title')).toHaveText('준비하지 못했어요');
    await page.locator('#btn-loading-manual').click();
    await expectView(page, 'manual');
  });

  test('두 번째 방문에는 모델을 다시 받지 않는다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    const requested = [];
    page.on('request', (r) => { if (/\.(onnx|wasm)$|dict_ko/.test(r.url())) requested.push(r.url()); });
    await page.evaluate(() => { window.__camera = { lines: ['농협', '302-1234-5678-91'] }; });
    await page.reload();
    await page.locator('#btn-start').click();
    await expectView(page, 'confirm');
    expect(requested).toEqual([]);
  });

  test('데이터 절약 모드에서는 버튼을 누르기 전에 받지 않는다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }); });
    const requested = [];
    page.on('request', (r) => { if (/\.(onnx|wasm)$/.test(r.url())) requested.push(r.url()); });
    await page.goto('/');
    await page.waitForTimeout(800);
    expect(requested).toEqual([]);
    await page.locator('#btn-start').click();
    await expectView(page, 'confirm');
    expect(requested.length).toBeGreaterThan(0);
  });
});

test.describe('복사가 막힌 경우', () => {
  test.use({ userAgent: UA.android });

  test('번호를 화면에 보여주고 길게 눌러 복사하게 하며, 복귀로 보지 않는다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
      document.execCommand = () => false;
    });
    await page.addInitScript(() => localStorage.setItem('kokjjik:app', 'toss'));
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await expectView(page, 'copied');
    await expect(page.locator('#copied-title')).toHaveText('복사가 막혀 있어요');
    await expect(page.locator('#copied-account')).toHaveText('302-1234-5678-91');
    expect(await page.locator('#copied-account').evaluate((el) => getComputedStyle(el).userSelect)).toBe('all');
    await leave(page);
    await comeBack(page);
    await page.waitForTimeout(400);
    expect(page.url()).not.toContain('return.html');
  });

  test('새 복사 기능이 없는 브라우저에서는 예전 방식으로 복사한다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      window.__legacy = [];
      Object.defineProperty(navigator, 'clipboard', { get: () => undefined });
      document.execCommand = (cmd) => { window.__legacy.push([cmd, document.activeElement && document.activeElement.value]); return true; };
    });
    await scanToConfirm(page);
    await page.locator('#btn-copy-only').click();
    await expectView(page, 'copied');
    await expect(page.locator('#copied-title')).toHaveText('계좌번호를 복사했어요');
    expect(await page.evaluate(() => window.__legacy)).toEqual([['copy', ACC]]);
    expect(await page.locator('textarea').count()).toBe(0);
  });
});

test.describe('저장소가 막힌 경우', () => {
  test.use({ userAgent: UA.android });

  test('사생활 보호 모드처럼 저장이 안 돼도 끝까지 동작한다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      const deny = () => { throw new DOMException('denied', 'SecurityError'); };
      Object.defineProperty(window, 'localStorage', { get: deny });
      Object.defineProperty(window, 'sessionStorage', { get: deny });
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="toss"]').click();
    expect((await navs(page)).length).toBe(1);
    // 이번 방문 동안은 메모리로 기억한다
    await expectView(page, 'copied');
    await page.goBack();
    await page.goBack();
    await expectView(page, 'confirm');
    await expect(page.locator('#btn-send')).toContainText('토스로 보내기');
    expect(errors).toEqual([]);
  });

  test('저장 공간이 가득 차도 동작한다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await scanToConfirm(page);
    await page.locator('#btn-copy-only').click();
    expect(await clipboard(page)).toBe(ACC);
    expect(errors).toEqual([]);
  });

  test('모델 캐시를 쓸 수 없어도 스캔된다', async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => { /* 워커 안의 caches는 못 바꾸므로 페이지 쪽 확인만 */ });
    await page.route('**/js/ocr-worker.js', async (route) => {
      const res = await route.fetch();
      const body = 'Object.defineProperty(self, "caches", { get() { throw new Error("blocked"); } });\n' + (await res.text());
      await route.fulfill({ response: res, body });
    });
    await scanToConfirm(page);
    await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
  });
});

test.describe('인앱 브라우저', () => {
  for (const [name, ua, expected] of [
    ['카카오톡 안드로이드', UA.kakaoAndroid, 'kakaotalk://web/openExternal?url=' + encodeURIComponent(SITE)],
    ['카카오톡 아이폰', UA.kakaoIos, 'kakaotalk://web/openExternal?url=' + encodeURIComponent(SITE)],
    ['네이버 안드로이드', UA.naverAndroid, `intent://${SITE_U.host}${SITE_U.pathname}#Intent;scheme=${SITE_U.protocol.replace(':', '')};package=com.android.chrome;end`],
  ]) {
    test(`${name}: 안내 화면을 보여주고 기본 브라우저로 열기를 시도한다`, async ({ browser }) => {
      const context = await browser.newContext({ userAgent: ua, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      const models = [];
      page.on('request', (r) => { if (/\.(onnx|wasm)$/.test(r.url())) models.push(r.url()); });
      await prepare(page);
      await page.goto('/');
      await expectView(page, 'inapp');
      // 한 번은 자동으로 시도한다
      expect(await navs(page)).toEqual([expected]);
      await page.locator('#btn-inapp-open').click();
      expect(await navs(page)).toEqual([expected, expected]);
      // 인앱에서는 모델을 받지 않는다
      expect(models).toEqual([]);
      // 새로고침해도 자동 시도는 되풀이하지 않는다
      await page.reload();
      await expectView(page, 'inapp');
      expect(await navs(page)).toEqual([]);
      await context.close();
    });
  }

  test('아이폰 인스타그램: 사파리로 넘기는 주소를 쓰고, 메뉴 안내와 링크 복사도 된다', async ({ browser }) => {
    const context = await browser.newContext({ userAgent: UA.instagramIos, viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    await prepare(page);
    await page.goto('/#scan');
    await expectView(page, 'inapp');
    await expect(page.locator('#inapp-how')).toContainText('외부 브라우저에서 열기');
    // 사파리로 넘기는 주소는 https 주소에서만 만들 수 있다
    const expected = SITE_U.protocol === 'https:' ? ['x-safari-' + SITE] : [];
    expect(await navs(page)).toEqual(expected);
    await page.locator('#btn-inapp-open').click();
    if (expected.length) expect(await navs(page)).toEqual([...expected, ...expected]);
    else await expect(page.locator('#toast')).toBeVisible();
    await page.locator('#btn-inapp-copy').click();
    await expect(page.locator('#toast')).toHaveText('링크를 복사했어요');
    expect(await clipboard(page)).toBe(SITE);
    // 인앱에서는 카메라를 켜지 않는다
    expect(await page.evaluate(() => window.__streams)).toBe(0);
    await context.close();
  });
});

test.describe('다시 찾아오는 길', () => {
  test.use({ userAgent: UA.android });

  test('두 번째 방문 때 홈 화면 추가 안내를 한 번만 보여준다', async ({ context }) => {
    const first = await context.newPage();
    await first.goto('/');
    await expect(first.locator('#a2hs')).toBeHidden();
    // 같은 탭의 새로고침은 방문으로 세지 않는다
    await first.reload();
    await expect(first.locator('#a2hs')).toBeHidden();
    await first.close();

    const second = await context.newPage();
    await second.goto('/');
    await expect(second.locator('#a2hs')).toBeVisible();
    await second.locator('#a2hs-close').click();
    await expect(second.locator('#a2hs')).toBeHidden();
    await second.close();

    const third = await context.newPage();
    await third.goto('/');
    await expect(third.locator('#a2hs')).toBeHidden();
    expect(await third.evaluate(() => localStorage.getItem('kokjjik:visits'))).toBe('3');
  });

  test('복귀 화면: 다시 스캔하기는 바로 스캔으로 간다', async ({ page }) => {
    await prepare(page);
    await page.goto('/return.html');
    await page.getByRole('button', { name: '다시 스캔하기' }).click();
    await expectView(page, 'confirm');
    // 주소에 #scan이 남지 않는다
    expect(new URL(page.url()).hash).toBe('');
  });

  test('복귀 화면: 링크 복사와 공유', async ({ page }) => {
    await page.addInitScript(() => {
      window.__shared = [];
      navigator.share = (d) => { window.__shared.push(d); return Promise.resolve(); };
    });
    await page.goto('/return.html');
    await page.locator('#btn-copy-link').click();
    await expect(page.locator('#toast')).toHaveText('링크를 복사했어요');
    expect(await clipboard(page)).toBe(SITE);
    await page.locator('#btn-share').click();
    expect(await page.evaluate(() => window.__shared)).toEqual([{ title: '콕찍', text: '계좌번호, 치지 말고 콕 찍어요', url: SITE }]);
    // 정해지지 않은 광고·후원 자리는 숨긴다
    await expect(page.locator('#ad-slot')).toBeHidden();
    await expect(page.locator('#link-donate')).toBeHidden();
  });

  test('복귀 화면: 공유 기능이 없으면 링크를 복사한다', async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { get: () => undefined }); });
    await page.goto('/return.html');
    await page.locator('#btn-share').click();
    await expect(page.locator('#toast')).toHaveText('링크를 복사했어요');
  });

  test('새로고침하면 계좌 정보가 사라지고 첫 화면이 보인다', async ({ page }) => {
    await prepare(page);
    await scanToConfirm(page);
    await page.reload();
    await expectView(page, 'first');
    await page.goForward().catch(() => {});
    await expectView(page, 'first');
  });
});

test.describe('개인정보와 무게', () => {
  test.use({ userAgent: UA.android });

  test('스캔·확인·복사 과정에서 바깥 주소로 요청하지 않고, 계좌번호를 어디에도 남기지 않는다', async ({ page }) => {
    const urls = [];
    page.on('request', (r) => urls.push(r.url()));
    await prepare(page);
    await scanToConfirm(page);
    await page.locator('#btn-send').click();
    await page.locator('[data-app="shinhan"]').click();
    await expectView(page, 'copied');
    const outside = urls.filter((u) => !u.startsWith('http://localhost:4173/') && !u.startsWith('data:') && !u.startsWith('blob:'));
    expect(outside).toEqual([]);
    expect(urls.filter((u) => u.includes(ACC) || u.includes('302-1234'))).toEqual([]);
    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href, history.state]));
    expect(stored).not.toContain(ACC);
    expect(stored).not.toContain('302-1234');
    expect(stored).not.toContain('박영희');
    // 저장하는 것은 고른 앱·방문 횟수·안내 여부뿐이다
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toEqual(['kokjjik:app', 'kokjjik:visits']);
  });

  test('보안 정책이 바깥 스크립트와 전송을 막는다', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const out = {};
      out.fetch = await fetch('https://example.com/?acc=1').then(() => 'sent', () => 'blocked');
      out.script = await new Promise((res) => {
        const s = document.createElement('script');
        s.src = 'https://example.com/x.js';
        s.onload = () => res('loaded');
        s.onerror = () => res('blocked');
        document.head.append(s);
      });
      out.img = await new Promise((res) => {
        const i = new Image();
        i.onload = () => res('loaded');
        i.onerror = () => res('blocked');
        i.src = 'https://example.com/p.png?acc=1';
      });
      return out;
    });
    expect(result).toEqual({ fetch: 'blocked', script: 'blocked', img: 'blocked' });
  });

  test('첫 화면은 가볍다 (모델을 빼고 300KB 이하)', async ({ page }) => {
    let bytes = 0;
    const files = [];
    page.on('response', async (r) => {
      if (/\.(onnx|wasm)$|dict_ko|ort\.wasm|ort-wasm|ocr-/.test(r.url())) return;
      const b = await r.body().catch(() => Buffer.alloc(0));
      bytes += b.length;
      files.push([r.url().replace('http://localhost:4173', ''), b.length]);
    });
    await page.route(/\.(onnx|wasm)$/, () => {});
    await page.goto('/');
    await expect(page.locator('#btn-start')).toBeVisible();
    await page.waitForTimeout(500);
    expect(bytes, JSON.stringify(files)).toBeLessThan(300 * 1024);
  });

  test('모델 내려받기가 멈춰 있어도 [입금하기] 버튼은 바로 보이고 눌린다', async ({ page }) => {
    await prepare(page);
    await page.route(/\.(onnx|wasm)$/, () => {});
    const t0 = Date.now();
    await page.goto('/');
    await expect(page.locator('#btn-start')).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(3000);
    await page.locator('#btn-start').click();
    await expectView(page, 'loading');
  });

  test('개인정보처리방침 페이지가 열리고 돌아갈 수 있다', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: '개인정보처리방침' }).click();
    await expect(page.getByRole('heading', { name: '개인정보처리방침' })).toBeVisible();
    await expect(page.locator('main')).toContainText('클립보드');
    await page.getByRole('link', { name: /돌아가기/ }).click();
    await expect(page.locator('#btn-start')).toBeVisible();
  });
});

test.describe('화면 크기', () => {
  for (const [name, w, h] of [['작은 폰', 320, 568], ['가로로 든 폰', 844, 390], ['큰 폰', 430, 932]]) {
    test(`${name} (${w}x${h}): 주요 버튼이 화면 안에 있고 스캔이 된다`, async ({ browser }) => {
      const context = await browser.newContext({ userAgent: UA.android, viewport: { width: w, height: h }, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await context.newPage();
      await prepare(page);
      await page.goto('/');
      const inView = async (sel) => {
        const box = await page.locator(sel).boundingBox();
        return box && box.x >= 0 && box.y >= 0 && box.x + box.width <= w + 1 && box.y + box.height <= h + 1;
      };
      if (h >= 500) expect(await inView('#btn-start')).toBe(true);
      else await page.locator('#btn-start').scrollIntoViewIfNeeded();
      await page.locator('#btn-start').click();
      await expectView(page, 'confirm');
      await expect(page.locator('#confirm-account')).toHaveText('302-1234-5678-91');
      // 번호가 카드 밖으로 넘치지 않는다
      const overflow = await page.locator('#confirm-account').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(overflow).toBe(false);
      await page.locator('#btn-send').scrollIntoViewIfNeeded();
      await page.locator('#btn-send').click();
      await expectView(page, 'bank');
      // 가로로 넘쳐 스크롤이 생기지 않는다
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await context.close();
    });
  }
});
