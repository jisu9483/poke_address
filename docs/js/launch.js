// 계좌번호 복사와 은행 앱 열기. 반드시 버튼의 탭 처리 안에서 불러야 한다
// (브라우저는 사용자의 탭 없이 복사와 다른 앱 열기를 허용하지 않는다).
import { CONFIG } from './config.js';
import { bankById } from './banks.js';
import { platform } from './inapp.js';

export function copyPayload(account) {
  const bank = account.bankId ? bankById(account.bankId) : null;
  return CONFIG.COPY_WITH_BANK && bank ? `${bank.name} ${account.digits}` : account.digits;
}

// 복사를 시도한다. 결과는 Promise<boolean>. 탭 처리 안에서 불러야 한다.
// 바로 다음에 은행 앱으로 넘어가므로, 그 전에 끝나는 동기 방식을 먼저 쓴다.
// (비동기 방식은 복사가 끝나기 전에 페이지가 가려지면 실패할 수 있다)
export function copyText(text) {
  if (legacyCopy(text)) return Promise.resolve(true);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      return navigator.clipboard.writeText(text).then(() => true, () => false);
    } catch {
      return Promise.resolve(false);
    }
  }
  return Promise.resolve(false);
}

function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    ta.style.fontSize = '16px'; // 아이폰에서 확대되지 않게
    document.body.appendChild(ta);
    const active = document.activeElement;
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    if (active && typeof active.focus === 'function') active.focus({ preventScroll: true });
    return !!ok;
  } catch {
    return false;
  }
}

// 은행 앱을 여는 주소. 열 방법이 없으면 null (복사만 지원하는 앱, 컴퓨터 등).
export function appUrl(app, account, ua = navigator.userAgent) {
  if (!app || app.mode !== 'direct') return null;
  const os = platform(ua);
  if (os === 'other') return null;
  let path = '';
  if (app.prefill === 'toss' && CONFIG.TOSS_PREFILL && account && account.bankId) {
    const bank = bankById(account.bankId);
    if (bank && bank.toss) {
      path = `send?bank=${encodeURIComponent(bank.toss)}&accountNo=${encodeURIComponent(account.digits)}&origin=qr`;
    }
  }
  if (os === 'android') {
    return `intent://${path}#Intent;scheme=${app.android.scheme};package=${app.android.pkg};end`;
  }
  return app.ios + path;
}

// 다른 앱을 여는 주소로 이동한다. 시험에서 가로챌 수 있게 한 곳으로 모았다.
export function navigate(url) {
  try {
    if (typeof window.__kokjjikNavigate === 'function') {
      window.__kokjjikNavigate(url);
      return true;
    }
    window.location.href = url;
    return true;
  } catch {
    return false;
  }
}
