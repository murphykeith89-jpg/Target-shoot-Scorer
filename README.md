# Target league
Photograph shooting targets, confirm the shots, and keep shooter and team league tables ranked on total score. Works offline once installed on a phone. Scores, names and photos stay on that phone.

## Put it online
In this repository on GitHub: **Settings > Pages > Deploy from a branch**, choose `main` and `/docs`, then **Save**. The address appears there after a minute or two.

## Install it
- iPhone: open the address in Safari, then **Share > Add to Home Screen**.
- Android: open it in Chrome, then **Install app** or **Add to Home screen** in the menu.

Open it once from the home screen while online. **Setup** says when it is ready to use without a connection. Make backups from **Setup** too.

## Change it
- `detect.js` finds the bulls and holes and does the scoring; `app.html` is the page and its code
- `offline/` holds the parts only the installed app needs: saving on the phone, backup, and opening offline
- `python3 build.py` rebuilds `docs/`, which is what the phone gets (and `index.html`, the version that runs inside Claude)
- Tests need Playwright: `node test.js` (reading accuracy), `node ui.js <folder>` (the app), `node offline-test.js <folder>` (offline, backup, restore)

Check ring sizes in **Setup** against your own cards before using them for league scores. The 25 yd prone sizes are unconfirmed.

The Barlow fonts are under the SIL Open Font License (`offline/fonts/LICENSE.txt`).
