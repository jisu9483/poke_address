// 브라우저 시험 도우미: 가짜 카메라, 앱 열기 가로채기, 화면 가림 흉내.
import { expect } from '@playwright/test';

export const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  kakaoAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410750',
  kakaoIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5',
  instagramIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.29.92',
  naverAndroid: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.8.2)',
  lineIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.9.0',
};

export const SIGN = {
  nh: ['계좌이체 환영', '농협', '302-1234-5678-91', '박영희'],
  two: ['농협 302-1234-5678-91', '박영희', '국민은행 123456-04-123456', '김철수'],
  noBank: ['계좌이체', '987-654-321098'],
  guess: ['계좌이체 환영', '3333-01-2345678'],
  noisy: ['붕어빵 3개 2,000원', '문의 010-9876-5432', '신한 110-123-456789', '최수진'],
  blank: [],
};

/**
 * 페이지를 열기 전에 불러, 카메라와 다른 앱 열기를 시험용으로 바꾼다.
 * camera: {lines:[...]} | {image:'/__fixtures/signs/001.png'} | {error:'NotAllowedError'}
 */
export async function prepare(page, camera = { lines: SIGN.nh }) {
  await page.addInitScript((cam) => {
    window.__camera = cam;
    window.__navs = [];
    window.__kokjjikNavigate = (url) => {
      window.__navs.push(url);
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('http')) window.location.href = url;
    };
    window.__streams = 0;
    // 시험 환경에 따라 카메라 기능 자체가 없을 수 있어, 없으면 만들어 준다
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {} });
    const fakeGetUserMedia = async () => {
      const m = window.__camera;
      if (m.error) throw new DOMException('test', m.error);
      window.__streams++;
      // 세로로 든 폰의 카메라처럼 세로 영상
      const c = document.createElement('canvas');
      c.width = 720;
      c.height = 1280;
      const ctx = c.getContext('2d');
      let img = null;
      if (m.image) {
        img = new Image();
        img.src = m.image;
        await img.decode();
      }
      const draw = () => {
        const cur = window.__camera;
        ctx.fillStyle = '#3a3f4b';
        ctx.fillRect(0, 0, c.width, c.height);
        if (img) {
          const w = 640;
          const h = (img.height * w) / img.width;
          ctx.drawImage(img, (c.width - w) / 2, 590 - h / 2, w, h);
        } else if (cur.lines && cur.lines.length) {
          const w = 500;
          const lh = 62;
          const h = cur.lines.length * lh + 50;
          const x = (c.width - w) / 2;
          const y = 590 - h / 2;
          ctx.fillStyle = '#DCC09A';
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = '#222733';
          ctx.textBaseline = 'middle';
          cur.lines.forEach((t, i) => {
            ctx.font = `600 ${t.length > 22 ? 26 : 34}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
            ctx.fillText(t, x + 26, y + 25 + lh * i + lh / 2);
          });
        }
        window.__raf = requestAnimationFrame(draw);
      };
      draw();
      return c.captureStream(15);
    };
    // 엔진에 따라 단순 대입이 먹지 않아, 객체와 원형 양쪽에 정의한다
    try { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, writable: true, value: fakeGetUserMedia }); } catch { /* 무시 */ }
    if (window.MediaDevices) {
      try { Object.defineProperty(window.MediaDevices.prototype, 'getUserMedia', { configurable: true, writable: true, value: fakeGetUserMedia }); } catch { /* 무시 */ }
    }
  }, camera);
}

export const navs = (page) => page.evaluate(() => window.__navs);
export const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
export const visibleView = (page) =>
  page.evaluate(() => [...document.querySelectorAll('main.screen')].filter((m) => !m.hidden).map((m) => m.id.replace('view-', '')).join(','));

export async function expectView(page, name) {
  await expect.poll(() => visibleView(page), { timeout: 30000 }).toBe(name);
}

// 다른 앱으로 넘어가 이 페이지가 가려진 것처럼 만든다 / 돌아온 것처럼 만든다
export async function leave(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
export async function comeBack(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

// 첫 화면에서 스캔을 시작해 확인 화면까지 간다
export async function scanToConfirm(page) {
  await page.goto('/');
  await page.getByRole('button', { name: '입금하기' }).click();
  await expectView(page, 'confirm');
}
