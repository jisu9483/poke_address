// 도메인이 정해지면 한 번 실행한다. 미리보기 카드(og 태그)와 공식 주소 표시에 쓰인다.
// 사용: node tools/set-domain.mjs https://아이디.github.io/저장소/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = process.argv[2];
if (!arg || !/^https:\/\/[^/]+\//.test(arg.endsWith('/') ? arg : arg + '/')) {
  console.error('사용: node tools/set-domain.mjs https://주소/   (https로 시작하는 전체 주소)');
  process.exit(1);
}
const url = arg.endsWith('/') ? arg : arg + '/';
const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs');

const index = path.join(docs, 'index.html');
let html = fs.readFileSync(index, 'utf8');
html = html
  .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
  .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
  .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${url}og-image.png$2`)
  .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${url}og-image.png$2`);
fs.writeFileSync(index, html);

const cfg = path.join(docs, 'js/config.js');
let js = fs.readFileSync(cfg, 'utf8');
js = js.replace(/SITE_URL: '[^']*'/, `SITE_URL: '${url}'`);
fs.writeFileSync(cfg, js);
console.log(`주소를 ${url} 로 바꿨습니다 (docs/index.html의 메타 태그, docs/js/config.js의 SITE_URL).`);
