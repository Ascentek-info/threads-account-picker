const $ = id => document.getElementById(id);

function candidates(text) {
  const out = [];
  for (const m of text.matchAll(/threads\.(?:com|net)\/@([A-Za-z0-9._]{2,30})/g)) out.push(m[1]);
  for (const m of text.matchAll(/@([A-Za-z0-9._]{2,30})/g)) out.push(m[1]);
  const stop = ['threads', 'instagram', 'https', 'http', 'www', 'com', 'net', 'reply', 'repost', 'share', 'like', 'more'];
  for (let w of text.split(/[\s·•|,;:()\[\]]+/)) {
    w = w.replace(/^[._@]+|[._@]+$/g, '');
    if (/^[A-Za-z0-9._]{3,30}$/.test(w) && /[A-Za-z]/.test(w) && !/^\d+[smhdw]$/.test(w) && !stop.includes(w.toLowerCase())) out.push(w);
  }
  // OCR 常吃掉底線:「帳號 · 時間」前的相鄰詞,補上用 _ / . 串起來的候選並排最前
  const firstLine = text.split('\n').find(l => /[A-Za-z0-9]{2}/.test(l)) || '';   // 只串同一行,不跨行
  const head = firstLine.split(/[·•]/)[0].trim();
  // 只串「開頭緊鄰」的詞:遇到藍勾勾、> 主題標籤等符號就停,後面的字不屬於帳號
  const tokens = head.split(/\s+/), isWord = p => /^[A-Za-z0-9._]+$/.test(p);
  let start = 0;
  while (start < tokens.length && (!isWord(tokens[start]) || tokens[start].length === 1)) start++;   // 略過大頭貼雜訊
  let end = start;
  while (end < tokens.length && isWord(tokens[end])) end++;
  let parts = tokens.slice(start, end);
  const time = parts.findIndex((p, i) => i > 0 && /^\d{1,2}[smhdw]?$/.test(p));   // 後面的時間不要串進帳號
  if (time > 0) parts = parts.slice(0, time);
  const joined = parts.length >= 2 && parts.length <= 4 ? [parts.join('_'), parts.join('.')] : [];
  return [...new Set([...joined, ...out])];
}

// 帳號是深色粗字,「6分鐘」這類時間是淺灰字:以兩者之間的亮度切開,只留深色字(輸入需為淺底深字)
function dropGreyText(px) {
  const hist = new Array(256).fill(0), n = px.length / 4;
  const lum = i => Math.round((px[i] + px[i + 1] + px[i + 2]) / 3);
  for (let i = 0; i < px.length; i += 4) hist[lum(i)]++;
  const pct = q => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= n * q) return v; } return 255; };
  const dark = pct(0.01), bg = pct(0.6), thr = dark + (bg - dark) * 0.42;
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = lum(i) < thr ? 0 : 255;
}

function updateLink() {
  const h = $('handle').value.trim().replace(/^@/, '');
  $('link').textContent = h ? `https://www.threads.com/@${h}` : '';
}

(async () => {
  const { pending } = await chrome.storage.session.get('pending');
  if (!pending) { $('status').textContent = '沒有待辨識的截圖'; return; }
  const img = new Image(); img.src = pending.dataUrl; await img.decode();
  const k = pending.dpr || 1;
  const sx = pending.rect.x * k, sy = pending.rect.y * k, sw = pending.rect.w * k, sh = pending.rect.h * k;
  const cv = document.createElement('canvas'); const up = 2;
  cv.width = sw * up; cv.height = sh * up;
  const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  // 深色背景反相,提高辨識率
  const d = ctx.getImageData(0, 0, cv.width, cv.height); let sum = 0;
  for (let i = 0; i < d.data.length; i += 4) sum += (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3;
  if (sum / (d.data.length / 4) < 110) {
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = 255 - d.data[i]; d.data[i + 1] = 255 - d.data[i + 1]; d.data[i + 2] = 255 - d.data[i + 2]; }
    ctx.putImageData(d, 0, 0);
  }
  $('crop').src = cv.toDataURL();

  const base = chrome.runtime.getURL('lib/');
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false, gzip: true,
  });
  // 先用濾掉灰色時間字的版本辨識;沒有結果才退回原圖
  const clean = document.createElement('canvas'); clean.width = cv.width; clean.height = cv.height;
  const cctx = clean.getContext('2d'); cctx.drawImage(cv, 0, 0);
  const cd = cctx.getImageData(0, 0, clean.width, clean.height); dropGreyText(cd.data); cctx.putImageData(cd, 0, 0);
  let { data } = await worker.recognize(clean);
  let cs = candidates(data.text);
  if (!cs.length) { ({ data } = await worker.recognize(cv)); cs = candidates(data.text); }
  await worker.terminate();
  $('raw').textContent = data.text.trim() || '(沒有辨識到文字)';
  $('status').textContent = cs.length ? '點選候選帳號,或手動修正(0/O、l/I 容易混淆):' : '沒辨識到帳號,請手動輸入或換個範圍重框';
  cs.forEach(c => { const sp = document.createElement('span'); sp.textContent = c; sp.onclick = () => { $('handle').value = c; updateLink(); }; $('cands').appendChild(sp); });
  if (cs.length) $('handle').value = cs[0];
  updateLink();
})().catch(e => { $('status').textContent = '辨識失敗:' + e.message; });

$('handle').addEventListener('input', updateLink);
chrome.storage.local.get('autoClose').then(v => { $('auto').checked = v.autoClose !== false; });
$('auto').onchange = () => chrome.storage.local.set({ autoClose: $('auto').checked });
let closeTimer = null;
function cancelClose() { clearInterval(closeTimer); closeTimer = null; $('open').textContent = '開啟個人頁'; }
$('auto').addEventListener('change', () => { if (!$('auto').checked) cancelClose(); });
$('open').onclick = async () => {
  if (!$('link').textContent) return;
  chrome.runtime.sendMessage({ type: 'peek', url: $('link').textContent });
  if (!$('auto').checked || closeTimer) return;
  let left = 10;
  const tick = () => { $('open').textContent = `已開啟,${left} 秒後關閉此視窗…`; };
  tick();
  closeTimer = setInterval(() => {
    left--;
    if (left <= 0) { clearInterval(closeTimer); chrome.runtime.sendMessage({ type: 'closeSelf' }); }
    else tick();
  }, 1000);
};
$('copy').onclick = () => navigator.clipboard.writeText($('link').textContent);
