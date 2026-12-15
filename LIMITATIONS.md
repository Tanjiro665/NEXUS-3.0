# NEXUS OS — Known Limitations

1. **Browser Sandbox Boundaries:** As a client-side Progressive Web App, NEXUS OS cannot access native host OS processes, hardware drivers, or local disk directories outside user-initiated file pickers (`<input type="file">`) and browser storage (`localStorage`).
2. **Online Music Search & Streaming URLs:**
   - Online search uses the public iTunes Search API, which provides 30-second audio previews and requires an active internet connection.
   - Webpage links from third-party streaming services (e.g., Spotify, YouTube, Apple Music) cannot be played directly in an HTML5 `<audio>` element; only direct audio files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.aac`), local audio uploads, and built-in offline Synth tracks are playable.
3. **PPTX Export Scope:** `js/pptx-export.js` generates genuine, editable OpenXML `.pptx` elements (text boxes, geometric shapes, vector bar charts, embedded base64 images, slide transitions, and speaker notes) using uncompressed ZIP storage (Store method 0). Very large decks with dozens of high-resolution images may produce larger `.pptx` files than deflate-compressed archives.
4. **PDF Export:** PDF export uses the browser's native print-to-PDF pipeline (`window.print()`), which requires popups to be allowed.
5. **Local `file://` Protocol:** Opening `index.html` directly via `file://` disables Service Worker registration and PWA installation (`manifest.webmanifest` requires HTTP/HTTPS). Serve over `http://localhost` or HTTPS (such as GitHub Pages) for full PWA functionality.
6. **Storage Quota:** Notes, tasks, projects, and uploaded gallery/file-manager items are persisted in `localStorage` (~5–10 MB browser quota). Large media files should be loaded on demand rather than stored long-term in `localStorage`.
