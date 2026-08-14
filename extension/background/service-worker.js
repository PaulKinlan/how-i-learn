// Service worker: open the side panel on action click.

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch {
    // sidePanel.open needs a user gesture in some builds; fall back to setOptions.
    await chrome.sidePanel.setOptions({ tabId: tab.id, enabled: true });
  }
});
