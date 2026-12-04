// 화면 전환과 흐름. 계좌번호는 이 파일의 메모리(state)에만 있고 주소·저장소·서버 어디에도 남기지 않는다.
import { CONFIG } from './config.js';
import { BANKS, APPS, bankById, appById } from './banks.js';
import { cleanManualAccount } from './parser.js';
import * as store from './store.js';
import * as ocr from './ocr.js';
import { createScanner } from './scan.js';
import { copyText, copyPayload, appUrl, navigate } from './launch.js';
import { detectInApp, externalUrl, menuGuide, platform } from './inapp.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['first', 'scan', 'confirm', 'bank', 'manual', 'copied', 'loading', 'permission', 'inapp'];
const NEEDS_ACCOUNT = new Set(['confirm', 'bank', 'copied']);

const state = {
  view: 'first',
  candidates: [],     // 읽은 계좌 후보
  selected: 0,
  copyOk: true,
  launched: null,     // 방금 열려고 한 앱
  pending: null,      // 은행 앱 버튼을 누른 기록 {at, left}
  inapp: detectInApp(),
  editing: false,     // 확인 화면에서 "고치기"로 들어온 직접 입력인지
  manualNotice: '',
  cameraError: 'denied',
};
let trail = ['first'];  // 브라우저 기록과 나란히 가는 화면 목록
let idx = 0;
let fallbackTimer = null;
let toastTimer = null;
let promptTimer = null;

const current = () => state.candidates[state.selected] || null;
const os = platform();

// ---------- 화면 전환 ----------
function resolve(view) {
  if (state.inapp) return 'inapp';
  if (!VIEWS.includes(view)) return 'first';
  if (NEEDS_ACCOUNT.has(view) && !current()) return 'first';
  const ready = ocr.status().state === 'ready';
  if (view === 'scan' && !ready) return 'loading';
  if (view === 'loading' && ready) return 'scan';
  return view;
}

function go(view, { replace = false } = {}) {
  const v = resolve(view);
  // 버튼을 연달아 눌러도 같은 화면이 기록에 두 번 쌓이지 않게 한다
  if (!replace && v === state.view && v === trail[idx]) return;
  if (replace) {
    trail[idx] = v;
    history.replaceState({ view: v, idx }, '');
  } else {
    idx += 1;
    trail = trail.slice(0, idx).concat(v);
    history.pushState({ view: v, idx }, '');
  }
  render(v);
}

// 기록에 있는 화면으로 되돌아간다. 없으면 지금 화면을 바꿔치기한다.
function backTo(view) {
  const at = trail.lastIndexOf(view, idx - 1);
  if (at >= 0) history.go(at - idx);
  else go(view, { replace: true });
}

window.addEventListener('popstate', (e) => {
  const st = e.state || { view: 'first', idx: 0 };
  idx = typeof st.idx === 'number' ? st.idx : 0;
  const v = resolve(st.view);
  trail[idx] = v;
  if (v !== st.view) history.replaceState({ view: v, idx }, '');
  render(v);
});

function render(view) {
  if (state.view === 'scan' && view !== 'scan') scanner.stop();
  state.view = view;
  for (const name of VIEWS) $('view-' + name).hidden = name !== view;
  window.scrollTo(0, 0);
  if (view === 'first') enterFirst();
  else if (view === 'scan') enterScan();
  else if (view === 'confirm') renderConfirm();
  else if (view === 'bank') { $('bank-search').value = ''; renderBank(); }
  else if (view === 'manual') enterManual();
  else if (view === 'copied') renderCopied();
  else if (view === 'loading') renderLoading(ocr.status());
  else if (view === 'permission') renderPermission();
}

function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// 긴 번호도 한 줄에 보이도록 글자 크기를 줄인다. 그래도 넘치면 줄바꿈을 허용한다.
function fitText(el, max, min = 18) {
  let size = max;
  el.style.whiteSpace = 'nowrap';
  el.style.fontSize = size + 'px';
  while (el.scrollWidth > el.clientWidth && size > min) {
    size -= 1;
    el.style.fontSize = size + 'px';
  }
  if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = 'normal';
}
// 화면 크기가 바뀌면 글자 크기만 다시 맞춘다 (버튼을 다시 만들면 누르던 탭이 씹힐 수 있다)
window.addEventListener('resize', () => {
  if (state.view === 'confirm') fitText($('confirm-account'), 34);
  else if (state.view === 'copied') fitText($('copied-account'), 32);
});

// ---------- 첫 화면 ----------
function enterFirst() {
  state.candidates = [];
  state.selected = 0;
  state.pending = null;
  state.editing = false;
  clearTimeout(fallbackTimer);
}

function startScan() {
  const s = ocr.status().state;
  if (s === 'idle') ocr.preload();
  else if (s === 'error') ocr.retry();
  go('scan');
}

function setupFirst(visits) {
  $('btn-start').addEventListener('click', startScan);
  if (CONFIG.SITE_URL) {
    try {
      const u = new URL(CONFIG.SITE_URL);
      $('official-url').textContent = u.host + (u.pathname === '/' ? '' : u.pathname);
      $('official').hidden = false;
    } catch { /* 잘못된 주소면 표시하지 않는다 */ }
  }
  if (CONFIG.CONTACT_URL) {
    $('link-contact').href = CONFIG.CONTACT_URL;
    $('link-contact').hidden = false;
  }
  // 두 번째 방문 때 홈 화면 추가 안내를 한 번만 보여준다
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (visits >= 2 && !store.get('a2hs') && !standalone && !state.inapp) {
    store.set('a2hs', '1');
    $('a2hs-text').textContent = os === 'ios'
      ? '공유 버튼에서 "홈 화면에 추가"를 누르면 다음에 바로 열 수 있어요.'
      : '브라우저 메뉴에서 "홈 화면에 추가"를 누르면 다음에 바로 열 수 있어요.';
    $('a2hs').hidden = false;
    $('a2hs-close').addEventListener('click', () => { $('a2hs').hidden = true; });
  }
}

// ---------- 인식 모델 준비 ----------
function renderLoading(s) {
  const failed = s.state === 'error';
  $('loading-title').textContent = failed ? '준비하지 못했어요' : '스캔을 준비하고 있어요';
  let lead = `처음 한 번만 약 ${CONFIG.DOWNLOAD_MB}MB를 받아요. 다음부터는 바로 열려요.`;
  if (failed) {
    lead = typeof Worker === 'undefined' || typeof WebAssembly === 'undefined'
      ? '이 브라우저에서는 스캔을 쓸 수 없어요. 직접 입력으로 계속해 주세요.'
      : '인터넷 연결을 확인하고 다시 받아 주세요. 직접 입력으로 계속할 수도 있어요.';
  } else if (s.cached) {
    lead = '거의 다 됐어요. 잠시만 기다려 주세요.';
  }
  $('loading-lead').textContent = lead;
  $('loading-bar').hidden = failed;
  $('loading-percent').hidden = failed;
  $('btn-loading-retry').hidden = !failed;
  $('btn-loading-manual').textContent = failed ? '직접 입력할게요' : '기다리지 않고 직접 입력할게요';
  const p = Math.max(0, Math.min(100, s.percent));
  $('loading-fill').style.width = p + '%';
  $('loading-bar').setAttribute('aria-valuenow', String(p));
  $('loading-percent').textContent = p + '% 준비됐어요';
}

// ---------- 스캔 ----------
const scanner = createScanner({
  video: $('video'),
  guide: $('guide'),
  onStatus(s) {
    const dots = $('scan-dots').children;
    for (let i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < s.streak);
    if (s.candidate) {
      const bank = s.candidate.bankId ? bankById(s.candidate.bankId) : null;
      $('scan-status').textContent = '같은 번호인지 확인하고 있어요';
      $('scan-read').textContent = (bank ? bank.name + ' ' : '') + s.candidate.account;
      fitText($('scan-read'), 26);
    } else {
      $('scan-status').textContent = '팻말을 찾고 있어요';
      $('scan-read').textContent = '';
    }
  },
  onConfirmed(cands) {
    if (state.view !== 'scan') return;
    state.candidates = cands;
    state.selected = 0;
    go('confirm');
  },
  onTimeout() {
    if (state.view !== 'scan') return;
    state.manualNotice = '잘 읽히지 않네요. 직접 입력해 주세요.';
    state.editing = false;
    go('manual');
  },
  onTorch({ supported, on }) {
    $('btn-torch').hidden = !supported;
    $('btn-torch').setAttribute('aria-pressed', String(on));
  },
  onQr() {
    $('scan-prompt').textContent = 'QR은 기본 카메라로 찍어 주세요';
    clearTimeout(promptTimer);
    promptTimer = setTimeout(resetPrompt, 4000);
  },
});

function resetPrompt() {
  const p = $('scan-prompt');
  p.textContent = '';
  p.append('팻말을 네모 안에', document.createElement('br'), '쏙 맞춰 주세요');
}

function enterScan() {
  // 새로 스캔을 시작하면 앞선 송금 기록은 잊는다
  state.pending = null;
  clearTimeout(fallbackTimer);
  // 화면이 가려진 동안에는 카메라를 켜지 않는다 (다시 보일 때 켠다)
  if (document.hidden) return;
  resetPrompt();
  $('btn-torch').hidden = true;
  $('scan-read').textContent = '';
  $('scan-status').textContent = '카메라를 켜고 있어요';
  for (const d of $('scan-dots').children) d.classList.remove('on');
  scanner.start().catch((err) => {
    if (state.view !== 'scan') return;
    state.cameraError = (err && err.kind) || 'unsupported';
    go('permission', { replace: true });
  });
}

function renderPermission() {
  const kind = state.cameraError;
  const lead = {
    denied: '카메라 권한이 꺼져 있어요. 권한을 허용하면 팻말을 바로 읽을 수 있어요.',
    nocamera: '카메라를 찾지 못했어요. 직접 입력으로 계속할 수 있어요.',
    busy: '다른 앱이 카메라를 쓰고 있는 것 같아요. 그 앱을 닫고 다시 시도해 주세요.',
    unsupported: '이 브라우저에서는 카메라를 쓸 수 없어요. 사파리나 크롬에서 열거나 직접 입력해 주세요.',
  }[kind];
  $('permission-lead').textContent = lead;
  $('permission-how').hidden = kind !== 'denied';
  $('permission-how-text').textContent = os === 'ios'
    ? '주소창의 "가A"(또는 ⋯) 버튼에서 웹사이트 설정을 열어 카메라를 "허용"으로 바꿔 주세요. 안 보이면 설정 앱의 브라우저 항목에서 카메라를 허용해 주세요.'
    : os === 'android'
      ? '주소창 왼쪽의 자물쇠(또는 ⓘ) 버튼에서 권한을 열어 카메라를 "허용"으로 바꿔 주세요.'
      : '브라우저 주소창의 사이트 설정에서 카메라를 "허용"으로 바꿔 주세요.';
}

// ---------- 확인 ----------
function particle(word) {
  const ch = word.charCodeAt(word.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    const jong = (ch - 0xac00) % 28;
    return jong === 0 || jong === 8 ? '로' : '으로';
  }
  return /[lL]$/.test(word) ? '로' : '으로';
}

function renderConfirm() {
  const c = current();
  const many = state.candidates.length > 1;
  $('confirm-title').textContent = many ? '어느 계좌로 보낼까요?' : '이 계좌가 맞나요?';

  const list = $('confirm-cands');
  list.hidden = !many;
  list.textContent = '';
  if (many) {
    state.candidates.forEach((cand, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cand';
      b.setAttribute('aria-pressed', String(i === state.selected));
      const name = document.createElement('b');
      const bank = cand.bankId ? bankById(cand.bankId) : null;
      name.textContent = (bank ? bank.name : '은행 모름') + (cand.holder ? ' · ' + cand.holder : '');
      const num = document.createElement('span');
      num.textContent = cand.account;
      b.append(name, num);
      b.addEventListener('click', () => { state.selected = i; renderConfirm(); });
      list.append(b);
    });
  }

  const bank = c.bankId ? bankById(c.bankId) : null;
  const bankEl = $('confirm-bank');
  bankEl.textContent = bank ? bank.name : c.manual ? '은행을 고르지 않았어요' : '은행을 못 읽었어요';
  if (bank && c.bankSource === 'guess') {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = '추정';
    bankEl.append(badge);
  }
  const acc = $('confirm-account');
  acc.textContent = c.account;
  fitText(acc, 34);
  $('confirm-holder').hidden = !c.holder;
  $('confirm-holder').textContent = c.holder ? '팻말에 적힌 이름: ' + c.holder : '';

  const warns = [];
  if (c.corrected) warns.push('숫자 일부가 흐리게 읽혀서 보정했어요. 번호를 한 번 더 확인해 주세요.');
  if (c.bankSource === 'guess') warns.push('은행은 번호 모양으로 추정했어요. 다르면 "고치기"로 바꿔 주세요.');
  if (!bank) warns.push('은행은 은행 앱에서 직접 골라 주세요. 번호 복사는 그대로 할 수 있어요.');
  $('confirm-warn').hidden = !warns.length;
  $('confirm-warn').textContent = warns.join(' ');

  const saved = appById(store.get('app'));
  const send = $('btn-send');
  send.textContent = '';
  if (saved) {
    const main = document.createElement('span');
    main.textContent = `${saved.name}${particle(saved.name)} 보내기`;
    const sub = document.createElement('small');
    sub.textContent = '지난번에 쓴 앱';
    send.append(main, sub);
  } else {
    send.textContent = '은행 앱 고르기';
  }
  $('btn-other-app').hidden = !saved;
}

// ---------- 은행 앱 고르기 ----------
function appButton(app, tile) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = tile ? 'app-tile' : 'app-row';
  b.dataset.app = app.id;
  const ini = document.createElement('span');
  ini.className = 'app-initial';
  ini.setAttribute('aria-hidden', 'true');
  ini.textContent = app.initial;
  const mode = app.mode === 'direct' ? '앱 바로 열기' : '복사 후 열기';
  if (tile) {
    const text = document.createElement('span');
    text.className = 'app-text';
    const name = document.createElement('b');
    name.textContent = app.name;
    const sub = document.createElement('small');
    sub.textContent = mode;
    text.append(name, sub);
    b.append(ini, text);
  } else {
    const text = document.createElement('span');
    text.className = 'app-text';
    const name = document.createElement('b');
    name.textContent = app.name;
    text.append(name);
    const m = document.createElement('span');
    m.className = 'app-mode';
    m.textContent = mode;
    b.append(ini, text, m);
  }
  b.addEventListener('click', () => {
    store.set('app', app.id);
    send(app);
  });
  return b;
}

function renderBank() {
  const q = $('bank-search').value.replace(/\s+/g, '').toLowerCase();
  const match = (a) => !q || a.name.replace(/\s+/g, '').toLowerCase().includes(q);
  const popular = APPS.filter((a) => a.popular && match(a));
  const others = APPS.filter((a) => !a.popular && match(a));
  const pop = $('bank-popular');
  const oth = $('bank-others');
  pop.textContent = '';
  oth.textContent = '';
  popular.forEach((a) => pop.append(appButton(a, true)));
  others.forEach((a) => oth.append(appButton(a, false)));
  $('bank-popular-wrap').hidden = !popular.length;
  $('bank-others-label').hidden = !others.length;
  $('bank-empty').hidden = popular.length + others.length > 0;
}

// ---------- 복사와 앱 열기 (버튼의 탭 처리 안에서 실행) ----------
let lastSend = 0;
function send(app) {
  const acc = current();
  if (!acc) return;
  // 두 번 연달아 눌려 앱 열기가 겹치지 않게 한다
  if (Date.now() - lastSend < 800) return;
  lastSend = Date.now();
  clearTimeout(fallbackTimer);
  state.copyOk = true;
  state.launched = app;
  state.pending = { at: Date.now(), left: false };
  const copying = copyText(copyPayload(acc));
  const url = appUrl(app, acc);

  copying.then((ok) => {
    if (ok) return;
    // 복사가 막혔다: 앱으로 넘어가도 붙여넣을 것이 없으므로 번호를 화면에 보여준다
    state.copyOk = false;
    state.pending = null;
    clearTimeout(fallbackTimer);
    if (state.view === 'copied') renderCopied();
    else go('copied');
  });

  if (url) {
    navigate(url);
    fallbackTimer = setTimeout(() => {
      // 앱이 열렸다면 이 페이지는 가려진다. 그대로 보이면 열리지 않은 것으로 본다
      if (!document.hidden && !(state.pending && state.pending.left) && state.view !== 'copied' && current()) go('copied');
    }, CONFIG.LAUNCH_FALLBACK_MS);
  } else {
    go('copied');
  }
}

function copyOnly() {
  const acc = current();
  if (!acc) return;
  state.launched = null;
  state.pending = null;
  state.copyOk = true;
  copyText(copyPayload(acc)).then((ok) => {
    state.copyOk = ok;
    if (state.view === 'copied') renderCopied();
  });
  go('copied');
}

function renderCopied() {
  const c = current();
  const bank = c.bankId ? bankById(c.bankId) : null;
  const direct = state.launched && state.launched.mode === 'direct';
  if (state.copyOk) {
    $('copied-title').textContent = '계좌번호를 복사했어요';
    $('copied-lead').textContent = direct
      ? `${state.launched.name} 앱이 열리지 않았다면 직접 열고, 받는 계좌 칸에 붙여넣어 주세요. 복사가 안 됐다면 아래 번호를 길게 눌러 복사할 수 있어요.`
      : '은행 앱을 열고, 받는 계좌 칸에 붙여넣어 주세요. 복사가 안 됐다면 아래 번호를 길게 눌러 복사할 수 있어요.';
  } else {
    $('copied-title').textContent = '복사가 막혀 있어요';
    $('copied-lead').textContent = '아래 번호를 길게 눌러 복사한 뒤, 은행 앱의 받는 계좌 칸에 붙여넣어 주세요.';
  }
  $('copied-bank').textContent = bank ? bank.name : '';
  $('copied-bank').hidden = !bank;
  const acc = $('copied-account');
  acc.textContent = c.account;
  fitText(acc, 32);
}

// ---------- 직접 입력 ----------
function enterManual() {
  const c = state.editing ? current() : null;
  $('manual-lead').textContent = state.manualNotice || (state.editing ? '틀린 곳을 고쳐 주세요.' : '은행과 계좌번호를 알려 주세요.');
  state.manualNotice = '';
  $('manual-bank').value = c && c.bankId ? c.bankId : '';
  $('manual-account').value = c ? c.account : '';
  $('manual-error').hidden = true;
  $('btn-manual-scan').hidden = false;
}

function submitManual() {
  const { account, digits } = cleanManualAccount($('manual-account').value);
  const err = $('manual-error');
  if (digits.length < 7 || digits.length > 16) {
    err.textContent = digits.length < 7 ? '계좌번호가 너무 짧아요. 다시 확인해 주세요.' : '계좌번호가 너무 길어요. 다시 확인해 주세요.';
    err.hidden = false;
    $('manual-account').focus();
    return;
  }
  const bankId = $('manual-bank').value || null;
  const prev = state.editing ? current() : null;
  const cand = {
    digits,
    account,
    bankId,
    bankSource: bankId ? 'manual' : null,
    corrected: false,
    holder: prev && prev.digits === digits ? prev.holder : null,
    manual: true,
  };
  if (state.editing && prev) {
    state.candidates[state.selected] = cand;
    state.editing = false;
    backTo('confirm');
  } else {
    state.candidates = [cand];
    state.selected = 0;
    go('confirm', { replace: true });
  }
}

// ---------- 인앱 브라우저 ----------
function cleanUrl() {
  return CONFIG.SITE_URL || location.origin + location.pathname;
}

function openExternal() {
  const url = externalUrl(state.inapp, cleanUrl());
  if (!url) return false;
  return navigate(url);
}

function setupInApp() {
  $('inapp-how').textContent = menuGuide(state.inapp);
  $('btn-inapp-open').addEventListener('click', () => {
    if (!openExternal()) toast('메뉴에서 "다른 브라우저로 열기"를 눌러 주세요');
  });
  $('btn-inapp-copy').addEventListener('click', () => {
    copyText(cleanUrl()).then((ok) => toast(ok ? '링크를 복사했어요' : '복사가 막혀 있어요. 주소를 직접 옮겨 주세요'));
  });
  // 한 번은 자동으로 시도한다 (되풀이되지 않게 표시해 둔다)
  const already = store.sessionFlag('inapp-tried') === '1' || new URLSearchParams(location.search).has('openExternalBrowser');
  if (!already) {
    store.sessionFlag('inapp-tried', '1');
    openExternal();
  }
}

// ---------- 은행 앱에 다녀온 것을 알아채기 ----------
function onVisible() {
  const p = state.pending;
  if (p && p.left) {
    state.pending = null;
    clearTimeout(fallbackTimer);
    if (Date.now() - p.at < CONFIG.RETURN_WINDOW_MS) {
      // 복귀 화면은 광고가 있는 별도 페이지다. 계좌번호는 넘기지 않는다
      navigate('return.html');
    } else {
      go('first', { replace: true });
      enterFirst();
    }
    return;
  }
  if (state.view === 'scan') enterScan();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state.pending) state.pending.left = true;
    if (state.view === 'scan') scanner.stop();
  } else {
    onVisible();
  }
});
window.addEventListener('pagehide', () => {
  if (state.pending) state.pending.left = true;
  scanner.stop();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) onVisible();
});

// ---------- 버튼 연결 ----------
function setup() {
  $('btn-scan-close').addEventListener('click', () => backTo('first'));
  $('btn-torch').addEventListener('click', () => scanner.setTorch(!scanner.torchOn));
  $('btn-scan-manual').addEventListener('click', () => { state.editing = false; go('manual'); });

  $('btn-edit').addEventListener('click', () => { state.editing = true; go('manual'); });
  $('btn-send').addEventListener('click', () => {
    const saved = appById(store.get('app'));
    if (saved) send(saved);
    else go('bank');
  });
  $('btn-other-app').addEventListener('click', () => go('bank'));
  $('btn-copy-only').addEventListener('click', copyOnly);

  $('bank-search').addEventListener('input', renderBank);
  $('btn-bank-copy').addEventListener('click', copyOnly);

  const sel = $('manual-bank');
  for (const b of BANKS) {
    const o = document.createElement('option');
    o.value = b.id;
    o.textContent = b.name;
    sel.append(o);
  }
  $('btn-manual-next').addEventListener('click', submitManual);
  $('manual-account').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitManual(); });
  $('manual-account').addEventListener('input', () => { $('manual-error').hidden = true; });
  $('btn-manual-scan').addEventListener('click', () => {
    state.editing = false;
    if (trail.lastIndexOf('scan', idx - 1) >= 0) backTo('scan');
    else go('scan', { replace: true });
  });

  $('btn-recopy').addEventListener('click', () => {
    const acc = current();
    if (!acc) return;
    copyText(copyPayload(acc)).then((ok) => {
      state.copyOk = ok;
      renderCopied();
      toast(ok ? '다시 복사했어요' : '복사가 막혀 있어요. 번호를 길게 눌러 주세요');
    });
  });
  $('btn-copied-other').addEventListener('click', () => {
    if (trail.lastIndexOf('bank', idx - 1) >= 0) backTo('bank');
    else go('bank');
  });

  $('btn-loading-retry').addEventListener('click', () => ocr.retry());
  $('btn-loading-manual').addEventListener('click', () => { state.editing = false; go('manual'); });
  $('btn-permission-retry').addEventListener('click', () => go('scan', { replace: true }));
  $('btn-permission-manual').addEventListener('click', () => { state.editing = false; go('manual'); });
}

// ---------- 시작 ----------
function boot() {
  const visits = store.countVisit();
  const wantScan = location.hash === '#scan';
  history.replaceState({ view: 'first', idx: 0 }, '', location.pathname + location.search);
  setup();
  setupFirst(visits);

  if (state.inapp) {
    render('inapp');
    setupInApp();
    return;
  }

  ocr.onStatus((s) => {
    if (state.view === 'loading') {
      if (s.state === 'ready') go('scan', { replace: true });
      else renderLoading(s);
    }
  });
  // 첫 화면을 보는 동안 인식 모델을 미리 받는다. 데이터 절약 모드에서는 버튼을 누를 때 받는다
  const saver = navigator.connection && navigator.connection.saveData;
  if (!saver) ocr.preload();

  render('first');
  if (wantScan) startScan();
}

boot();
