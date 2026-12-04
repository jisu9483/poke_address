// 프레임마다 읽힌 후보를 받아, 같은 번호가 연속으로 읽혔는지 판단한다. 화면과 무관한 순수 로직.
//
// 번호마다 따로 연속 횟수를 센다. 팻말의 전화번호가 어쩌다 한 프레임에 후보로 끼어들어도
// 진짜 계좌의 확정이 미뤄지지 않고, 한 번만 읽힌 번호는 확정 목록에 넣지 않는다.

export function createTracker(needed) {
  const streaks = new Map(); // 번호 → 연속으로 읽힌 횟수
  const memory = new Map();  // 번호 → 앞선 프레임에서 읽은 은행·예금주
  let waited = false;

  function push(candidates) {
    const seen = new Set(candidates.map((c) => c.digits));
    for (const d of [...streaks.keys()]) if (!seen.has(d)) streaks.delete(d);
    for (const d of seen) streaks.set(d, (streaks.get(d) || 0) + 1);

    for (const c of candidates) {
      const m = memory.get(c.digits) || {};
      // 은행명을 직접 읽은 프레임의 정보가 번호 모양으로 추정한 것보다 먼저다
      if (c.bankId && (c.bankSource !== 'guess' || !m.bankId || m.bankSource === 'guess')) {
        m.bankId = c.bankId;
        m.bankSource = c.bankSource;
      }
      if (c.holder) m.holder = c.holder;
      if (c.corrected) m.corrected = true;
      memory.set(c.digits, m);
    }

    const merged = candidates.map((c) => {
      const m = memory.get(c.digits) || {};
      return {
        ...c,
        bankId: m.bankId ?? c.bankId ?? null,
        bankSource: m.bankSource ?? c.bankSource ?? null,
        holder: c.holder || m.holder || null,
        corrected: !!(c.corrected || m.corrected),
      };
    });

    const sure = merged.filter((c) => streaks.get(c.digits) >= needed);
    const unsure = merged.length - sure.length;
    let best = null;
    for (const c of merged) if (!best || streaks.get(c.digits) > streaks.get(best.digits)) best = c;
    const streak = best ? Math.min(needed, streaks.get(best.digits)) : 0;

    let confirmed = null;
    if (sure.length) {
      // 막 나타난 다른 번호가 있으면 한 프레임만 더 본다 (계좌가 두 개인 팻말)
      if (!unsure || waited) confirmed = sure;
      waited = true;
    } else {
      waited = false;
    }
    return { confirmed, streak, candidate: best };
  }

  function reset() {
    streaks.clear();
    memory.clear();
    waited = false;
  }

  return { push, reset };
}
