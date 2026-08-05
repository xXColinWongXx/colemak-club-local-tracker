# Colemak Club Local Tracker

A private, offline-first modification of [Colemak Club](https://github.com/gnusenpai/colemakclub) for learning Colemak-DH and retaining a complete local history of typing attempts.

## What was added

- Colemak-DH selected by default on ANSI keyboards.
- Every completed test is saved locally.
- Partial tests are saved as **Abandoned** when you reset or change settings after typing.
- WPM, net WPM, accuracy, duration, level, layout, mode, correct keystrokes, errors, backspaces, and per-key mistakes are retained.
- Progress dashboard with filters, WPM and accuracy charts, summary statistics, missed-key analysis, and attempt history.
- JSON backup/import and CSV export.
- IndexedDB storage with a localStorage fallback.
- No cloud database, account, subscription, analytics service, or internet connection is required.

## Start it on macOS

1. Double-click `start.command`.
2. macOS may ask whether you want to open it. Choose **Open**.
3. The script opens `http://127.0.0.1:8765` in your default browser.
4. Keep using that exact address so the browser continues to use the same local database.

The terminal window may be closed after the page opens. Use `stop.command` if you want to stop the local server explicitly.

### If macOS blocks the command

Open Terminal in this folder and run:

```bash
chmod +x start.command stop.command
./start.command
```

The launcher requires Python 3. If `python3` is unavailable, install it through Homebrew or use any local static-file server.

## Recommended settings for your AULA F87 + Karabiner

- Layout: **Colemak-DH**
- Keyboard: **ANSI**
- Keyboard Mapping: **off**

Karabiner already converts the AULA's physical keys to Colemak-DH. Turning the website's Keyboard Mapping on as well would remap the input twice.

## Where the data lives

Attempts are stored by the browser under the origin:

```text
http://127.0.0.1:8765
```

They are not written into this Git repository and are not uploaded. Clearing browser site data can delete them, so periodically use **Progress → Export JSON**. The JSON file is a complete restoreable backup; CSV is intended for spreadsheet analysis.

## Put this repository on your GitHub

The downloaded folder is already initialized as a Git repository with the original Colemak Club repository configured as `upstream`.

Create an empty private repository on GitHub, then run:

```bash
git remote add origin https://github.com/YOUR-USERNAME/colemak-club-local-tracker.git
git push -u origin main
```

With the GitHub CLI installed and authenticated, the one-command alternative is:

```bash
gh repo create colemak-club-local-tracker --private --source=. --remote=origin --push
```

Your source code goes to GitHub. Your typing history remains in the browser unless you deliberately commit an exported backup.

## Development

Run a local server manually:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765`.

JavaScript syntax check:

```bash
node --check logic/app.js
node --check logic/tracker.js
```

## Attribution and license

This project is based on Colemak Club, itself a fork of Colemak Academy. The source remains licensed under the GNU Affero General Public License v3 or later. See `LICENSE` and `UPSTREAM.md`.
