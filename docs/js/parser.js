// 인식된 글자 줄에서 은행과 계좌번호 후보를 찾는다. 화면과 무관한 순수 함수.
import { BANKS, GUESS_RULES } from './banks.js';

const MIN_DIGITS = 10;
const MAX_DIGITS = 14;

// 숫자 자리에서 영문으로 잘못 읽힌 글자 → 숫자
const CONFUSABLE = {
  O: '0', o: '0', Q: '0', D: '0',
  I: '1', l: '1', '|': '1', '!': '1', i: '1',
  Z: '2', z: '2',
  S: '5', s: '5',
  b: '6',
  B: '8',
  g: '9', q: '9',
};
const CONF_CLASS = 'OoQDIl|!iZzSsbBgq';
const GROUP_RE = new RegExp(`[${escapeRe(CONF_CLASS)}]*\\d[0-9${escapeRe(CONF_CLASS)}]*`, 'g');

const PHONE_WORDS = /전화|문의|연락|핸드폰|휴대폰|휴대전화|TEL|H\.?P|☎|📞|✆/i;
const BIZ_WORDS = /사업자|등록번호/;
const HOLDER_STOP = new Set([
  '계좌이체', '계좌번호', '계좌', '이체', '환영', '감사', '가능', '입금', '송금', '현금', '카드', '포장', '주문', '선불', '후불',
  '예금주', '은행', '문의', '전화', '가격', '메뉴', '붕어빵', '어묵', '호떡', '떡볶이', '순대', '튀김', '군밤', '계란빵', '타코야끼',
  '팥', '슈크림', '합니다', '됩니다', '입니다', '주세요', '감사합니다', '가능합니다', '환영합니다', '맛있어요', '영업중', '휴무',
]);

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 은행 이름 찾기용 정규식 (글자 사이 띄어쓰기 허용, 영문 이름은 앞뒤가 영문이 아닐 때만)
const BANK_PATTERNS = [];
for (const bank of BANKS) {
  for (const [list, strong] of [[bank.strong, true], [bank.weak, false]]) {
    for (const alias of list) {
      const body = [...alias].map(escapeRe).join('\\s*');
      const latinStart = /^[A-Za-z]/.test(alias);
      const latinEnd = /[A-Za-z]$/.test(alias);
      const re = new RegExp(`${latinStart ? '(?<![A-Za-z])' : ''}${body}${latinEnd ? '(?![A-Za-z])' : ''}`, 'gi');
      BANK_PATTERNS.push({ bankId: bank.id, alias, strong, re });
    }
  }
}
BANK_PATTERNS.sort((a, b) => b.alias.length - a.alias.length || Number(b.strong) - Number(a.strong));

export function normalizeLine(s) {
  // 한글 자모 'ㅡ'는 NFKC에서 다른 글자로 바뀌므로 줄표 치환을 먼저 한다
  return String(s ?? '')
    .replace(/[\u3161\u1173\u4E00\u30FC]/g, '-')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u2010-\u2015\u2212\uFE63_~=]/g, '-')
    .replace(/[\u00B7\u2022\u2219\u30FB]/g, '.')
    .replace(/[\t\u00A0\u3000]/g, ' ');
}

// 한 줄에서 은행 이름을 모두 찾는다. 겹치면 긴 이름이 이긴다.
export function findBanks(line) {
  const found = [];
  for (const p of BANK_PATTERNS) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(line))) {
      const start = m.index;
      const end = start + m[0].length;
      if (!found.some((f) => start < f.end && end > f.start)) {
        found.push({ bankId: p.bankId, strong: p.strong, start, end, alias: p.alias });
      }
      if (m[0].length === 0) p.re.lastIndex++;
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

function maskSpans(line, spans) {
  let out = line;
  for (const s of spans) out = out.slice(0, s.start) + ' '.repeat(s.end - s.start) + out.slice(s.end);
  return out;
}

// 한 줄에서 숫자 묶음의 사슬(하이픈·점으로 이어진 묶음)을 뽑는다.
function extractChains(line) {
  const groups = [];
  GROUP_RE.lastIndex = 0;
  let m;
  while ((m = GROUP_RE.exec(line))) {
    let start = m.index;
    let end = start + m[0].length;
    // 영어 단어에 붙은 글자는 숫자로 보지 않는다 ("No123"의 o)
    if (start > 0 && /[A-Za-z]/.test(line[start - 1])) {
      while (start < end && !/\d/.test(line[start])) start++;
    }
    if (end < line.length && /[A-Za-z]/.test(line[end])) {
      while (end > start && !/\d/.test(line[end - 1])) end--;
    }
    if (end > start) groups.push({ start, end, raw: line.slice(start, end) });
  }

  const chains = [];
  let cur = null;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (!cur) {
      cur = { groups: [g], start: g.start, end: g.end, price: false, spaceBefore: false };
      chains.push(cur);
      continue;
    }
    const gap = line.slice(cur.end, g.start);
    const prev = cur.groups[cur.groups.length - 1];
    if (/^\s*[-.](\s*[-.])?\s*$/.test(gap)) {
      cur.groups.push(g);
      cur.end = g.end;
    } else if (/^\s*,\s*$/.test(gap)) {
      // 천 단위 쉼표("2,000")면 가격, 아니면 하이픈을 쉼표로 잘못 읽은 것으로 본다
      const looksPrice = g.raw.length === 3 && prev.raw.length <= 3 && cur.groups.length <= 2;
      cur.groups.push(g);
      cur.end = g.end;
      if (looksPrice) cur.price = true;
    } else {
      const next = { groups: [g], start: g.start, end: g.end, price: false, spaceBefore: /^\s{1,2}$/.test(gap) };
      chains.push(next);
      cur = next;
    }
  }
  for (const c of chains) {
    const after = line.slice(c.end).trimStart();
    const before = line.slice(0, c.start).trimEnd();
    if (/^(원|won|₩|\\)/i.test(after) || /(₩|\\)$/.test(before)) c.price = true;
  }
  return chains;
}

function chainDigits(chain) {
  let corrected = false;
  const parts = chain.groups.map((g) =>
    [...g.raw].map((ch) => {
      if (/\d/.test(ch)) return ch;
      corrected = true;
      return CONFUSABLE[ch] ?? '';
    }).join('')
  ).filter(Boolean);
  return { parts, digits: parts.join(''), corrected };
}

function isPhone(digits, parts) {
  const grouped = parts.length > 1;
  const lens = parts.map((p) => p.length).join('-');
  if (/^01[016789]\d{7,8}$/.test(digits)) {
    return !grouped || /^3-[34]-4$/.test(lens);
  }
  if (/^02\d{7,8}$/.test(digits)) {
    return !grouped || /^2-[34]-4$/.test(lens);
  }
  if (/^0(3[1-3]|4[1-4]|5[1-5]|6[1-4]|70|80)\d{7,8}$/.test(digits)) {
    return !grouped || /^3-[34]-4$/.test(lens);
  }
  if (/^050\d{8,9}$/.test(digits)) {
    return !grouped || /^4-[34]-4$/.test(lens);
  }
  return false;
}

function guessBank(digits, parts) {
  const hits = new Set();
  for (const rule of GUESS_RULES) {
    if (digits.length !== rule.len) continue;
    if (!rule.prefix.some((p) => digits.startsWith(p))) continue;
    if (rule.groups && parts.length > 1) {
      const same = parts.length === rule.groups.length && parts.every((p, i) => p.length === rule.groups[i]);
      if (!same) continue;
    }
    hits.add(rule.bankId);
  }
  // 두 은행의 형식에 모두 맞으면(묶음 없이 적힌 1000…12자리 등) 틀릴 수 있으므로 비워 둔다
  return hits.size === 1 ? [...hits][0] : null;
}

// 주민등록번호 모양 (생년월일 6자리 - 7자리)
function isResidentNo(parts) {
  if (parts.length !== 2 || parts[0].length !== 6 || parts[1].length !== 7) return false;
  const mm = Number(parts[0].slice(2, 4));
  const dd = Number(parts[0].slice(4, 6));
  return mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && /^[1-8]/.test(parts[1]);
}

function cleanName(s) {
  const t = s.replace(/\s+/g, '');
  if (!/^[가-힣]{2,4}$/.test(t)) return null;
  if (HOLDER_STOP.has(t)) return null;
  if (findBanks(t).length) return null;
  return t;
}

/**
 * @param {string[]} rawLines 인식된 줄 (위에서 아래 순서)
 * @returns {{candidates: Array<{digits:string, account:string, bankId:string|null,
 *   bankSource:'line'|'near'|'guess'|null, corrected:boolean, holder:string|null, line:number}>}}
 */
export function parseLines(rawLines) {
  const lines = (rawLines || []).map(normalizeLine);
  const info = lines.map((line) => {
    const banks = findBanks(line);
    const masked = maskSpans(line, banks);
    return { line, masked, banks, chains: extractChains(masked), accounts: [] };
  });

  // 1) 줄마다 계좌 후보 찾기
  for (let i = 0; i < info.length; i++) {
    const it = info[i];
    const usable = it.chains.filter((c) => !c.price);
    const picked = [];
    const rest = [];
    for (const c of usable) {
      const d = chainDigits(c);
      if (d.digits.length >= MIN_DIGITS && d.digits.length <= MAX_DIGITS) picked.push({ chain: c, ...d });
      else rest.push(c);
    }
    // 띄어쓰기로만 나뉜 번호 ("302 1234 5678 91")
    if (!picked.length) {
      let run = [];
      const flush = () => {
        if (run.length > 1) {
          const merged = { groups: run.flatMap((c) => c.groups), start: run[0].start, end: run[run.length - 1].end };
          const d = chainDigits(merged);
          // 띄어쓰기로만 이어진 숫자는 가격 나열일 수 있다: 모든 묶음이 00으로 끝나거나,
          // 글자를 숫자로 바꿔야만 맞는 경우("500g")는 계좌로 보지 않는다
          const priceLike = merged.groups.every((g) => /00$/.test(g.raw));
          if (d.digits.length >= MIN_DIGITS && d.digits.length <= MAX_DIGITS && !priceLike && !d.corrected) {
            picked.push({ chain: merged, ...d });
          }
        }
        run = [];
      };
      for (const c of it.chains) {
        if (c.price) { flush(); continue; }
        if (run.length && !c.spaceBefore) flush();
        run.push(c);
      }
      flush();
    }
    const hasBank = it.banks.length > 0;
    const wordy = PHONE_WORDS.test(it.line) || BIZ_WORDS.test(it.line);
    const marked = picked.map((p) => ({
      p,
      // 전화번호·사업자번호·주민번호 모양
      odd: isPhone(p.digits, p.parts) || p.parts.map((x) => x.length).join('-') === '3-2-5' || isResidentNo(p.parts),
    }));
    const hasPlain = marked.some((m) => !m.odd);
    for (const { p, odd } of marked) {
      if (!hasBank) {
        // 은행 이름이 없는 줄: 전화·사업자 낱말이 있거나 그런 모양이면 버린다
        if (wordy || odd) continue;
      } else if (odd && (hasPlain || BIZ_WORDS.test(it.line))) {
        // 은행 이름이 있는 줄: 그 모양의 번호뿐이면 계좌로 보지만(휴대폰 번호 계좌),
        // 다른 계좌가 같이 있으면 전화번호로 본다 ("농협 302-… 010-…")
        continue;
      }
      it.accounts.push(p);
    }
    it.leftover = picked.length ? [] : rest;
  }

  // 2) 두 줄에 걸쳐 적힌 번호 (숫자만 있는 줄이 이어질 때)
  for (let i = 0; i + 1 < info.length; i++) {
    const a = info[i];
    const b = info[i + 1];
    if (a.accounts.length || b.accounts.length) continue;
    const pure = (it) => it.leftover && it.leftover.length === 1 && !/[가-힣A-Za-z]/.test(it.line.replace(new RegExp(`[${escapeRe(CONF_CLASS)}]`, 'g'), ''));
    if (!pure(a) || !pure(b)) continue;
    const merged = { groups: [...a.leftover[0].groups, ...b.leftover[0].groups] };
    const d = chainDigits(merged);
    if (d.digits.length >= MIN_DIGITS && d.digits.length <= MAX_DIGITS && !isPhone(d.digits, d.parts)) {
      a.accounts.push({ chain: merged, ...d, endsOnNextLine: true });
      b.leftover = [];
    }
  }

  // 3) 은행과 예금주 붙이기
  const accountLines = info.map((it, i) => (it.accounts.length ? i : -1)).filter((i) => i >= 0);
  const candidates = [];
  const seen = new Set();
  for (const i of accountLines) {
    const it = info[i];
    const prevAcc = Math.max(-1, ...accountLines.filter((x) => x < i));
    const nextAcc = Math.min(info.length, ...accountLines.filter((x) => x > i));
    for (const acc of it.accounts) {
      if (seen.has(acc.digits)) continue;
      seen.add(acc.digits);
      let bankId = null;
      let bankSource = null;

      if (it.banks.length) {
        // 같은 줄: 번호 앞에 있는 가장 가까운 이름, 없으면 뒤의 이름
        const before = it.banks.filter((b) => b.end <= acc.chain.start).pop();
        const pick = before || it.banks[0];
        bankId = pick.bankId;
        bankSource = 'line';
      } else {
        const near = (j) => {
          const o = info[j];
          if (!o || !o.banks.length) return null;
          const strong = o.banks.find((b) => b.strong);
          if (strong) return strong.bankId;
          // 약한 이름은 그 줄에 그 이름만 적혀 있고 바로 붙은 줄일 때만 인정
          const only = o.line.replace(/\s+/g, '').replace(/은행$/, '');
          if (Math.abs(j - i) === 1 && o.banks.length === 1 && only === o.banks[0].alias) return o.banks[0].bankId;
          return null;
        };
        for (let j = i - 1; j > prevAcc && j >= i - 3 && !bankId; j--) bankId = near(j);
        const from = acc.endsOnNextLine ? i + 2 : i + 1;
        for (let j = from; j < nextAcc && j <= from + 1 && !bankId; j++) bankId = near(j);
        if (bankId) bankSource = 'near';
      }
      if (!bankId) {
        bankId = guessBank(acc.digits, acc.parts);
        if (bankId) bankSource = 'guess';
      }

      candidates.push({
        digits: acc.digits,
        account: acc.parts.length > 1 ? acc.parts.join('-') : acc.digits,
        bankId,
        bankSource,
        corrected: acc.corrected,
        holder: findHolder(info, i, acc, prevAcc, nextAcc),
        line: i,
      });
    }
  }
  return { candidates };
}

function findHolder(info, i, acc, prevAcc, nextAcc) {
  // "예금주: 홍길동"
  for (let j = Math.max(prevAcc + 1, i - 2); j < Math.min(nextAcc, i + 4); j++) {
    const m = /예\s*금\s*주\s*[:;.\-)]?\s*\(?\s*([가-힣](?:\s?[가-힣]){1,3})/.exec(info[j].line);
    if (m) {
      const n = cleanName(m[1]);
      if (n) return n;
    }
  }
  // 같은 줄에서 번호 뒤에 적힌 이름
  if (acc.chain.end != null && !acc.endsOnNextLine) {
    const tail = info[i].masked.slice(acc.chain.end).replace(/[0-9()\[\]:,.\-\/]/g, ' ').trim();
    const n = cleanName(tail);
    if (n) return n;
  }
  // 번호 바로 아래 줄, 없으면 바로 위 줄이 이름만 적힌 줄일 때
  const below = acc.endsOnNextLine ? i + 2 : i + 1;
  for (const j of [below, i - 1]) {
    if (j <= prevAcc || j >= nextAcc || !info[j]) continue;
    const n = cleanName(info[j].line.replace(/[()\[\]:,.\-]/g, ' ').trim());
    if (n) return n;
  }
  return null;
}

// 직접 입력한 번호를 정리한다.
export function cleanManualAccount(input) {
  const s = normalizeLine(input).replace(/[^\d-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return { account: s, digits: s.replace(/-/g, '') };
}

export function isValidLength(digits) {
  return digits.length >= MIN_DIGITS && digits.length <= MAX_DIGITS;
}
