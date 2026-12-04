// 은행 사전과 은행 앱 주소 목록. 주소가 바뀌면 이 파일만 고쳐 다시 배포한다.

// 받는 계좌의 은행.
//  strong: 어디에 적혀 있어도 은행으로 보는 이름
//  weak:   일반 단어와 겹쳐서, 계좌번호와 같은 줄에 있을 때만 은행으로 보는 이름
//  toss:   토스 송금 주소에 넣는 은행 표기 (비공식 형식. 기기에서 확인 필요)
export const BANKS = [
  { id: 'nh', name: 'NH농협', strong: ['NH농협', '농협은행', '지역농협', '단위농협', '농협', '축협', 'NH'], weak: [], toss: '농협' },
  { id: 'kb', name: 'KB국민', strong: ['KB국민', '국민은행', 'KB'], weak: ['국민'], toss: '국민' },
  { id: 'shinhan', name: '신한', strong: ['신한은행', '신한'], weak: [], toss: '신한' },
  { id: 'woori', name: '우리', strong: ['우리은행'], weak: ['우리'], toss: '우리' },
  { id: 'hana', name: '하나', strong: ['하나은행', 'KEB하나', 'KEB'], weak: ['하나'], toss: '하나' },
  { id: 'ibk', name: 'IBK기업', strong: ['IBK기업', '기업은행', 'IBK'], weak: ['기업'], toss: '기업' },
  { id: 'kakao', name: '카카오뱅크', strong: ['카카오뱅크', '카뱅'], weak: ['카카오'], toss: '카카오뱅크' },
  { id: 'toss', name: '토스뱅크', strong: ['토스뱅크'], weak: ['토스'], toss: '토스뱅크' },
  { id: 'kbank', name: '케이뱅크', strong: ['케이뱅크', 'K뱅크', '케뱅', 'KBANK'], weak: [], toss: '케이뱅크' },
  { id: 'mg', name: '새마을금고', strong: ['새마을금고', '새마을', 'MG'], weak: [], toss: '새마을금고' },
  { id: 'post', name: '우체국', strong: ['우체국'], weak: [], toss: '우체국' },
  { id: 'cu', name: '신협', strong: ['신협'], weak: [], toss: '신협' },
  { id: 'suhyup', name: '수협', strong: ['수협은행', '수협'], weak: [], toss: '수협' },
  { id: 'im', name: 'iM뱅크', strong: ['IM뱅크', '아이엠뱅크', '대구은행'], weak: ['대구'], toss: '대구' },
  { id: 'busan', name: '부산', strong: ['부산은행', 'BNK부산'], weak: ['부산'], toss: '부산' },
  { id: 'kn', name: '경남', strong: ['경남은행', 'BNK경남'], weak: ['경남'], toss: '경남' },
  { id: 'gj', name: '광주', strong: ['광주은행'], weak: ['광주'], toss: '광주' },
  { id: 'jb', name: '전북', strong: ['전북은행'], weak: ['전북'], toss: '전북' },
  { id: 'jeju', name: '제주', strong: ['제주은행'], weak: ['제주'], toss: '제주' },
  { id: 'sc', name: 'SC제일', strong: ['SC제일', '제일은행', 'SC'], weak: [], toss: 'SC제일' },
  { id: 'citi', name: '씨티', strong: ['씨티은행', '시티은행', '씨티', 'CITI'], weak: [], toss: '씨티' },
  { id: 'kdb', name: 'KDB산업', strong: ['산업은행', 'KDB'], weak: ['산업'], toss: '산업' },
];

export function bankById(id) {
  return BANKS.find((b) => b.id === id) || null;
}

// 은행명이 없을 때 번호 형식으로 추정하는 규칙. 추정한 결과는 화면에 "추정"으로 표시한다.
//  len: 전체 자릿수, prefix: 앞자리, groups: 하이픈으로 나뉜 묶음의 자릿수(적혀 있을 때만 비교)
export const GUESS_RULES = [
  { bankId: 'kakao', len: 13, prefix: ['3333'] },
  { bankId: 'woori', len: 13, prefix: ['1002'] },
  { bankId: 'toss', len: 12, prefix: ['1000'], groups: [4, 4, 4] },
  { bankId: 'kbank', len: 12, prefix: ['100'], groups: [3, 3, 6] },
  { bankId: 'shinhan', len: 12, prefix: ['110'], groups: [3, 3, 6] },
  { bankId: 'nh', len: 13, prefix: ['301', '302', '312', '351', '352', '356'], groups: [3, 4, 4, 2] },
];

// 보내는 데 쓰는 은행 앱.
//  mode 'direct': 복사한 뒤 앱을 바로 연다 (주소가 확인된 앱만)
//  mode 'copy':   복사만 하고, 앱은 사용자가 연다 (주소를 확인하지 못한 앱)
//  ios: URL 스킴, android: 인텐트에 넣는 스킴과 패키지
export const APPS = [
  { id: 'toss', name: '토스', initial: '토', mode: 'direct', popular: true, ios: 'supertoss://', android: { scheme: 'supertoss', pkg: 'viva.republica.toss' }, prefill: 'toss' },
  { id: 'kakaobank', name: '카카오뱅크', initial: '카', mode: 'direct', popular: true, ios: 'kakaobank://', android: { scheme: 'kakaobank', pkg: 'com.kakaobank.channel' } },
  { id: 'kbstar', name: 'KB스타뱅킹', initial: 'K', mode: 'direct', popular: true, ios: 'kbbank://', android: { scheme: 'kbbank', pkg: 'com.kbstar.kbbank' } },
  { id: 'wooriwon', name: '우리WON뱅킹', initial: '우', mode: 'direct', popular: true, ios: 'newsmartpib://', android: { scheme: 'newsmartpib', pkg: 'com.wooribank.smart.npib' } },
  { id: 'shinhan', name: '신한 SOL', initial: '신', mode: 'copy' },
  { id: 'nhallone', name: 'NH올원뱅크', initial: 'N', mode: 'copy' },
  { id: 'hana', name: '하나원큐', initial: '하', mode: 'copy' },
  { id: 'ibk', name: 'IBK기업', initial: 'I', mode: 'copy' },
  { id: 'kbank', name: '케이뱅크', initial: '케', mode: 'copy' },
  { id: 'mg', name: '새마을금고', initial: '새', mode: 'copy' },
  { id: 'post', name: '우체국', initial: '우', mode: 'copy' },
  { id: 'cu', name: '신협', initial: '신', mode: 'copy' },
  { id: 'suhyup', name: '수협', initial: '수', mode: 'copy' },
  { id: 'im', name: 'iM뱅크', initial: 'i', mode: 'copy' },
  { id: 'busan', name: '부산은행', initial: '부', mode: 'copy' },
  { id: 'kn', name: '경남은행', initial: '경', mode: 'copy' },
  { id: 'gj', name: '광주은행', initial: '광', mode: 'copy' },
  { id: 'jb', name: '전북은행', initial: '전', mode: 'copy' },
  { id: 'jeju', name: '제주은행', initial: '제', mode: 'copy' },
  { id: 'sc', name: 'SC제일은행', initial: 'S', mode: 'copy' },
  { id: 'citi', name: '씨티모바일', initial: '씨', mode: 'direct', ios: 'citimobileapp://', android: { scheme: 'citimobileapp', pkg: 'kr.co.citibank.citimobile' } },
];

export function appById(id) {
  return APPS.find((a) => a.id === id) || null;
}
