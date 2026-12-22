/* global importScripts, RACOON_BRIDGE_CONFIG, RacoonExtI18n */
importScripts('bridge-config.js', 'i18n.js');

const t = (key, params) => RacoonExtI18n.t(key, params);

const BASE_URL = `http://127.0.0.1:${RACOON_BRIDGE_CONFIG.port}`;
const TOKEN = RACOON_BRIDGE_CONFIG.token;

let activeNativePick = null; // { pickId, tabId, windowId }

async function callBridge(path, method = 'GET', body = null) {
  const headers = {
    'X-Racoon-Token': TOKEN,
  };
  const init = {method, headers};
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, init);
  } catch (_err) {
    return {ok: false, code: 'unreachable', message: t('bg.unreachable')};
  }
  let data = null;
  try {
    data = await res.json();
  } catch (_err) {
    return {ok: false, code: 'bad_response', message: t('bg.badResponse')};
  }
  if (!res.ok) {
    return {
      ok: false,
      code: data?.code || 'error',
      message: data?.message || t('bg.reqFailed', {status: res.status}),
    };
  }
  return {ok: true, data};
}

function closeNativePickSilent(pickId = '') {
  callBridge('/api/native-pick/close', 'POST', {pick_id: pickId}).catch(() => {});
}

function pingSilent() {
  callBridge('/api/ping', 'GET').catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  pingSilent();
});

chrome.runtime.onStartup.addListener(() => {
  pingSilent();
});

// Close the native glass picker immediately when the user switches tabs, closes the tab, or navigates away.
chrome.tabs.onActivated.addListener((info) => {
  if (activeNativePick && info.tabId !== activeNativePick.tabId) {
    const id = activeNativePick.pickId;
    activeNativePick = null;
    closeNativePickSilent(id);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (activeNativePick && tabId === activeNativePick.tabId) {
    const id = activeNativePick.pickId;
    activeNativePick = null;
    closeNativePickSilent(id);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (activeNativePick && tabId === activeNativePick.tabId && changeInfo.url) {
    const id = activeNativePick.pickId;
    activeNativePick = null;
    closeNativePickSilent(id);
  }
});

// Close immediately when the user switches to a DIFFERENT Chrome window.
// (When windowId === WINDOW_ID_NONE, macOS focus went to our own native glass panel or another app;
// Racoon's native frontmost_pid watchdog distinguishes those cleanly.)
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (
    activeNativePick &&
    windowId !== chrome.windows.WINDOW_ID_NONE &&
    activeNativePick.windowId != null &&
    windowId !== activeNativePick.windowId
  ) {
    const id = activeNativePick.pickId;
    activeNativePick = null;
    closeNativePickSilent(id);
  }
});

pingSilent();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') {
    return false;
  }

  (async () => {
    switch (msg.type) {
      case 'RACOON_PING': {
        sendResponse(await callBridge('/api/ping', 'GET'));
        return;
      }
      case 'RACOON_NATIVE_PICK': {
        const tabId = sender?.tab?.id ?? -1;
        const windowId = sender?.tab?.windowId ?? null;
        const pickId = msg.pick_id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        activeNativePick = {pickId, tabId, windowId};
        const resp = await callBridge('/api/native-pick', 'POST', {
          pick_id: pickId,
          url: msg.url || sender?.tab?.url || '',
          input_kind: msg.input_kind || 'user_pass',
          anchor: msg.anchor,
        });
        if (activeNativePick?.pickId === pickId) {
          activeNativePick = null;
        }
        sendResponse(resp);
        return;
      }
      case 'RACOON_NATIVE_ANCHOR': {
        callBridge('/api/native-pick/anchor', 'POST', msg.payload).catch(() => {});
        sendResponse({ok: true});
        return;
      }
      case 'RACOON_NATIVE_CLOSE': {
        const pid = msg.pick_id || activeNativePick?.pickId || '';
        if (!pid || activeNativePick?.pickId === pid) {
          activeNativePick = null;
        }
        closeNativePickSilent(pid);
        sendResponse({ok: true});
        return;
      }
      // Used by Chrome toolbar popup
      case 'RACOON_MATCH': {
        const url = msg.url || sender?.tab?.url || '';
        const query = msg.query || '';
        sendResponse(await callBridge('/api/match', 'POST', {url, query}));
        return;
      }
      case 'RACOON_UNLOCK_TOUCH_ID': {
        sendResponse(await callBridge('/api/unlock-touch-id', 'POST', {}));
        return;
      }
      case 'RACOON_UNLOCK_PASSWORD': {
        sendResponse(await callBridge('/api/unlock-password', 'POST', {master_password: msg.master_password || ''}));
        return;
      }
      case 'RACOON_FILL': {
        const url = msg.url || sender?.tab?.url || '';
        sendResponse(
          await callBridge('/api/fill', 'POST', {
            id: msg.id,
            url,
            mode: msg.mode || 'user_pass',
          }),
        );
        return;
      }
      case 'RACOON_SAVE': {
        sendResponse(
          await callBridge('/api/save', 'POST', {
            title: msg.title || '',
            username: msg.username || '',
            password: msg.password || '',
            url: msg.url || '',
          }),
        );
        return;
      }
      case 'RACOON_SET_LOCALE_MODE': {
        RacoonExtI18n.setMode(msg.mode || 'auto');
        sendResponse({ok: true, locale: RacoonExtI18n.getLocale()});
        return;
      }
      default:
        sendResponse({ok: false, code: 'unknown', message: t('bg.unknownMessage')});
    }
  })();

  return true;
});
