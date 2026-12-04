// 메신저·SNS 앱 안의 브라우저(인앱 브라우저) 감지와 기본 브라우저로 다시 열기.

export function platform(ua = navigator.userAgent) {
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // 아이패드는 맥으로 표시되는 경우가 있다
  if (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1) return 'ios';
  return 'other';
}

const INAPP = [
  ['kakaotalk', /KAKAOTALK/i],
  ['line', /\bLine\//i],
  ['instagram', /Instagram/i],
  ['facebook', /FBAN|FBAV|FB_IAB/i],
  ['naver', /NAVER\(inapp/i],
  ['daum', /DaumApps/i],
  ['band', /BAND\//i],
  ['everytime', /everytimeApp/i],
  ['webview', /; wv\)/i],
];

// 인앱 브라우저면 그 이름을, 아니면 null을 돌려준다.
export function detectInApp(ua = navigator.userAgent) {
  for (const [name, re] of INAPP) if (re.test(ua)) return name;
  return null;
}

// 기본 브라우저로 여는 주소. 방법이 없으면 null.
export function externalUrl(app, url, ua = navigator.userAgent) {
  const os = platform(ua);
  const u = new URL(url);
  if (app === 'kakaotalk') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(u.href);
  if (app === 'line') {
    u.searchParams.set('openExternalBrowser', '1');
    return u.href;
  }
  if (os === 'android') {
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};package=com.android.chrome;end`;
  }
  if (os === 'ios' && u.protocol === 'https:') {
    // 사파리로 넘기는 주소 형식 (iOS 17 이상에서 동작이 알려져 있음. 기기 확인 필요)
    return 'x-safari-' + u.href;
  }
  return null;
}

// 인앱 브라우저별 "다른 브라우저로 열기" 메뉴 위치 안내
export function menuGuide(app, ua = navigator.userAgent) {
  const ios = platform(ua) === 'ios';
  switch (app) {
    case 'kakaotalk':
      return ios
        ? '화면 아래의 공유 버튼을 누른 뒤 "Safari로 열기"를 눌러 주세요.'
        : '화면 위의 ⋮ 메뉴에서 "다른 브라우저로 열기"를 눌러 주세요.';
    case 'instagram':
    case 'facebook':
      return '화면 위의 ··· 메뉴에서 "외부 브라우저에서 열기"를 눌러 주세요.';
    case 'naver':
      return '화면 아래의 메뉴에서 "기본 브라우저로 열기"를 눌러 주세요.';
    default:
      return '화면의 메뉴에서 "다른 브라우저로 열기"를 눌러 주세요. 메뉴가 없으면 링크를 복사해 사파리나 크롬에 붙여넣어 주세요.';
  }
}
