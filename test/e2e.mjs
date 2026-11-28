// The extension in Chromium against a stand-in for NoteComplete: NoteComplete's own hub
// (send-hub.js) and native messaging host (send-host.cjs) from a NoteComplete checkout, a host
// manifest in the test profile, and the send window driving a send of a GIF page and of a file.
//   NOTECOMPLETE=~/Documents/noteful-re CHROMIUM=$(which chromium) node test/e2e.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, chmod, rm } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const nc = process.env.NOTECOMPLETE || path.join(os.homedir(), 'Documents/noteful-re');
const { sendHub } = await import(path.join(nc, 'apps/desktop/send-hub.js'));
const ID = 'pigfplmpjmlimhhljlkjaoceecfpddei';
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

const dir = await mkdtemp(path.join(os.tmpdir(), 'nc-ext-'));
const profile = path.join(dir, 'profile'), socketPath = path.join(dir, 's.sock');
await mkdir(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
await writeFile(path.join(dir, 'host-config.json'), JSON.stringify({ socketPath, targetsFile: path.join(dir, 't.json'), launch: [] }));
const wrapper = path.join(dir, 'host.sh');
await writeFile(wrapper, `#!/bin/sh\nNOTECOMPLETE_SEND_CONFIG='${dir}/host-config.json' exec '${process.execPath}' '${path.join(nc, 'apps/desktop/send-host.cjs')}' "$@"\n`);
await chmod(wrapper, 0o755);
await writeFile(path.join(profile, 'NativeMessagingHosts', 'com.notecomplete.send.json'), JSON.stringify({ name: 'com.notecomplete.send', description: 'test', path: wrapper, type: 'stdio', allowed_origins: [`chrome-extension://${ID}/`] }));

const delivered = [];
const hub = sendHub({
  socketPath,
  targets: () => ({ open: [{ id: 'tab:7', title: 'Memoria 1', path: '/n/Memoria 1.noteful' }, { id: 'tab:8', title: 'Tema 2', path: '/n/Tema 2.noteful' }], recent: [{ id: 'path:/n/Old.noteful', title: 'Old', path: '/n/Old.noteful' }], default: 'tab:7', running: true }),
  deliver: async ({ target, files }) => { delivered.push({ target, files: files.map((f) => [f.name, f.type, f.bytes.toString('base64')]) }); return { ok: true, text: `Added ${files.length} file(s)` }; },
});
await hub.start();
const server = http.createServer((req, res) => {
  if (req.url === '/cat.gif') { res.writeHead(200, { 'content-type': 'image/gif' }); return res.end(req.method === 'HEAD' ? undefined : GIF); }
  res.writeHead(404).end();
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const ext = path.resolve('.');
const context = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROMIUM || undefined,
  headless: true,
  args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
try {
  let [worker] = context.serviceWorkers();
  worker ||= await context.waitForEvent('serviceworker');
  assert.ok(worker.url().startsWith(`chrome-extension://${ID}/`), worker.url());
  console.log('· the extension loads with its fixed id');
  const page = await context.newPage();
  await page.goto(`${origin}/cat.gif`);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${ID}/send.html`);
  await popup.waitForSelector('#targets:not([hidden]) .target');
  const rows = await popup.$$eval('.target', (els) => els.map((e) => [e.querySelector('.name').textContent, e.querySelector('input').checked]));
  assert.deepEqual(rows, [['Memoria 1', true], ['Tema 2', false], ['Old', false], ['Choose in NoteComplete…', false]]);
  console.log('· the send window lists open notebooks (front one chosen), Recent and Choose…');
  if (process.env.SHOT) { await popup.setViewportSize({ width: 400, height: 560 }); await popup.emulateMedia({ colorScheme: 'dark' }); await popup.screenshot({ path: process.env.SHOT }); }
  // "Send this page" with the GIF tab in front, to the second notebook.
  await page.bringToFront();
  const viaPage = await popup.evaluate(() => chrome.runtime.sendMessage({ op: 'sendPage', target: 'tab:8' }));
  assert.deepEqual(viaPage, { ok: true, text: 'Added 1 file(s)' });
  assert.deepEqual(delivered.at(-1), { target: 'tab:8', files: [['cat.gif', 'image/gif', GIF.toString('base64')]] });
  console.log('· a page that is a GIF is sent as that GIF, to the chosen notebook');
  await popup.setInputFiles('#files', { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Hola') });
  await popup.click('#send');
  await popup.waitForFunction(() => document.getElementById('result').textContent.startsWith('Added'));
  assert.deepEqual(delivered.at(-1), { target: 'tab:7', files: [['notes.md', 'text/markdown', Buffer.from('# Hola').toString('base64')]] });
  console.log('· a chosen file goes to the default notebook');
} finally {
  await context.close();
  await hub.stop();
  server.close();
  await rm(dir, { recursive: true, force: true });
}
console.log('NoteComplete Send end to end: passed.');
