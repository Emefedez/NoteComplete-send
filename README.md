# NoteComplete Send

A Chromium extension (Chromium, Chrome, Brave, Edge, Vivaldi) that sends files from the browser
to a [NoteComplete](https://github.com/Emefedez/NoteComplete) notebook.

- **Right click** a picture, link, video, audio, selection or page → **Send to NoteComplete**:
  - **To “…”**: the notebook open in NoteComplete's front window (the default);
  - the other open notebooks, and **Recent** notebooks (opened for you);
  - **Choose in NoteComplete…**: NoteComplete comes to the front and asks.
- **Extension button**: opens a small send window (it stays open, so you can drag files into it from
  the file manager): pick the notebook, then choose or drop files, or **Send this page**.

What happens to each file in the notebook:

| File | Goes |
| --- | --- |
| Pictures: GIF (stays animated), PNG, APNG, JPEG, WebP, AVIF, HEIC/HEIF, BMP, ICO | onto the current page |
| PDF | its pages, after the last page |
| Markdown, text, HTML, Word/OpenDocument/Excel/PowerPoint, EPUB | into the notebook's Markdown notes |
| A selection | into the notes, with a link back to the page |
| A web page (not a file) | into the notes as a link |

If NoteComplete is closed, a send starts it.

## Install

NoteComplete sets it up: **Help → Setup wizard → Modules → Browser extension → Install**. That
downloads this repository's latest release and registers NoteComplete's helper (a native
messaging host) with every Chromium-family browser it finds. Then, in the browser:

1. open `chrome://extensions` (`brave://extensions`, `edge://extensions`…) and turn on
   **Developer mode**;
2. **Load unpacked** → the folder the wizard opened (`browser-extension` in NoteComplete's
   settings folder).

A downloaded copy of this repository (Code → Download ZIP, unzipped) loads the same way: its
top folder is the extension. The helper still has to come from NoteComplete's wizard.

After an update (wizard → **Update**), press the reload arrow on the extension's card.

## How it works

The extension talks to `com.notecomplete.send`, a native messaging host that NoteComplete
installs (`apps/desktop/send-host.cjs`, run with NoteComplete's own Electron as Node, so nothing
else needs installing). Only this extension's id (`pigfplmpjmlimhhljlkjaoceecfpddei`, fixed by
the `key` in `manifest.json`) may start it. The host relays to a local socket the running app
serves (`apps/desktop/send-hub.js`): one JSON object per line, `targets`, `subscribe` and
`send`. Nothing listens on the network.

Files are downloaded by the extension with your browser session (so pictures behind a login
work), up to 20 files and 200 MB per send.

## Development

```sh
node --test test/                       # unit tests
NODE_PATH=$(npm root -g) CHROMIUM=$(which chromium) node test/e2e.mjs
```

`test/e2e.mjs` loads the extension in headless Chromium against NoteComplete's real hub and host
(from a checkout at `$NOTECOMPLETE`, default `~/Documents/noteful-re`) and checks the send window's
list and two sends.

## Releases

Tag `vX.Y.Z` with `manifest.json` at that version; the wizard installs the latest release
(everything but `test/`).
