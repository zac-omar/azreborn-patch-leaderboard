// Opens the board page from the toolbar icon, or from the button on azreborn.com/leaderboards (with that page's filters).
const open = (query = '') => chrome.tabs.create({url: chrome.runtime.getURL('board.html') + query});
chrome.action.onClicked.addListener(() => open());
chrome.runtime.onMessage.addListener(m => { if (m?.open === 'board') open(String(m.query || '').slice(0, 300)); });
// Leaderboard pages that were open before an install or update don't have this version yet, so they are loaded again.
// A tab on its way to a page gets this version by itself, and a reload would stop it.
chrome.runtime.onInstalled.addListener(async ({reason}) => {
  if (reason !== 'update' && reason !== 'install') return;
  for (const tab of await chrome.tabs.query({url: 'https://azreborn.com/leaderboards*'})) if (!tab.pendingUrl) chrome.tabs.reload(tab.id);
});
