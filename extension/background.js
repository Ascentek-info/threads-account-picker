// 點工具列圖示 → 在目前分頁啟動圈選
chrome.action.onClicked.addListener(async tab => {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['select.js'] });
  } catch (e) {
    console.warn('無法在此頁啟動圈選', e);
  }
});

// 重複使用同一個 OCR 小視窗:已開著就重新載入並移到前面,否則才新開
async function showOcrWindow() {
  const { ocrWin } = await chrome.storage.session.get('ocrWin');
  if (ocrWin) {
    try {
      const w = await chrome.windows.get(ocrWin, { populate: true });
      const t = w.tabs.find(t => (t.url || '').startsWith(chrome.runtime.getURL('ocr.html')));
      if (t) {
        await chrome.tabs.reload(t.id);
        await chrome.windows.update(ocrWin, { focused: true });
        return;
      }
    } catch (e) { /* 視窗已被關掉,往下新開 */ }
  }
  const w = await chrome.windows.create({ url: 'ocr.html', type: 'popup', width: 480, height: 600 });
  await chrome.storage.session.set({ ocrWin: w.id });
}

// 找出「一般瀏覽器視窗」:優先用發出請求的分頁所在視窗,其次用圈選當下記住的視窗,最後任一一般視窗
async function mainWindowId(opener) {
  const wins = (await chrome.windows.getAll()).filter(w => w.type === 'normal');
  const ids = wins.map(w => w.id);
  if (opener && ids.includes(opener.windowId)) return opener.windowId;
  const { srcWin } = await chrome.storage.session.get('srcWin');
  if (ids.includes(srcWin)) return srcWin;
  return (wins.find(w => w.focused) || wins[0] || {}).id;
}

// 在使用者原本的瀏覽器視窗開啟個人頁
async function peek(url, opener) {
  if (!/^https:\/\/www\.threads\.(com|net)\/@[A-Za-z0-9._]+\/?$/.test(url)) return;
  const winId = await mainWindowId(opener);
  const props = { url, active: true };
  if (winId != null) props.windowId = winId;   // 沒有一般視窗時,交給瀏覽器自己決定
  if (opener && opener.windowId === winId) props.openerTabId = opener.id;
  await chrome.tabs.create(props);
  if (winId != null) chrome.windows.update(winId, { focused: true });
}

// select.js 圈選完成後要求 OCR:截取可見分頁,交給 OCR 視窗辨識
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'peek') { peek(msg.url, sender.tab); return; }
  if (msg.type === 'closeSelf' && sender.tab) { chrome.windows.remove(sender.tab.windowId).catch(() => {}); return; }
  if (msg.type !== 'ocr' || !sender.tab) return;
  (async () => {
    const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
    await chrome.storage.session.set({ pending: { dataUrl, rect: msg.rect, dpr: msg.dpr }, srcWin: sender.tab.windowId });
    await showOcrWindow();
  })();
});
