import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTracker } from '../../docs/js/confirm.js';

const A = { digits: '3021234567891', account: '302-1234-5678-91', bankId: 'nh', bankSource: 'near', holder: '박영희', corrected: false };
const B = { digits: '12345604123456', account: '123456-04-123456', bankId: 'kb', bankSource: 'line', holder: null, corrected: false };
const PHONE = { digits: '01012345678', account: '010-1234-5678', bankId: null, bankSource: null, holder: null, corrected: false };

test('같은 번호가 연속 두 번 읽혀야 확정한다', () => {
  const t = createTracker(2);
  const r1 = t.push([A]);
  assert.equal(r1.confirmed, null);
  assert.equal(r1.streak, 1);
  const r2 = t.push([A]);
  assert.deepEqual(r2.confirmed.map((c) => c.digits), [A.digits]);
});

test('아무것도 못 읽은 프레임이 끼면 처음부터 다시 센다', () => {
  const t = createTracker(2);
  t.push([A]);
  assert.equal(t.push([]).streak, 0);
  assert.equal(t.push([A]).confirmed, null);
  assert.ok(t.push([A]).confirmed);
});

test('한 자리가 다르게 읽힌 번호와 번갈아 나오면 확정하지 않는다', () => {
  const t = createTracker(2);
  const wrong = { ...A, digits: '3021234567897', account: '302-1234-5678-97' };
  for (const c of [A, wrong, A, wrong, A]) assert.equal(t.push([c]).confirmed, null);
});

test('어쩌다 끼어든 다른 번호 때문에 확정이 계속 밀리지 않고, 그 번호는 목록에 넣지 않는다', () => {
  const t = createTracker(2);
  assert.equal(t.push([A]).confirmed, null);
  // 두 번째 프레임에 전화번호가 후보로 끼어듦: 한 프레임만 더 본다
  assert.equal(t.push([A, PHONE]).confirmed, null);
  const r = t.push([A]);
  assert.deepEqual(r.confirmed.map((c) => c.digits), [A.digits]);
});

test('끼어든 번호가 계속 나와도 한 프레임 뒤에는 확정한다', () => {
  const t = createTracker(3);
  t.push([A]); t.push([A]);
  assert.equal(t.push([A, PHONE]).confirmed, null);
  const r = t.push([A, B]);
  assert.deepEqual(r.confirmed.map((c) => c.digits), [A.digits]);
});

test('계좌가 두 개인 팻말은 둘 다 확정해 내놓는다', () => {
  const t = createTracker(2);
  t.push([A, B]);
  const r = t.push([A, B]);
  assert.deepEqual(r.confirmed.map((c) => c.digits), [A.digits, B.digits]);
});

test('두 번째 계좌가 한 프레임 늦게 읽혀도 함께 확정한다', () => {
  const t = createTracker(2);
  t.push([A]);
  assert.equal(t.push([A, B]).confirmed, null);
  const r = t.push([A, B]);
  assert.deepEqual(r.confirmed.map((c) => c.digits), [A.digits, B.digits]);
});

test('은행을 못 읽은 프레임에서는 앞서 읽은 은행과 예금주를 쓴다', () => {
  const t = createTracker(2);
  t.push([A]);
  const r = t.push([{ ...A, bankId: null, bankSource: null, holder: null }]);
  assert.equal(r.confirmed[0].bankId, 'nh');
  assert.equal(r.confirmed[0].holder, '박영희');
});

test('직접 읽은 은행이 추정보다 먼저다 (순서와 무관)', () => {
  const guess = { ...A, bankId: 'kakao', bankSource: 'guess' };
  let t = createTracker(2);
  t.push([guess]);
  assert.equal(t.push([A]).confirmed[0].bankId, 'nh');
  t = createTracker(2);
  t.push([A]);
  const r = t.push([guess]);
  assert.equal(r.confirmed[0].bankId, 'nh');
  assert.equal(r.confirmed[0].bankSource, 'near');
});

test('한 프레임이라도 보정해서 읽었으면 주의 표시를 남긴다', () => {
  const t = createTracker(2);
  t.push([{ ...A, corrected: true }]);
  assert.equal(t.push([A]).confirmed[0].corrected, true);
});

test('reset 뒤에는 앞의 기록이 남지 않는다', () => {
  const t = createTracker(2);
  t.push([A]);
  t.reset();
  assert.equal(t.push([{ ...A, bankId: null, bankSource: null, holder: null }]).confirmed, null);
  const r = t.push([{ ...A, bankId: null, bankSource: null, holder: null }]);
  assert.equal(r.confirmed[0].bankId, null);
  assert.equal(r.confirmed[0].holder, null);
});
