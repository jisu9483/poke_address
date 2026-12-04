// 손글씨 글꼴로 합성 팻말을 만든다. 결과: tests/fixtures/signs/*.png, labels.json
// 사용: node tests/tools/make-signs.mjs
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/signs');
fs.mkdirSync(out, { recursive: true });

const fonts = ['Nanum Pen Script', 'Gaegu', 'Hi Melody', 'Gamja Flower', 'Single Day', 'Nanum Brush Script'];
const conditions = ['plain', 'tilt', 'shake', 'night', 'glare'];
const signs = [
  { bank: '농협', bankId: 'nh', account: '302-1234-5678-91', holder: '박영희', top: '계좌이체 환영' },
  { bank: '국민은행', bankId: 'kb', account: '123456-04-123456', holder: '김철수', top: '붕어빵 3개 2,000원' },
  { bank: '카카오뱅크', bankId: 'kakao', account: '3333-01-2345678', holder: '이민정', top: '문의 010-9876-5432' },
  { bank: '신한', bankId: 'shinhan', account: '110-123-456789', holder: '최수진', top: '현금 없으면 계좌이체' },
  { bank: '우리은행', bankId: 'woori', account: '1002-345-678901', holder: '정우성', top: '어묵 1,000원' },
  { bank: '하나은행', bankId: 'hana', account: '123-910012-34507', holder: '강하늘', top: '계좌이체 가능합니다' },
  { bank: '새마을금고', bankId: 'mg', account: '9002-1234-5678-9', holder: '윤서연', top: '호떡 2개 3,000원' },
  { bank: '기업은행', bankId: 'ibk', account: '123-456789-01-012', holder: '한지민', top: '이체 후 화면 보여주세요' },
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 800 } });
const fontQuery = fonts.map((f) => 'family=' + f.replace(/ /g, '+')).join('&');
await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fontQuery}&display=block">
<style>body{margin:0;background:#3a3f4b}#stage{width:760px;height:620px;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden}
#sign{width:560px;padding:34px 30px;background:#DCC09A;border-radius:6px;display:flex;flex-direction:column;gap:16px;color:#222733;position:relative}
#glare{position:absolute;inset:0;pointer-events:none}</style></head>
<body><div id="stage"><div id="sign"></div><div id="glare"></div></div></body></html>`);
await page.evaluate(() => document.fonts.ready);

const labels = [];
let n = 0;
for (const [si, s] of signs.entries()) {
  for (const [fi, font] of fonts.entries()) {
    const cond = conditions[(si + fi) % conditions.length];
    const name = String(++n).padStart(3, '0') + '.png';
    await page.evaluate(({ s, font, cond }) => {
      const sign = document.getElementById('sign');
      const stage = document.getElementById('stage');
      const glare = document.getElementById('glare');
      sign.style.fontFamily = `'${font}', cursive`;
      sign.innerHTML = '';
      for (const [t, size] of [[s.top, 40], [s.bank, 56], [s.account, 54], [s.holder, 42]]) {
        const d = document.createElement('div');
        d.textContent = t;
        d.style.fontSize = size + 'px';
        d.style.whiteSpace = 'nowrap';
        sign.appendChild(d);
      }
      sign.style.transform = cond === 'tilt' ? 'rotate(-6deg)' : cond === 'glare' ? 'rotate(3deg)' : 'none';
      sign.style.filter = cond === 'shake' ? 'blur(1.6px)' : 'none';
      stage.style.filter = cond === 'night' ? 'brightness(0.4) contrast(0.85)' : 'none';
      glare.style.background = cond === 'glare'
        ? 'linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.55) 45%, rgba(255,255,255,0.15) 55%, transparent 70%)'
        : 'none';
    }, { s, font, cond });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#stage').screenshot({ path: path.join(out, name) });
    labels.push({ file: name, font, cond, bankId: s.bankId, digits: s.account.replace(/\D/g, ''), account: s.account, holder: s.holder });
  }
}
fs.writeFileSync(path.join(out, 'labels.json'), JSON.stringify(labels, null, 1));
await browser.close();
console.log('made', labels.length, 'signs in', out);
