// The extension button: choose the notebook (the one open in NoteComplete's front window is
// chosen first), then files from the computer or the current page. Opening the system file
// dialog closes a popup on some systems, so "Choose files" opens this page in a small window.
import { MAX_BYTES, base64Of } from './shared.js';

const $ = (id) => document.getElementById(id);
const inWindow = new URLSearchParams(location.search).has('window');
if (inWindow) document.body.classList.add('window');
let chosen = [];

function row(target, tag, checked) {
  const label = document.createElement('label');
  label.className = 'target';
  const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'target', value: target.id, checked });
  label.append(radio, Object.assign(document.createElement('span'), { className: 'name', textContent: target.title, title: target.path || target.title }),
    Object.assign(document.createElement('span'), { className: 'tag', textContent: tag }));
  return label;
}
async function loadTargets() {
  const t = await chrome.runtime.sendMessage({ op: 'targets' });
  const box = $('targets');
  box.replaceChildren();
  const first = t.default || t.open[0]?.id || null;
  if (t.open.length) {
    box.append(Object.assign(document.createElement('div'), { className: 'group', textContent: 'Open in NoteComplete' }));
    for (const o of t.open) box.append(row(o, o.id === t.default ? 'front' : '', o.id === first));
  }
  if (t.recent.length) {
    box.append(Object.assign(document.createElement('div'), { className: 'group', textContent: 'Recent' }));
    for (const r of t.recent) box.append(row(r, '', !first && r === t.recent[0]));
  }
  box.append(row({ id: 'pick', title: t.open.length ? 'Choose in NoteComplete…' : 'Open NoteComplete and choose…' }, '', !first && !t.recent.length));
  box.hidden = false;
  $('state').textContent = t.error && !t.connected ? t.error
    : t.running === false ? 'NoteComplete is closed: it opens when you send.'
    : t.open.length ? '' : 'No notebook is open in NoteComplete.';
  $('state').hidden = !$('state').textContent;
}
const target = () => document.querySelector('input[name="target"]:checked')?.value || 'pick';

function showChosen() {
  const list = $('chosen');
  list.replaceChildren(...chosen.map((f) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('span'), { textContent: f.name }), Object.assign(document.createElement('span'), { className: 'muted', textContent: `${Math.max(1, Math.round(f.size / 1024))} KB` }));
    return li;
  }));
  list.hidden = !chosen.length;
  $('send').disabled = !chosen.length;
}
function take(files) {
  chosen = [...chosen, ...files].slice(0, 20);
  showChosen();
}
function result(text, error = false) {
  $('result').textContent = text;
  $('result').className = error ? 'error' : '';
}

$('drop').addEventListener('click', (e) => {
  if (inWindow) return; // the label opens the file input itself
  e.preventDefault();
  chrome.windows.create({ url: 'popup.html?window=1', type: 'popup', width: 380, height: 560 });
  window.close();
});
$('files').onchange = () => { take([...$('files').files]); $('files').value = ''; };
const drop = $('drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); });
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });

$('send').onclick = async () => {
  const total = chosen.reduce((n, f) => n + f.size, 0);
  if (total > MAX_BYTES) return result('These files are larger than 200 MB in all.', true);
  $('send').disabled = true;
  result('Sending…');
  const files = await Promise.all(chosen.map(async (f) => ({ name: f.name, type: f.type, base64: base64Of(await f.arrayBuffer()) })));
  const r = await chrome.runtime.sendMessage({ op: 'send', target: target(), files });
  if (r.ok) { chosen = []; showChosen(); result(r.text); } else { result(r.error, true); $('send').disabled = false; }
};
$('page').onclick = async () => {
  $('page').disabled = true;
  result('Sending the page…');
  const r = await chrome.runtime.sendMessage({ op: 'sendPage', target: target() });
  result(r.ok ? r.text : r.error, !r.ok);
  $('page').disabled = false;
};
if (inWindow) $('page').hidden = true; // the window has no page of its own
loadTargets().catch((e) => { $('state').textContent = e.message; });
