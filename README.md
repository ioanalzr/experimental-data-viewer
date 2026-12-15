# Experimental data viewer (session selector)

A small local web app for picking recording sessions. You describe what you want, check the matches, and copy
their names to paste into VS Code. It needs only Node, has no other dependencies and no AI. The data
comes from a Google Sheet link, or from a folder on this computer or on another one.

## Getting started (for a new user)

**You need** Node.js 18 or newer ([nodejs.org](https://nodejs.org), or `brew install node` on a Mac), git, and the
metadata file path (local, remote, or Google Sheet link).

1. **Get the app**
   ```sh
   git clone https://github.com/ioanalzr/experimental-data-viewer.git
   cd experimental-data-viewer
   ```
2. **Start it**
   - **Mac:** double-click **Install login item.command**. The app starts now and whenever you log in. If macOS
     blocks it, right-click it, choose **Open**, and confirm.
   - **Windows:** double-click **start.cmd** and keep that window open while you use the app.
   - **Any system:** `node server.mjs` in this folder.
3. **Open** [http://localhost:4380](http://localhost:4380) in your browser (or mille-X's Browser pane) and bookmark
   it. It shows example data, with a banner, until you connect the real data. `localhost` means your own computer:
   everyone runs their own copy of the app, and each copy reads the data link itself.
4. **Connect the data:** click **Settings** (top right), paste the Sheet link, press **Save**, then go back to
   Sessions and refresh the page.

**Daily use:** type a query such as `muscimol sessions with VAL confirmed and running during perturb`, untick any rows you don't want, and press **Copy names**.
Click a session or animal to see its page. **What can I type?** under the search box lists the words it knows.

**Updates:** run `git pull` in the folder and refresh the page. On a Mac with the login item, the app restarts by
itself. Otherwise stop it (close the window, or Ctrl+C) and start it again.

## Install (full details)

```sh
cd ~/Desktop
git clone https://github.com/ioanalzr/experimental-data-viewer.git
cd experimental-data-viewer
./start.sh            # first run by hand; step 2 makes it start by itself
```

It opens with **example data** (fake sessions in `data/example/`) so you can try it straight away.

1. Open **Settings** (top right) and set the **data path**, the folder that holds `sessions.csv`, `animals.csv` and
   `plots/`:
   - a folder on this computer: `/Users/me/metadata` or `~/metadata`. The app reads it directly; nothing to pull.
   - a folder on another computer: `user@host:/folder`. Double-click **Pull sessions.command** and type your
     password to copy it into `data/`, and again whenever the data changes there.

   - a **Google Sheet** link (see below). The app reads it live; nothing to pull, no password.

   The path is saved in `data.conf` (not in git; `data.conf.example` is the template if you'd rather write it by hand).
2. Double-click **Install login item.command**. The app then runs by itself whenever you log in. If you move the
   folder, run it again.
3. In mille-X, open `http://localhost:4380` in the Browser pane and bookmark it.

First time only, if the data path has no CSVs yet: put the cleaned `sessions.csv` and `animals.csv` in `data/` and
double-click **Upload starting CSVs.command**. It copies them to the data path (over ssh if it is on another
computer) and refuses to overwrite CSVs already there.

If macOS says a `.command` file can't be opened, right-click it, choose Open, and confirm once. If it says that you
don't have permission, run `chmod +x *.command` in this folder.

## Update the app

```sh
cd ~/Desktop/experimental-data-viewer && git pull
```

Then refresh the page. If the update changed `server.mjs`, the login item restarts the app by itself within a few
seconds. If you started it by hand with `./start.sh`, the page asks you to restart it.

```
experimental-data-viewer/
  Install login item.command    run once: the app starts by itself at every login (http://localhost:4380)
  Uninstall login item.command  undo that
  Pull sessions.command         copy the CSVs and plots from another computer into data/ (asks for your password)
  Upload starting CSVs.command  run once: put the CSVs from data/ into the data path as the master copy
  data.conf.example             template for data.conf (not in git): your data path, also set on the Settings page
  start.sh / start.cmd          start the app by hand (Mac, Linux / Windows)
  server.mjs                    the tiny local server (this computer only)
  index.html app.js query.js style.css
  data/example/                 fake example sessions, animals and a plot (in git)
  data/                         everything else in it is not in git: what Pull copies here; previous/ = before the last pull
  tools/read-config.sh          reads data.conf for the .command scripts
  tools/clean_notion.py         how the first CSVs were made from the Notion export (one-off)
  tests/query.test.mjs          checks how sentences are read: node --test tests/query.test.mjs
  PROMPT-for-remote-Claude-Code.md   template of what to tell Claude Code (Settings shows it filled in, with a Copy button)
```

## Update the data

Change the CSVs in the data path, with code or by hand. If the data path is on this computer, refresh the page. If
it is on another computer, double-click **Pull sessions.command** first. The top right of the page shows when the
data was last updated. If a pull fails (wrong password, no network, missing file, or a file without a `name` column)
your current copy is kept.

## Use it

1. Type what you want, for example *Good sessions with ≥50 MOp neurons and pyal ready* or `good MOp>=50 pyal`.
   Each part becomes a chip showing how it was read. Words it doesn't understand turn into an orange chip and are ignored.
2. Click a chip to change it, or **+ Filter** to add one by hand. The text box updates to match.
3. **Light mode / Dark mode** at the top right switches the look (it starts with your system setting).
4. Untick any rows you don't want, choose a format (one per line, Python list, …) and press **Copy names**
   (or Ctrl/Cmd+Shift+C). "Preview what will be copied" shows the exact text.

Click a session name for its page (comment, neurons per area, running per epoch, preprocessing, plots), or an animal
for its page (info, timeline of its sessions coloured by status, Copy all its names).

## Google Sheet as the data path

1. The Sheet needs three tabs named exactly `sessions`, `animals` and `plot_data`, each with its header in row 1
   (the columns below). Format all cells as **plain text** (Format › Number › Plain text), so that a column mixing
   numbers and words (like `cutoff_perc` with `bimodal`) is read correctly.
2. Share it as **Anyone with the link › Viewer**. Anyone who has the link can read it, so keep it to metadata.
3. Paste the Sheet's normal link (`https://docs.google.com/spreadsheets/d/…/edit`) into Settings.

The link is stored only in `data.conf` on each computer, never in the repo. Each person using the app pastes it once.

Code on another computer can write to the Sheet with `gspread` and a Google service account (share the Sheet with
the service account's e-mail as Editor). Write values as text: `ws.update(rows, value_input_option='RAW')` with
every value a string.

## Editing from the app

A session page has an **Edit** button (running per epoch, status, tags, neuron counts, checks, comment, and any
added columns) when the data can be written from this computer:

- **a folder on this computer**: it writes `sessions.csv` there directly;
- **a Google Sheet**: after a one-time setup in **Settings › Editing**. The app gives you a small Apps Script with a
  private key in it. You paste it into the Sheet (Extensions › Apps Script) and deploy it as a web app, then paste
  its link back into Settings. The key and link are stored only in your `data.conf`, so people who only have the
  Sheet link stay read-only.
- data pulled from another computer can't be edited here: change it there, then pull.

Google can take a few seconds to show an edit in the link the app reads; the page shows your change straight away.

## Charts from plot_data

`plot_data` (a Sheet tab, or `plot_data.csv` next to the other CSVs) holds the numbers for small charts that the app
draws itself on the session or animal page, one row per point:

| session | plot | series | x | y | type |
| --- | --- | --- | --- | --- | --- |
| a session name (or an animal) | chart title | line/colour within the chart (optional) | number, or a category for bars | number | `line` (default for numeric x), `bar` (default for words), or `scatter` |

Hover a point or bar to see its value. Keep it to summary numbers (per trial, per epoch, per area): thousands of
points per session belong in image plots (`plots/` folder, not available for a Sheet).

## CSV format (for the code that writes them)

`data/example/` shows the format with fake data.

Plain comma-separated UTF-8 with a header row; column order doesn't matter, extra columns are ignored, and a missing
column reads as blank. One row per session in `sessions.csv`, one row per animal in `animals.csv`.

- **Blank** means unknown / not recorded, never "no".
- **yes/no** columns are lower-case `yes` or `no` (`MOs_check`, `VAL_check` also allow `tbc`).
- **Numbers** are plain (`5.41`, `172`), no units. Dates are `YYYY-MM-DD`.
- **Lists** (`tags`) are separated by `; `, for example `Naive; new_traj`.
- `status` is one of `Good`, `Okay`, `Not great`, `Bad`, `unrated`.
- `timing` is the three numbers joined by `-`, for example `10-50-10`.

`sessions.csv`: name, animal, date, status, tags, task, timing, probes, run_free0, run_free1, run_perturb, CP_n,
MOp_n, MOs_n, SSp_n, VAL_n, MOs_check, VAL_check, bad_trials, cutoff_perc, histology, pose2d, bhv_uploaded,
ksort_uploaded, pyal_uploaded, comment, comment_same_as, flags

`animals.csv`: name, cbs_id, rivet_date, bl, imaged, tags, created

**Adding columns.** The app picks up new columns by itself, no code change needed:
- a column ending in `_n` (e.g. `GPe_n`) is a new brain area: it gets a table column, a bar on the session page, and
  queries like `GPe>=20`;
- any other column shows under "More" on the session page. If all its values are numbers it can be queried as
  `firing_rate>2`; if its values are `yes`/`no` it can be queried as `has_video` / `no has_video`.

## Plots

Put plot files in the data path, in `plots/<session name>/` (or `plots/<animal>/` for animal-level plots) next to the
CSVs, for example `<remote folder>/plots/M061_2025_03_06_14_00/01_raster_MOp.png`. **Pull sessions.command**
copies the whole `plots/` folder with the CSVs when the data path is on another computer. The session (or animal) page shows them
in file-name order, with the name as caption (`01_raster_MOp.png` → "raster MOp"); click one to enlarge.
PNG, JPG, SVG, GIF and WebP are shown; PDF and HTML open in a new tab. The table marks sessions with plots (▦3),
and `plots` / `no plots` filter them. Keep them small (PNG at ~100 dpi), since every pull copies them all.

From Python, `pandas.read_csv(..., keep_default_na=False)` reads blanks as empty strings, and
`df.to_csv(path, index=False)` writes them back unchanged. A brand new column needs a small change to the app.

## What the columns mean

| Column | From Notion | Notes |
| --- | --- | --- |
| `status` | Status | `?` became `unrated` |
| `task`, `timing` | Task | `task1 (10 - 50 - 10)` → task `task1`, timing `10-50-10` |
| `run_free0`, `run_free1`, `run_perturb` | Running | yes / no per epoch; blank = not recorded |
| `CP_n` … `VAL_n` | CP - Ns … | blank = not counted |
| `MOs_check`, `VAL_check` | MOs?, VAL? | yes / no / tbc (to be confirmed) |
| `bhv_uploaded`, `ksort_uploaded`, `pyal_uploaded` | bhv/ksort/pyal rds? | whether that preprocessed data was uploaded |
| `cutoff_perc` | cutoff perc | a number, or `bimodal` |
| `comment`, `comment_same_as` | Comments | "Same" was replaced by the comment it refers to (the nearest written comment of that animal); `comment_same_as` names that session |
| `flags` | | what the import noticed (shown as a `!` next to the name) |

Import notes: two M096 sessions were entered twice in Notion and were merged; `M086_2025_12_11_15_00` has the date
12 Dec in Notion and "running in free1" ticked both yes and no (left blank); `M133_2026_10_14_` has an incomplete name.
Session dates missing in Notion were taken from the session name.
