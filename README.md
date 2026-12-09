# Selah (web app)

Swipe through the CSB one verse at a time. It installs to your iPhone's Home Screen, never expires, and needs no developer account.

## Put it online (GitHub Pages)
1. On github.com, create a new repository named `selah`.
2. Click **uploading an existing file**, then drag in **everything inside this folder** (not the folder itself): `index.html`, `styles.css`, `config.js`, `sw.js`, `manifest.webmanifest`, and the `js`, `data`, and `icons` folders. Commit.
3. Repo **Settings → Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, Save.
4. After a minute or two your site is at `https://<your-username>.github.io/selah/`.

## Install on your iPhone
Open the link in **Safari** → Share button → **Add to Home Screen** → Add. Open it from the new Selah icon.

## Updating later
Upload the files to the repo again (dragging everything in again is fine; it replaces the old copies). The app picks up the new version the next time you open it with a connection (you may need to close and reopen it once).

## Notes
- Your API.Bible key is in `config.js`. Because GitHub Pages sites are public, anyone who finds the link could see it.
- Progress, highlights, and plans are saved on your phone, inside the Home Screen app.
- Credits: CSB © Holman Bible Publishers via API.Bible; Enduring Word commentary by David Guzik (linked); cross-references from OpenBible.info (CC BY); The Bible Recap plan © The Bible Recap; NT260 Foundations plan.
