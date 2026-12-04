import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLines, cleanManualAccount, isValidLength, findBanks } from '../../docs/js/parser.js';
import { BANKS, APPS, GUESS_RULES, bankById } from '../../docs/js/banks.js';

const one = (lines) => {
  const { candidates } = parseLines(lines);
  assert.equal(candidates.length, 1, `후보 1개 기대, 실제 ${JSON.stringify(candidates)}`);
  return candidates[0];
};
const none = (lines) => assert.deepEqual(parseLines(lines).candidates, []);

// --- 기본 형태 ---
test('은행·번호·이름이 줄마다 따로', () => {
  const c = one(['계좌이체 환영', '농협', '302-1234-5678-91', '박영희']);
  assert.equal(c.bankId, 'nh');
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.account, '302-1234-5678-91');
  assert.equal(c.bankSource, 'near');
  assert.equal(c.holder, '박영희');
  assert.equal(c.corrected, false);
});

test('은행과 번호가 같은 줄', () => {
  const c = one(['국민은행 123456-04-123456 김철수']);
  assert.equal(c.bankId, 'kb');
  assert.equal(c.bankSource, 'line');
  assert.equal(c.holder, '김철수');
});

test('번호 뒤에 은행이 적힘', () => {
  const c = one(['110-123-456789 신한 (최수진)']);
  assert.equal(c.bankId, 'shinhan');
  assert.equal(c.holder, '최수진');
});

test('은행이 번호 아래 줄에 적힘', () => {
  const c = one(['9002-1234-5678-9', '새마을금고 윤서연']);
  assert.equal(c.bankId, 'mg');
});

test('하이픈 없는 번호', () => {
  const c = one(['카카오뱅크 3333012345678']);
  assert.equal(c.account, '3333012345678');
  assert.equal(c.bankId, 'kakao');
});

test('띄어쓰기로 나뉜 번호', () => {
  const c = one(['농협 302 1234 5678 91']);
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.account, '302-1234-5678-91');
});

test('점으로 나뉜 번호', () => {
  assert.equal(one(['우리은행 1002.345.678901']).digits, '1002345678901');
});

test('하이픈 주변 띄어쓰기와 여러 가지 줄표', () => {
  assert.equal(one(['신한 110 - 123 - 456789']).digits, '110123456789');
  assert.equal(one(['신한 110–123—456789']).digits, '110123456789');
  assert.equal(one(['신한 110ㅡ123ㅡ456789']).digits, '110123456789');
  assert.equal(one(['신한 110~123_456789']).digits, '110123456789');
});

test('전각 숫자', () => {
  assert.equal(one(['농협 ３０２－１２３４－５６７８－９１']).digits, '3021234567891');
});

test('예금주 표기', () => {
  assert.equal(one(['기업은행 123-456789-01-012', '예금주: 한지민']).holder, '한지민');
  assert.equal(one(['예금주 한 지 민', '기업은행 123-456789-01-012']).holder, '한지민');
});

// --- 자릿수 ---
test('10자리와 14자리는 받고, 9자리와 15자리는 버린다', () => {
  assert.equal(one(['하나은행 123-456-7890']).digits.length, 10);
  assert.equal(one(['국민은행 123456-78-901234']).digits.length, 14);
  none(['하나은행 123-456-789']);
  none(['국민은행 123456-78-9012345']);
});

// --- 제외할 숫자 ---
test('가격은 계좌가 아니다', () => {
  none(['붕어빵 3개 2,000원']);
  none(['어묵 1000원 떡볶이 4000원']);
  none(['세트 12,000원']);
});

test('전화번호는 계좌가 아니다', () => {
  none(['문의 010-9876-5432']);
  none(['010-9876-5432']);
  none(['01098765432']);
  none(['02-1234-5678']);
  none(['031-123-4567']);
  none(['TEL 0507-1234-5678']);
  none(['☎ 070-1234-5678']);
});

test('사업자번호는 계좌가 아니다', () => {
  none(['사업자등록번호 123-45-67890']);
  none(['123-45-67890']);
});

test('가격·전화·사업자번호와 섞여 있어도 계좌만 고른다', () => {
  const c = one(['붕어빵 3개 2,000원', '문의 010-9876-5432', '사업자 123-45-67890', '농협 302-1234-5678-91 박영희']);
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.holder, '박영희');
});

test('계좌와 가격이 같은 줄에 있어도 가격을 붙이지 않는다', () => {
  assert.equal(one(['농협 302-1234-5678-91 3,000원']).digits, '3021234567891');
  assert.equal(one(['2000원 농협 302-1234-5678-91']).digits, '3021234567891');
});

test('은행 이름과 함께 적힌 전화번호 형식은 계좌로 본다 (휴대폰 번호 계좌)', () => {
  const c = one(['기업은행 010-1234-5678']);
  assert.equal(c.bankId, 'ibk');
  assert.equal(c.digits, '01012345678');
});

test('0으로 시작해도 전화번호 묶음이 아니면 계좌', () => {
  assert.equal(one(['017-02-123456']).digits, '01702123456');
});

// --- 은행 이름 ---
test('일반 단어와 겹치는 이름은 다른 줄에 있으면 은행이 아니다', () => {
  const c = one(['우리 붕어빵', '302-1234-5678-91']);
  assert.notEqual(c.bankId, 'woori');
  assert.equal(c.bankId, 'nh'); // 번호 형식 추정
  assert.equal(c.bankSource, 'guess');
});

test('부산오뎅은 부산은행이 아니다', () => {
  const c = one(['부산오뎅', '123-4567-8901-23']);
  assert.equal(c.bankId, null);
  assert.equal(c.bankSource, null);
});

test('겹치는 이름도 번호와 같은 줄이면 은행이다', () => {
  assert.equal(one(['우리 1002-345-678901']).bankId, 'woori');
  assert.equal(one(['부산 101-2345-6789-01']).bankId, 'busan');
  assert.equal(one(['하나 123-910012-34507']).bankId, 'hana');
});

test('겹치는 이름이 한 줄에 혼자 적혀 번호 바로 옆 줄이면 은행이다', () => {
  assert.equal(one(['국민', '123456-04-123456']).bankId, 'kb');
  assert.equal(one(['우리', '1002-345-678901']).bankSource, 'near');
});

test('"은행"이 붙으면 어디서든 은행이다', () => {
  assert.equal(one(['우리은행 계좌이체 환영', '감사합니다', '1002-345-678901']).bankId, 'woori');
});

test('영문 약칭', () => {
  assert.equal(one(['NH 302-1234-5678-91']).bankId, 'nh');
  assert.equal(one(['KB 123456-04-123456']).bankId, 'kb');
  assert.equal(one(['IBK 123-456789-01-012']).bankId, 'ibk');
  assert.equal(one(['MG새마을 9002-1234-5678-9']).bankId, 'mg');
  assert.equal(one(['SC제일 123-45-678901']).bankId, 'sc');
});

test('영어 단어 속의 약칭은 은행이 아니다', () => {
  assert.deepEqual(findBanks('THANKS'), []);
  assert.deepEqual(findBanks('SCHOOL'), []);
});

test('글자 사이가 벌어진 은행 이름', () => {
  assert.equal(one(['농 협 302-1234-5678-91']).bankId, 'nh');
  assert.equal(one(['카카오 뱅크', '3333-01-2345678']).bankId, 'kakao');
});

test('긴 이름이 짧은 이름보다 먼저다', () => {
  assert.equal(one(['토스뱅크 1000-1234-5678']).bankId, 'toss');
  assert.equal(one(['카카오뱅크 3333-01-2345678']).bankId, 'kakao');
  assert.equal(one(['NH농협 302-1234-5678-91']).bankId, 'nh');
});

// --- 오독 보정 ---
test('숫자가 영문자로 읽힌 경우를 보정하고 표시한다', () => {
  const c = one(['농협 3O2-I234-5678-91']);
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.account, '302-1234-5678-91');
  assert.equal(c.corrected, true);
});

test('여러 가지 오독 글자', () => {
  assert.equal(one(['신한 l10-l23-4S6789']).digits, '110123456789');
  assert.equal(one(['|002-345-678901']).digits, '1002345678901');
  assert.equal(one(['국민 123456-O4-12345B']).digits, '12345604123458');
});

test('영어 단어에 붙은 글자는 숫자로 바꾸지 않는다', () => {
  none(['No1234567']);
  assert.equal(one(['SOL 110-123-456789']).digits, '110123456789');
});

// --- 추정 ---
test('은행명이 없으면 번호 형식으로 추정한다', () => {
  const k = one(['3333-01-2345678']);
  assert.equal(k.bankId, 'kakao');
  assert.equal(k.bankSource, 'guess');
  assert.equal(one(['1002-345-678901']).bankId, 'woori');
  assert.equal(one(['110-123-456789']).bankId, 'shinhan');
  assert.equal(one(['1000-1234-5678']).bankId, 'toss');
  assert.equal(one(['100-123-456789']).bankId, 'kbank');
});

test('추정할 수 없으면 은행을 비워 둔다', () => {
  const c = one(['987-654-321098']);
  assert.equal(c.bankId, null);
  assert.equal(c.bankSource, null);
});

test('묶음 모양이 다르면 추정하지 않는다', () => {
  assert.equal(one(['110-12-3456789']).bankId, null);
});

test('은행명이 있으면 추정보다 은행명이 먼저다', () => {
  assert.equal(one(['국민은행 3333-01-2345678']).bankId, 'kb');
});

// --- 여러 계좌 ---
test('계좌가 두 개면 둘 다 내놓고 각자의 은행을 붙인다', () => {
  const { candidates } = parseLines(['농협 302-1234-5678-91', '박영희', '국민은행', '123456-04-123456', '김철수']);
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates.map((c) => c.bankId), ['nh', 'kb']);
  assert.deepEqual(candidates.map((c) => c.holder), ['박영희', '김철수']);
});

test('같은 줄에 계좌가 두 개', () => {
  const { candidates } = parseLines(['농협 302-1234-5678-91 / 카카오뱅크 3333-01-2345678']);
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates.map((c) => c.bankId), ['nh', 'kakao']);
});

test('같은 번호가 두 번 적혀 있으면 한 번만', () => {
  assert.equal(parseLines(['농협 302-1234-5678-91', '302-1234-5678-91']).candidates.length, 1);
});

test('앞 계좌의 은행을 뒤 계좌가 가져가지 않는다', () => {
  const { candidates } = parseLines(['농협', '302-1234-5678-91', '987-654-321098']);
  assert.equal(candidates[0].bankId, 'nh');
  assert.equal(candidates[1].bankId, null);
});

// --- 줄이 나뉜 번호 ---
test('두 줄에 걸친 번호를 잇는다', () => {
  const c = one(['농협', '302-1234-', '5678-91', '박영희']);
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.bankId, 'nh');
  assert.equal(c.holder, '박영희');
});

// --- 예금주 ---
test('이름이 아닌 낱말은 예금주로 보지 않는다', () => {
  assert.equal(one(['농협 302-1234-5678-91', '감사합니다']).holder, null);
  assert.equal(one(['계좌이체', '농협 302-1234-5678-91']).holder, null);
  assert.equal(one(['농협 302-1234-5678-91', '맛있는 붕어빵 드세요']).holder, null);
});

// --- 이상한 입력 ---
test('빈 입력과 숫자 없는 입력', () => {
  none([]);
  none(['']);
  none(['계좌이체 환영합니다']);
  none([null, undefined]);
  assert.deepEqual(parseLines(undefined).candidates, []);
});

test('쉼표로 잘못 읽힌 하이픈', () => {
  assert.equal(one(['농협 302-1234,5678-91']).digits, '3021234567891');
});

test('카드번호처럼 긴 숫자는 버린다', () => {
  none(['1234-5678-9012-3456']);
});

// --- 다시 점검하며 찾은 경우 ---
test('한 줄에 계좌와 전화번호가 같이 있으면 전화번호는 버리고 이름은 살린다', () => {
  const c = one(['농협 302-1234-5678-91 박영희 010-1234-5678']);
  assert.equal(c.digits, '3021234567891');
  assert.equal(c.holder, '박영희');
});

test('띄어 쓴 가격 나열은 계좌가 아니다', () => {
  none(['2000 3000 5000']);
  none(['1000 2000 3000']);
  none(['500g 3000 100g 20']);
});

test('사업자번호와 같은 줄에 있는 계좌는 살린다', () => {
  assert.equal(one(['사업자 123-45-67890 농협 302-1234-5678-91']).digits, '3021234567891');
});

test('두 은행의 형식에 모두 맞으면 추정하지 않는다', () => {
  assert.equal(one(['100012345678']).bankId, null);
});

test('주민등록번호 모양은 계좌가 아니다', () => {
  none(['900101-1234567']);
  assert.equal(one(['국민은행 900101-12-345678']).bankId, 'kb');
});

test('검출이 번호를 둘로 쪼개 읽은 경우를 잇는다', () => {
  assert.equal(one(['농협', '302-1234 5678-91']).digits, '3021234567891');
});

// --- 직접 입력 ---
test('직접 입력 정리', () => {
  assert.deepEqual(cleanManualAccount(' 302 1234-5678--91 '), { account: '3021234-5678-91', digits: '3021234567891' });
  assert.deepEqual(cleanManualAccount('３０２-12a34'), { account: '302-1234', digits: '3021234' });
  assert.equal(isValidLength('123456789'), false);
  assert.equal(isValidLength('1234567890'), true);
  assert.equal(isValidLength('12345678901234'), true);
  assert.equal(isValidLength('123456789012345'), false);
});

// --- 설정 파일 ---
test('은행·앱 목록의 형식', () => {
  const ids = new Set();
  for (const b of BANKS) {
    assert.ok(b.id && b.name && Array.isArray(b.strong) && Array.isArray(b.weak));
    assert.ok(!ids.has(b.id), '은행 id 중복 ' + b.id);
    ids.add(b.id);
  }
  const appIds = new Set();
  for (const a of APPS) {
    assert.ok(!appIds.has(a.id), '앱 id 중복 ' + a.id);
    appIds.add(a.id);
    assert.ok(['direct', 'copy'].includes(a.mode));
    if (a.mode === 'direct') {
      assert.match(a.ios, /^[a-z][a-z0-9+.-]*:\/\/$/);
      assert.ok(a.android.scheme && /^[a-z0-9_.]+$/i.test(a.android.pkg));
      assert.equal(a.ios, a.android.scheme + '://');
    }
  }
  assert.equal(APPS.filter((a) => a.popular).length, 4);
  for (const r of GUESS_RULES) assert.ok(bankById(r.bankId), '추정 규칙의 은행 ' + r.bankId);
});
