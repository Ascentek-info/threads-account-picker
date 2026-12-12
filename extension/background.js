// 點工具列圖示 → 在目前分頁啟動圈選
chrome.action.onClicked.addListener(async tab => {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['select.js'] });
  } catch (e) {
    console.warn('無法在此頁啟動圈選', e);
  }
});

// select.js 圈選完成後要求 OCR:截取可見分頁,開小視窗辨識
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== 'ocr' || !sender.tab) return;
  (async () => {
    const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
    await chrome.storage.session.set({ pending: { dataUrl, rect: msg.rect, dpr: msg.dpr } });
    chrome.windows.create({ url: 'ocr.html', type: 'popup', width: 480, height: 600 });
  })();
});
