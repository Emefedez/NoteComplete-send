import test from 'node:test';
import assert from 'node:assert/strict';
import { base64Of, fileNameFor, markdownFile } from '../extension/shared.js';

test('file names come from the header, then the address, with a fitting extension', () => {
  assert.equal(fileNameFor('https://x.org/a/cat.gif?s=1', 'image/gif'), 'cat.gif');
  assert.equal(fileNameFor('https://x.org/render?id=4', 'image/gif'), 'render.gif');
  assert.equal(fileNameFor('https://x.org/', 'application/pdf'), 'download.pdf');
  assert.equal(fileNameFor('https://x.org/f', 'application/pdf', 'attachment; filename="Tema 3.pdf"'), 'Tema 3.pdf');
  assert.equal(fileNameFor('https://x.org/f', '', "attachment; filename*=UTF-8''Apuntes%20%C3%B1.pdf"), 'Apuntes ñ.pdf');
  assert.equal(fileNameFor('data:image/png;base64,AAAA', 'image/png'), 'picture.png');
  assert.equal(fileNameFor('https://x.org/a:b|c.png', 'image/png'), 'a_b_c.png');
  assert.equal(fileNameFor('https://x.org/photo.jpeg', 'image/jpeg'), 'photo.jpeg');
});

test('text becomes a Markdown file', () => {
  const f = markdownFile('Selection from A/B', 'hola ñ');
  assert.equal(f.name, 'Selection from A_B.md');
  assert.equal(f.type, 'text/markdown');
  assert.equal(Buffer.from(f.base64, 'base64').toString(), 'hola ñ');
  assert.equal(base64Of(new Uint8Array([1, 2, 3]).buffer), 'AQID');
});

test('the manifest keeps the id NoteComplete allows', async () => {
  const { readFile } = await import('node:fs/promises');
  const { createHash } = await import('node:crypto');
  const m = JSON.parse(await readFile(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  const id = [...createHash('sha256').update(Buffer.from(m.key, 'base64')).digest('hex').slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join('');
  assert.equal(id, 'pigfplmpjmlimhhljlkjaoceecfpddei');
  for (const p of ['contextMenus', 'nativeMessaging']) assert.ok(m.permissions.includes(p));
});
