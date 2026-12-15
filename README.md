# NEXUS OS — Atelier Operating Environment (PWA)

NEXUS OS is an installable, offline-capable Progressive Web App (PWA) designed as a desktop-class creative and productivity operating environment.

## Included Files

- `index.html` — Main PWA shell and semantic desktop layout
- `styles.css` — Atelier typography, themes, wallpapers, animations, and responsive layout
- `app.js` — OS kernel (Window Manager, snapping, virtual desktops, dock, Start Menu, Spotlight search, widgets, notifications, persistence)
- `manifest.webmanifest` — PWA installation manifest (relative paths)
- `sw.js` — Offline-first Service Worker
- `icons/` — `icon.svg`, `icon-192.png`, `icon-512.png`
- `js/` — Modular application suites (`apps-registry.js`, `apps-productivity.js`, `apps-creative.js`, `apps-utilities.js`, `apps-media.js`, `apps-system.js`, `pptx-export.js`, `qr-gen.js`)

## Local Installation & Running

Because Service Workers and PWA installation require HTTP/HTTPS (not `file://`), serve the folder with any static web server:

```bash
# Python 3
python3 -m http.server 8080

# Or Node.js
npx serve .
```

Then open `http://localhost:8080` in Chrome, Edge, or Safari:
- **Desktop (Chrome/Edge):** Click the Install icon in the address bar or open **Start Menu → Install PWA**.
- **Android (Chrome):** Tap the browser menu (`⋮`) → **Install app** / **Add to Home screen**.

## GitHub Pages Deployment

All asset paths in `index.html`, `manifest.webmanifest`, and `sw.js` are relative (`./`), so NEXUS works out-of-the-box on GitHub Pages (including `https://<username>.github.io/<repo>/` subpaths):

1. Create a new GitHub repository and push the contents of `nexus-os/` to the `main` branch.
2. In your repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Wait ~1 minute and visit `https://<your-username>.github.io/<your-repo>/`.
