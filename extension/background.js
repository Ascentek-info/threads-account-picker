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

// select.js 圈選完成後要求 OCR:截取可見分頁,交給 OCR 視窗辨識
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'ocr' || !sender.tab) return;
  (async () => {
    const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
    await chrome.storage.session.set({ pending: { dataUrl, rect: msg.rect, dpr: msg.dpr } });
    await showOcrWindow();
  })();
});
