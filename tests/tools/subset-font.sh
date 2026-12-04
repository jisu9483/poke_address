#!/bin/sh
# 화면에 쓰는 글자만 남긴 Jua 글꼴을 만든다 (docs/fonts/jua-subset.woff2).
# 화면 문구나 은행 이름을 바꾼 뒤 다시 실행한다. 빠진 글자는 기기의 기본 글꼴로 보인다.
# 준비: pip install fonttools brotli, Jua-Regular.ttf (Google Fonts, SIL OFL)
# 사용: sh tests/tools/subset-font.sh /경로/Jua-Regular.ttf
set -e
cd "$(dirname "$0")/../.."
SRC="$1"
TEXT="$(cat docs/*.html docs/js/app.js docs/js/banks.js docs/js/inapp.js docs/js/return.js)"
pyftsubset "$SRC" --text="$TEXT 0123456789-·%" --unicodes="U+0020-007E" \
  --flavor=woff2 --layout-features='*' --output-file=docs/fonts/jua-subset.woff2
ls -l docs/fonts/jua-subset.woff2
