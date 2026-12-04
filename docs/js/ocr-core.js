// 인식 파이프라인 (글자 영역 검출 → 줄 단위 인식). 워커와 시험 페이지가 함께 쓴다.
// 화면(DOM)이나 캔버스에 기대지 않고 RGBA 배열만 다룬다.

const DET_MAX_SIDE = 640;      // 검출용으로 줄인 긴 변 길이
const DET_THRESH = 0.3;        // 글자 픽셀로 보는 확률
const DET_BOX_THRESH = 0.5;    // 영역 평균 확률 하한
const UNCLIP_RATIO = 1.6;      // 검출 영역을 글자 바깥까지 넓히는 비율
const REC_HEIGHT = 48;
const REC_STRETCH = 1.25;      // 가로로 조금 늘려 읽으면 같은 숫자가 이어질 때 누락이 줄어든다


const REC_MAX_WIDTH = 800;
const MAX_LINES = 14;

export async function createEngine({ ort, detModel, recModel, dictText, sessionOptions }) {
  const opts = sessionOptions || { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const det = await ort.InferenceSession.create(detModel, opts);
  const rec = await ort.InferenceSession.create(recModel, opts);
  // 0번은 CTC 빈칸, 마지막은 띄어쓰기
  const dict = [''].concat(dictText.replace(/\r/g, '').replace(/\n$/, '').split('\n'), [' ']);

  async function detect(img) {
    const scale = Math.min(1, DET_MAX_SIDE / Math.max(img.width, img.height));
    const w = Math.max(32, Math.round((img.width * scale) / 32) * 32);
    const h = Math.max(32, Math.round((img.height * scale) / 32) * 32);
    const input = resizeToCHW(img, w, h, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
    const out = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, h, w]) });
    const map = out[det.outputNames[0]].data;
    return boxesFromMap(map, w, h, img.width / w, img.height / h);
  }

  async function readLine(img, box) {
    const ratio = (box.w / box.h) * REC_STRETCH;
    const tw = Math.max(16, Math.min(REC_MAX_WIDTH, Math.round(REC_HEIGHT * ratio)));
    const input = cropRotatedToCHW(img, box, tw, REC_HEIGHT);
    const out = await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, REC_HEIGHT, tw]) });
    const t = out[rec.outputNames[0]];
    return ctcDecode(t.data, t.dims[1], t.dims[2], dict);
  }

  async function recognize(img) {
    const t0 = now();
    let boxes = await detect(img);
    const tDet = now();
    // 너무 작은 영역은 읽어도 틀리므로 버리고, 큰 것부터 정해진 수만 읽는다
    boxes = boxes.filter((b) => b.h >= 8 && b.w >= 12);
    if (boxes.length > MAX_LINES) {
      boxes = boxes.slice().sort((a, b) => b.w * b.h - a.w * a.h).slice(0, MAX_LINES);
    }
    boxes.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
    const lines = [];
    for (const box of boxes) {
      const r = await readLine(img, box);
      if (r.text.trim()) lines.push({ text: r.text.trim(), score: r.score, box });
    }
    return { lines: groupIntoRows(lines), ms: now() - t0, detMs: tDet - t0 };
  }

  return { recognize, detect, readLine };
}

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// RGBA → 정규화한 CHW(BGR 순서, 모델 학습 때와 같게). 양선형 보간.
function resizeToCHW(img, tw, th, mean, std) {
  const { data, width: sw, height: sh } = img;
  const out = new Float32Array(3 * tw * th);
  const plane = tw * th;
  const xr = sw / tw;
  const yr = sh / th;
  for (let y = 0; y < th; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * yr - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < tw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * xr - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = fx - x0;
      const i00 = (y0 * sw + x0) * 4;
      const i01 = (y0 * sw + x1) * 4;
      const i10 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = y * tw + x;
      for (let c = 0; c < 3; c++) {
        const v =
          (data[i00 + c] * (1 - wx) + data[i01 + c] * wx) * (1 - wy) +
          (data[i10 + c] * (1 - wx) + data[i11 + c] * wx) * wy;
        // c: 0=R,1=G,2=B → 채널 순서를 B,G,R로 넣는다
        out[(2 - c) * plane + o] = (v / 255 - mean[2 - c]) / std[2 - c];
      }
    }
  }
  return out;
}

// 기울어진 사각형 영역을 똑바로 펴서 잘라낸다.
function cropRotatedToCHW(img, box, tw, th) {
  const { data, width: sw, height: sh } = img;
  const out = new Float32Array(3 * tw * th);
  const plane = tw * th;
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  for (let y = 0; y < th; y++) {
    const v = ((y + 0.5) / th - 0.5) * box.h;
    for (let x = 0; x < tw; x++) {
      const u = ((x + 0.5) / tw - 0.5) * box.w;
      let fx = box.cx + u * cos - v * sin;
      let fy = box.cy + u * sin + v * cos;
      fx = Math.min(sw - 1, Math.max(0, fx));
      fy = Math.min(sh - 1, Math.max(0, fy));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const wx = fx - x0;
      const wy = fy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i01 = (y0 * sw + x1) * 4;
      const i10 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = y * tw + x;
      for (let c = 0; c < 3; c++) {
        const val =
          (data[i00 + c] * (1 - wx) + data[i01 + c] * wx) * (1 - wy) +
          (data[i10 + c] * (1 - wx) + data[i11 + c] * wx) * wy;
        out[(2 - c) * plane + o] = (val / 255 - 0.5) / 0.5;
      }
    }
  }
  return out;
}

// 확률 지도에서 이어진 덩어리를 찾아 기울어진 사각형으로 바꾼다.
function boxesFromMap(map, w, h, sx, sy) {
  const labels = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  const comps = [];
  let next = 0;
  for (let start = 0; start < w * h; start++) {
    if (map[start] < DET_THRESH || labels[start]) continue;
    next++;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = next;
    let n = 0, sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0, sumP = 0;
    const pts = [];
    while (sp) {
      const p = stack[--sp];
      const px = p % w;
      const py = (p - px) / w;
      n++; sumX += px; sumY += py; sumXX += px * px; sumYY += py * py; sumXY += px * py; sumP += map[p];
      pts.push(p);
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const q = ny * w + nx;
          if (!labels[q] && map[q] >= DET_THRESH) { labels[q] = next; stack[sp++] = q; }
        }
      }
    }
    if (n < 12 || sumP / n < DET_BOX_THRESH) continue;
    const mx = sumX / n;
    const my = sumY / n;
    const cxx = sumXX / n - mx * mx;
    const cyy = sumYY / n - my * my;
    const cxy = sumXY / n - mx * my;
    comps.push({ pts, mx, my, cxx, cyy, cxy, n });
  }

  // 길쭉한 덩어리들의 기울기로 팻말 전체의 기울기를 정한다 (짧은 글자는 방향이 불안정)
  let skew = 0;
  let weight = 0;
  for (const c of comps) {
    const l1 = (c.cxx + c.cyy) / 2 + Math.sqrt(((c.cxx - c.cyy) / 2) ** 2 + c.cxy ** 2);
    const l2 = (c.cxx + c.cyy) / 2 - Math.sqrt(((c.cxx - c.cyy) / 2) ** 2 + c.cxy ** 2);
    c.elong = Math.sqrt(l1 / Math.max(l2, 1e-6));
    c.theta = 0.5 * Math.atan2(2 * c.cxy, c.cxx - c.cyy);
    if (c.elong >= 3 && Math.abs(c.theta) < Math.PI / 4) {
      skew += c.theta * c.n;
      weight += c.n;
    }
  }
  skew = weight ? skew / weight : 0;

  const boxes = [];
  for (const c of comps) {
    let theta = c.elong >= 3 && Math.abs(c.theta) < Math.PI / 4 ? c.theta : skew;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of c.pts) {
      const px = p % w;
      const py = (p - px) / w;
      const u = px * cos + py * sin;
      const v = -px * sin + py * cos;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    let bw = maxU - minU + 1;
    let bh = maxV - minV + 1;
    if (Math.min(bw, bh) < 3) continue;
    const d = (bw * bh * UNCLIP_RATIO) / (2 * (bw + bh));
    bw += 2 * d;
    bh += 2 * d;
    const cu = (minU + maxU) / 2;
    const cv = (minV + maxV) / 2;
    const cx = cu * cos - cv * sin;
    const cy = cu * sin + cv * cos;
    // 검출 좌표 → 원본 좌표 (가로세로 비율이 같다고 보고 평균 배율을 쓴다)
    const s = (sx + sy) / 2;
    boxes.push({ cx: (cx + 0.5) * sx, cy: (cy + 0.5) * sy, w: bw * s, h: bh * s, angle: theta });
  }
  return boxes;
}

function ctcDecode(data, T, C, dict) {
  let text = '';
  let prev = 0;
  let sum = 0;
  let count = 0;
  for (let t = 0; t < T; t++) {
    let best = 0;
    let bestV = -Infinity;
    const off = t * C;
    for (let c = 0; c < C; c++) {
      const v = data[off + c];
      if (v > bestV) { bestV = v; best = c; }
    }
    if (best !== 0 && best !== prev) {
      text += dict[best] ?? '';
      sum += bestV;
      count++;
    }
    prev = best;
  }
  return { text, score: count ? sum / count : 0 };
}

// 같은 줄에 있는 조각들을 한 줄로 묶는다 ("농협"과 "302-..."이 따로 검출되는 경우).
// 팻말이 기울어 있으면 같은 줄이라도 화면상의 높이가 달라지므로, 기울기를 편 좌표로 비교한다.
function groupIntoRows(lines) {
  if (!lines.length) return [];
  const angles = lines.map((l) => l.box.angle).sort((a, b) => a - b);
  const skew = angles[Math.floor(angles.length / 2)];
  const cos = Math.cos(skew);
  const sin = Math.sin(skew);
  const items = lines.map((ln) => ({
    ln,
    u: ln.box.cx * cos + ln.box.cy * sin,   // 줄 방향 위치
    v: -ln.box.cx * sin + ln.box.cy * cos,  // 줄에 수직인 위치
  }));
  items.sort((a, b) => a.v - b.v);
  const rows = [];
  for (const it of items) {
    const row = rows.find((r) => Math.abs(r.v - it.v) < Math.min(r.h, it.ln.box.h) * 0.5);
    if (row) {
      row.parts.push(it);
      row.v = row.parts.reduce((s, p) => s + p.v, 0) / row.parts.length;
      row.h = Math.max(row.h, it.ln.box.h);
    } else {
      rows.push({ v: it.v, h: it.ln.box.h, parts: [it] });
    }
  }
  rows.sort((a, b) => a.v - b.v);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.u - b.u);
    return {
      text: r.parts.map((p) => p.ln.text).join(' '),
      score: Math.min(...r.parts.map((p) => p.ln.score)),
      cy: r.v,
      h: r.h,
    };
  });
}
