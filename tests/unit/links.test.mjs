import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectInApp, externalUrl, platform, menuGuide } from '../../docs/js/inapp.js';
import { appUrl, copyPayload } from '../../docs/js/launch.js';
import { appById, APPS } from '../../docs/js/banks.js';
import { UA } from '../e2e/helpers.mjs';

const chromeDesktop = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

test('기기 구분', () => {
  assert.equal(platform(UA.android), 'android');
  assert.equal(platform(UA.ios), 'ios');
  assert.equal(platform(chromeDesktop), 'other');
});

test('인앱 브라우저 감지', () => {
  assert.equal(detectInApp(UA.android), null);
  assert.equal(detectInApp(UA.ios), null);
  assert.equal(detectInApp(chromeDesktop), null);
  assert.equal(detectInApp(UA.kakaoAndroid), 'kakaotalk');
  assert.equal(detectInApp(UA.kakaoIos), 'kakaotalk');
  assert.equal(detectInApp(UA.instagramIos), 'instagram');
  assert.equal(detectInApp(UA.naverAndroid), 'naver');
  assert.equal(detectInApp(UA.lineIos), 'line');
  assert.equal(detectInApp('Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/450.0]'), 'facebook');
  assert.equal(detectInApp('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/X; wv) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36'), 'webview');
  // 삼성 인터넷, 크롬 iOS는 일반 브라우저다
  assert.equal(detectInApp('Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'), null);
  assert.equal(detectInApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/126.0 Mobile/15E148 Safari/604.1'), null);
});

test('기본 브라우저로 여는 주소', () => {
  const url = 'https://kokjjik.example/app/';
  assert.equal(externalUrl('kakaotalk', url, UA.kakaoAndroid), 'kakaotalk://web/openExternal?url=https%3A%2F%2Fkokjjik.example%2Fapp%2F');
  assert.equal(externalUrl('kakaotalk', url, UA.kakaoIos), 'kakaotalk://web/openExternal?url=https%3A%2F%2Fkokjjik.example%2Fapp%2F');
  assert.equal(externalUrl('line', url, UA.lineIos), 'https://kokjjik.example/app/?openExternalBrowser=1');
  assert.equal(externalUrl('naver', url, UA.naverAndroid), 'intent://kokjjik.example/app/#Intent;scheme=https;package=com.android.chrome;end');
  assert.equal(externalUrl('instagram', url, UA.instagramIos), 'x-safari-https://kokjjik.example/app/');
  assert.equal(externalUrl('instagram', url, chromeDesktop), null);
  for (const app of ['kakaotalk', 'instagram', 'naver', 'webview']) assert.ok(menuGuide(app, UA.ios).length > 10);
});

test('은행 앱을 여는 주소', () => {
  const acc = { digits: '3021234567891', account: '302-1234-5678-91', bankId: 'nh' };
  assert.equal(appUrl(appById('toss'), acc, UA.ios), 'supertoss://send?bank=%EB%86%8D%ED%98%91&accountNo=3021234567891&origin=qr');
  assert.equal(appUrl(appById('toss'), acc, UA.android), 'intent://send?bank=%EB%86%8D%ED%98%91&accountNo=3021234567891&origin=qr#Intent;scheme=supertoss;package=viva.republica.toss;end');
  // 은행을 모르면 토스를 그냥 연다
  assert.equal(appUrl(appById('toss'), { ...acc, bankId: null }, UA.ios), 'supertoss://');
  assert.equal(appUrl(appById('kakaobank'), acc, UA.ios), 'kakaobank://');
  assert.equal(appUrl(appById('kakaobank'), acc, UA.android), 'intent://#Intent;scheme=kakaobank;package=com.kakaobank.channel;end');
  assert.equal(appUrl(appById('kbstar'), acc, UA.ios), 'kbbank://');
  assert.equal(appUrl(appById('wooriwon'), acc, UA.ios), 'newsmartpib://');
  // 주소를 확인하지 못한 앱과 컴퓨터에서는 열지 않는다
  assert.equal(appUrl(appById('shinhan'), acc, UA.ios), null);
  assert.equal(appUrl(appById('toss'), acc, chromeDesktop), null);
  assert.equal(appUrl(null, acc, UA.ios), null);
});

test('앱 주소에 계좌번호가 들어가는 것은 토스 송금 형식뿐이다', () => {
  const acc = { digits: '3021234567891', account: '302-1234-5678-91', bankId: 'nh' };
  for (const app of APPS) {
    for (const ua of [UA.ios, UA.android]) {
      const url = appUrl(app, acc, ua);
      if (url && app.id !== 'toss') assert.ok(!url.includes(acc.digits), app.id);
    }
  }
});

test('복사하는 내용은 숫자만', () => {
  assert.equal(copyPayload({ digits: '3021234567891', account: '302-1234-5678-91', bankId: 'nh' }), '3021234567891');
});
