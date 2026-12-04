// 복귀 화면의 동작: 공유, 링크 복사, 후원 링크.
import { CONFIG } from './config.js';
import { copyText } from './launch.js';

const $ = (id) => document.getElementById(id);
const siteUrl = CONFIG.SITE_URL || new URL('./', location.href).href;
let toastTimer = null;

function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function copyLink() {
  copyText(siteUrl).then((ok) => toast(ok ? '링크를 복사했어요' : '복사가 막혀 있어요'));
}

$('btn-share').addEventListener('click', () => {
  const data = { title: '콕찍', text: '계좌번호, 치지 말고 콕 찍어요', url: siteUrl };
  if (navigator.share) {
    navigator.share(data).catch((err) => {
      // 사용자가 공유 창을 닫은 경우는 그대로 둔다
      if (err && err.name !== 'AbortError') copyLink();
    });
  } else {
    copyLink();
  }
});
$('btn-copy-link').addEventListener('click', copyLink);

if (CONFIG.DONATE_URL) {
  $('link-donate').href = CONFIG.DONATE_URL;
  $('link-donate').rel = 'noopener';
  $('link-donate').hidden = false;
}
