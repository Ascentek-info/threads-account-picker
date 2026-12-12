// 圈選覆蓋層:拖曳框住帳號 → 先用網頁 DOM 精準比對,找不到再 OCR(框到圖片內的帳號)
(() => {
  if (window.__tbSelecting) return;
  window.__tbSelecting = true;
  const HREF_RE = /^(?:https?:\/\/[^/]+)?\/@([A-Za-z0-9._]+)(?:\/post\/[^/]*)?\/?(?:[?#].*)?$/;
  const css = (el, s) => Object.assign(el.style, s);

  const overlay = document.createElement('div');
  css(overlay, { position: 'fixed', inset: '0', zIndex: 2147483647, cursor: 'crosshair', background: 'rgba(0,0,0,.25)' });
  const box = document.createElement('div');
  css(box, { position: 'fixed', border: '2px solid #ff4d4f', background: 'rgba(255,77,79,.12)', display: 'none', pointerEvents: 'none' });
  const tip = document.createElement('div');
  tip.textContent = '拖曳圈住要辨識的帳號 (Esc 取消)';
  css(tip, { position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', background: '#222', color: '#fff', padding: '8px 14px', borderRadius: '8px', font: '14px sans-serif', pointerEvents: 'none' });
  overlay.append(box, tip);
  document.documentElement.appendChild(overlay);

  let p0 = null, rect = null;
  const cleanup = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); window.__tbSelecting = false; };
  const onKey = e => { if (e.key === 'Escape') cleanup(); };
  document.addEventListener('keydown', onKey, true);

  overlay.addEventListener('mousedown', e => { p0 = { x: e.clientX, y: e.clientY }; box.style.display = 'block'; e.preventDefault(); });
  overlay.addEventListener('mousemove', e => {
    if (!p0) return;
    rect = { x: Math.min(p0.x, e.clientX), y: Math.min(p0.y, e.clientY), w: Math.abs(e.clientX - p0.x), h: Math.abs(e.clientY - p0.y) };
    css(box, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
  });
  overlay.addEventListener('mouseup', () => {
    const r = rect; cleanup();
    if (!r || r.w < 6 || r.h < 6) return;
    finish(r);
  });

  function domHandles(r) {
    const found = new Map();
    document.querySelectorAll('a[href]').forEach(a => {
      const m = HREF_RE.exec(a.getAttribute('href'));
      if (!m) return;
      const b = a.getBoundingClientRect();
      const w = Math.min(b.right, r.x + r.w) - Math.max(b.left, r.x);
      const h = Math.min(b.bottom, r.y + r.h) - Math.max(b.top, r.y);
      if (w <= 0 || h <= 0) return;
      const handle = m[1];
      const score = (a.textContent.trim() === handle ? 2 : 0) + (w * h) / (b.width * b.height + 1);
      if (!found.has(handle) || found.get(handle) < score) found.set(handle, score);
    });
    return [...found.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }

  function runOcr(r) {
    setTimeout(() => chrome.runtime.sendMessage({ type: 'ocr', rect: r, dpr: window.devicePixelRatio }), 150);
  }

  function finish(r) {
    const handles = domHandles(r);
    if (!handles.length) { runOcr(r); return; }   // 框內沒有帳號連結 → 可能是圖片,交給 OCR
    const panel = document.createElement('div');
    css(panel, { position: 'fixed', left: Math.max(8, r.x) + 'px', top: Math.min(innerHeight - 160, r.y + r.h + 8) + 'px', zIndex: 2147483647,
      background: '#fff', color: '#111', border: '1px solid #bbb', borderRadius: '10px', padding: '10px 12px', font: '14px sans-serif', boxShadow: '0 6px 20px rgba(0,0,0,.35)' });
    const title = document.createElement('div'); title.textContent = '圈選範圍內的帳號:'; title.style.marginBottom = '6px';
    panel.appendChild(title);
    handles.forEach(h => {
      const a = document.createElement('a');
      a.href = `${location.origin}/@${h}`; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = `@${h} → ${a.href}`;
      css(a, { display: 'block', color: '#0a58ca', margin: '3px 0' });
      a.addEventListener('click', e => { e.preventDefault(); chrome.runtime.sendMessage({ type: 'peek', url: a.href }); });
      panel.appendChild(a);
    });
    const lab = document.createElement('label'); css(lab, { display: 'block', marginTop: '6px', fontSize: '13px', cursor: 'pointer' });
    const cbx = document.createElement('input'); cbx.type = 'checkbox'; cbx.style.marginRight = '4px';
    chrome.storage.local.get('autoClose').then(v => { cbx.checked = v.autoClose !== false; });
    cbx.onchange = () => chrome.storage.local.set({ autoClose: cbx.checked });
    lab.append(cbx, '開啟的個人頁 10 秒後自動關閉');
    panel.appendChild(lab);
    const row = document.createElement('div'); css(row, { marginTop: '8px', display: 'flex', gap: '8px' });
    const mk = (t, fn) => { const b = document.createElement('button'); b.textContent = t; css(b, { padding: '3px 10px', cursor: 'pointer' }); b.onclick = fn; return b; };
    row.append(
      mk('複製第一個連結', () => navigator.clipboard.writeText(`${location.origin}/@${handles[0]}`)),
      mk('改用 OCR 辨識圖片文字', () => { panel.remove(); runOcr(r); }),
      mk('關閉', () => panel.remove()));
    panel.appendChild(row);
    document.documentElement.appendChild(panel);
  }
})();
