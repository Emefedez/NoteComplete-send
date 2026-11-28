// NoteComplete Send's service worker: one connection to NoteComplete's native messaging host
// (installed by NoteComplete's setup wizard → Browser extension), the right-click menu built
// from the notebooks NoteComplete reports (the one open in its front window first, then the
// other open ones, then Recent, then "Choose in NoteComplete…"), and the sends themselves.
import { HOST, MAX_BYTES, base64Of, fileNameFor, markdownFile } from './shared.js';

let port = null, nextId = 1;
const waiting = new Map();
let targets = { open: [], recent: [], default: null, running: false, connected: false };

function connect() {
  if (port) return port;
  try {
    port = chrome.runtime.connectNative(HOST);
  } catch (e) {
    port = null;
    setTargets({ open: [], recent: [], default: null, connected: false, error: e.message });
    return null;
  }
  port.onMessage.addListener((m) => {
    if (m?.event === 'targets') return setTargets({ ...m, connected: true });
    const w = waiting.get(m?.id);
    if (!w) return;
    waiting.delete(m.id);
    w(m);
  });
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message || 'The NoteComplete helper stopped.';
    port = null;
    for (const w of waiting.values()) w({ ok: false, error });
    waiting.clear();
    setTargets({ open: [], recent: [], default: null, connected: false, error });
  });
  port.postMessage({ id: nextId++, op: 'subscribe' });
  return port;
}
function request(message) {
  const p = connect();
  if (!p) return Promise.resolve({ ok: false, error: helperMissing() });
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    p.postMessage({ ...message, id });
  });
}
const helperMissing = () => 'NoteComplete’s helper is not set up: in NoteComplete open Help → Setup wizard → Browser extension and press Install.';

function setTargets(next) {
  targets = { open: [], recent: [], default: null, ...next };
  chrome.storage.session.set({ targets }).catch(() => {});
  buildMenu();
}

// ---- the right-click menu ----
const CONTEXTS = ['image', 'link', 'video', 'audio', 'page', 'selection', 'frame'];
let building = Promise.resolve();
function buildMenu() {
  building = building.then(() => new Promise((resolve) => chrome.contextMenus.removeAll(resolve))).then(() => {
    const add = (props) => chrome.contextMenus.create({ contexts: CONTEXTS, ...props }, () => void chrome.runtime.lastError);
    add({ id: 'root', title: 'Send to NoteComplete' });
    const first = targets.open.find((t) => t.id === targets.default);
    if (first) add({ id: `to:${first.id}`, parentId: 'root', title: `To “${short(first.title)}”` });
    const others = targets.open.filter((t) => t !== first);
    if (others.length) {
      add({ id: 'sep-open', parentId: 'root', type: 'separator' });
      for (const t of others) add({ id: `to:${t.id}`, parentId: 'root', title: short(t.title) });
    }
    if (targets.recent.length) {
      add({ id: 'recent', parentId: 'root', title: 'Recent' });
      for (const t of targets.recent) add({ id: `to:${t.id}`, parentId: 'recent', title: short(t.title) });
    }
    add({ id: 'sep-pick', parentId: 'root', type: 'separator' });
    add({ id: 'to:pick', parentId: 'root', title: first || others.length ? 'Choose in NoteComplete…' : 'Open NoteComplete and choose…' });
  }).catch(() => {});
  return building;
}
const short = (s) => (s.length > 60 ? s.slice(0, 57) + '…' : s).replace(/&/g, '&&');

// What a click on the menu sends: the picture, video or audio; the linked file; a selection as
// Markdown; a page that is a file (a PDF or picture open in the tab) as that file, any other page
// as a Markdown link.
async function filesFor(info, tab) {
  if (info.mediaType && info.srcUrl) return [await download(info.srcUrl, tab)];
  if (info.linkUrl) return [await download(info.linkUrl, tab)];
  if (info.selectionText) {
    const source = info.pageUrl ? `\n\n— [${tab?.title || info.pageUrl}](${info.pageUrl})` : '';
    return [markdownFile(`Selection from ${tab?.title || 'the browser'}`, `${info.selectionText}${source}\n`)];
  }
  const url = info.frameUrl || info.pageUrl || tab?.url;
  if (url && /^https?:|^file:/.test(url)) {
    const probe = await fetch(url, { method: 'HEAD', credentials: 'include' }).catch(() => null);
    const type = probe?.headers.get('content-type') || '';
    if (/^(application\/pdf|image\/)/i.test(type) || /\.(pdf|gif|png|jpe?g|webp|avif|heic)$/i.test(new URL(url).pathname)) return [await download(url, tab)];
  }
  return [markdownFile(tab?.title || 'Page', `[${tab?.title || url}](${url})\n`)];
}
async function download(url, tab) {
  if (url.startsWith('blob:')) throw Error('This item exists only inside the page; download it first, then send the file from the extension button.');
  const res = await fetch(url, { credentials: 'include', referrer: tab?.url || undefined });
  if (!res.ok) throw Error(`Could not download it (HTTP ${res.status}).`);
  const size = Number(res.headers.get('content-length') || 0);
  if (size > MAX_BYTES) throw Error('This file is larger than 200 MB.');
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_BYTES) throw Error('This file is larger than 200 MB.');
  const type = res.headers.get('content-type') || '';
  return { name: fileNameFor(res.url || url, type, res.headers.get('content-disposition') || ''), type: type.split(';')[0], base64: base64Of(buffer) };
}

async function send(target, files) {
  const reply = await request({ op: 'send', target: target === 'default' ? null : target, files });
  return reply?.ok ? { ok: true, text: reply.text || 'Sent.' } : { ok: false, error: reply?.error || 'Not sent.' };
}
function notify(title, message) {
  chrome.notifications.create({ type: 'basic', iconUrl: 'icons/icon-128.png', title, message: String(message).slice(0, 300) }, () => void chrome.runtime.lastError);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!String(info.menuItemId).startsWith('to:')) return;
  const target = String(info.menuItemId).slice(3);
  try {
    const files = await filesFor(info, tab);
    const result = await send(target, files);
    notify(result.ok ? 'Sent to NoteComplete' : 'Not sent', result.ok ? result.text : result.error);
  } catch (e) {
    notify('Not sent', e.message);
  }
});

// The send window asks through messages (one connection to the helper, here).
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  (async () => {
    if (message?.op === 'targets') {
      connect();
      const fresh = await request({ op: 'targets' });
      if (fresh?.ok) setTargets({ ...fresh, connected: true });
      return { ...targets, error: fresh?.ok ? null : fresh?.error || targets.error };
    }
    if (message?.op === 'send') return send(message.target, message.files);
    if (message?.op === 'sendPage') {
      const tab = message.tab != null ? await chrome.tabs.get(message.tab).catch(() => null) : (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      if (!tab?.url) return { ok: false, error: 'That tab is closed.' };
      return send(message.target, await filesFor({ pageUrl: tab?.url }, tab));
    }
    return { ok: false, error: 'Unknown request' };
  })().then(reply, (e) => reply({ ok: false, error: e.message }));
  return true;
});

// The extension button opens the send window (send.html): a small window, not a popup, so it
// stays open while files are dragged in from the file manager. One at a time: a second click
// brings it back, now about the tab in front.
let sendWindow = null;
chrome.action.onClicked.addListener(async (tab) => {
  const url = chrome.runtime.getURL(`send.html?tab=${tab?.id ?? ''}`);
  if (sendWindow != null) {
    try {
      const [view] = await chrome.tabs.query({ windowId: sendWindow });
      if (view) { await chrome.tabs.update(view.id, { url }); await chrome.windows.update(sendWindow, { focused: true }); return; }
    } catch { /* closed */ }
  }
  const win = await chrome.windows.create({ url, type: 'popup', width: 400, height: 600, focused: true });
  sendWindow = win.id;
});
chrome.windows.onRemoved.addListener((id) => { if (id === sendWindow) sendWindow = null; });

chrome.runtime.onInstalled.addListener(() => { buildMenu(); connect(); });
chrome.runtime.onStartup.addListener(() => { buildMenu(); connect(); });
// The worker may have been stopped: the menu stays, the connection comes back on first use.
chrome.storage.session.get('targets').then(({ targets: kept }) => { if (kept) targets = kept; connect(); }).catch(() => connect());
