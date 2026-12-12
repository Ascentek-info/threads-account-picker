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
  const head = text.split(/[·•]/)[0].trim();
  const parts = head.split(/\s+/).filter(p => /^[A-Za-z0-9._]+$/.test(p));
  const joined = parts.length >= 2 && parts.length <= 4 ? [parts.join('_'), parts.join('.')] : [];
  return [...new Set([...joined, ...out])];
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
  const { data } = await worker.recognize(cv);
  await worker.terminate();
  $('raw').textContent = data.text.trim() || '(沒有辨識到文字)';
  const cs = candidates(data.text.replace(/\n/g, ' '));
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
  closeTimer = setInterval(async () => {
    left--;
    if (left <= 0) { clearInterval(closeTimer); const w = await chrome.windows.getCurrent(); chrome.windows.remove(w.id); }
    else tick();
  }, 1000);
};
$('copy').onclick = () => navigator.clipboard.writeText($('link').textContent);
