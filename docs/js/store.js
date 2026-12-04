// 브라우저 저장소. 막혀 있으면(사생활 보호 모드 등) 메모리에만 담아 이번 방문 동안만 기억한다.
// 저장하는 것: 고른 은행 앱, 방문 횟수, 홈 화면 안내를 보여줬는지. 계좌번호는 저장하지 않는다.
const PREFIX = 'kokjjik:';
const memory = new Map();

function storage(kind) {
  try {
    const s = window[kind];
    const probe = PREFIX + 'probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
const local = storage('localStorage');
const session = storage('sessionStorage');

export function get(key) {
  try {
    if (local) return local.getItem(PREFIX + key);
  } catch { /* 아래로 */ }
  return memory.has(key) ? memory.get(key) : null;
}

export function set(key, value) {
  memory.set(key, String(value));
  try {
    if (local) local.setItem(PREFIX + key, String(value));
  } catch { /* 저장 공간이 없거나 막힘: 메모리에만 둔다 */ }
}

export function remove(key) {
  memory.delete(key);
  try {
    if (local) local.removeItem(PREFIX + key);
  } catch { /* 무시 */ }
}

// 방문 횟수를 센다. 한 번 연 탭 안에서의 새로고침은 세지 않는다.
export function countVisit() {
  let counted = false;
  try {
    counted = session ? session.getItem(PREFIX + 'counted') === '1' : memory.get('counted') === '1';
  } catch { /* 무시 */ }
  let visits = parseInt(get('visits') || '0', 10) || 0;
  if (!counted) {
    visits += 1;
    set('visits', visits);
    memory.set('counted', '1');
    try {
      if (session) session.setItem(PREFIX + 'counted', '1');
    } catch { /* 무시 */ }
  }
  return visits;
}

export function sessionFlag(key, value) {
  try {
    if (!session) return memory.get('s:' + key) ?? null;
    if (value === undefined) return session.getItem(PREFIX + key);
    session.setItem(PREFIX + key, value);
  } catch { /* 무시 */ }
  if (value !== undefined) memory.set('s:' + key, value);
  return value ?? null;
}
