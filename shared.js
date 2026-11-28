// Shared by the service worker and the popup: what a send looks like, and how a fetched or
// chosen file becomes one.
export const HOST = 'com.notecomplete.send';
export const MAX_BYTES = 200 * 1024 * 1024;

const EXT = {
  'image/gif': 'gif', 'image/png': 'png', 'image/apng': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif',
  'image/heic': 'heic', 'image/heif': 'heif', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico',
  'application/pdf': 'pdf', 'text/markdown': 'md', 'text/plain': 'txt', 'text/html': 'html', 'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.text': 'odt', 'application/msword': 'doc', 'application/rtf': 'rtf', 'application/epub+zip': 'epub',
};

export function base64Of(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// A file name for a download: Content-Disposition first, then the address, with an extension
// that matches the content type when the address has none.
export function fileNameFor(url, type = '', disposition = '') {
  const fromHeader = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1] || /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  let name = '';
  if (fromHeader) { try { name = decodeURIComponent(fromHeader); } catch { name = fromHeader; } }
  if (!name) {
    try {
      const u = new URL(url);
      if (u.protocol !== 'data:') name = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    } catch { /* not an address */ }
  }
  name = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 150);
  const mime = type.split(';')[0].trim().toLowerCase();
  const ext = EXT[mime];
  if (!name) name = mime.startsWith('image/') ? 'picture' : 'download';
  if (ext && !new RegExp(`\\.${ext}$|\\.(jpe?g|jfif|htm|markdown)$`, 'i').test(name) && !/\.[a-z0-9]{2,5}$/i.test(name)) name += `.${ext}`;
  return name;
}

// A Markdown file for text: a selection, or a page saved as a link.
export function markdownFile(name, text) {
  const bytes = new TextEncoder().encode(text);
  return { name: `${name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'Clip'}.md`, type: 'text/markdown', base64: base64Of(bytes) };
}
