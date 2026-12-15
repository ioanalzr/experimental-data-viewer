<!-- Template: the app's Settings page shows this with your folder filled in (from data.conf), ready to copy. -->

I keep metadata about my recording sessions in `{{DATA_DIR}}` on this machine. A small app on my Mac
(the "session selector") reads it: I type something like "good sessions with ≥50 MOp neurons and pyal ready", check
the matches and copy their names. The app only reads the folder (directly, or by copying it over ssh); it never writes to
it. The files here are the master copy, so the code we write here is what keeps them up to date.

## What is in the folder

- `sessions.csv`: one row per recording session, keyed by `name` (e.g. `M061_2025_03_06_14_00` = animal_YYYY_MM_DD_HH_MM).
- `animals.csv`: one row per animal, keyed by `name` (e.g. `M061`).
- `plots/<session name>/` and `plots/<animal>/`: figures the app shows on that session's or animal's page.

## Format rules (the app depends on these)

- UTF-8, comma-separated, one header row. Column order doesn't matter. Never rename or drop existing columns.
- Blank = unknown / not recorded, never "no". `yes`/`no` are lower-case (`MOs_check`/`VAL_check` also allow `tbc`).
- Numbers are plain (`5.41`, `172`), no units. Dates are `YYYY-MM-DD`. Lists (`tags`) are separated by `; `.
- `status` is one of `Good`, `Okay`, `Not great`, `Bad`, `unrated`. `timing` is like `10-50-10`.
- Read with `pandas.read_csv(path, dtype=str, keep_default_na=False)` so blanks stay blank, and write with
  `to_csv(path, index=False)`. Write to a temporary file in the same folder, then rename it over the real one, so the
  Mac never pulls a half-written file. Before each write, keep a copy in `backups/sessions-YYYYMMDD-HHMM.csv`.
- Only change the columns a script is responsible for. Leave every other column and every other row as they are
  (several columns, like `status` and `comment`, are filled in by me by hand).

`sessions.csv` columns: `name, animal, date, status, tags, task, timing, probes, run_free0, run_free1, run_perturb,
CP_n, MOp_n, MOs_n, SSp_n, VAL_n, MOs_check, VAL_check, bad_trials, cutoff_perc, histology, pose2d, bhv_uploaded,
ksort_uploaded, pyal_uploaded, comment, comment_same_as, flags`.
`run_*` = whether the mouse ran in that epoch (free0, free1, perturb). `<area>_n` = number of neurons in that area.
`bhv_/ksort_/pyal_uploaded` = whether that preprocessed data has been uploaded to remote storage. `flags` = notes from
the original Notion import.

`animals.csv` columns: `name, cbs_id, rivet_date, bl, imaged, tags, created`.

If the data lives in a Google Sheet instead of a folder: it has tabs `sessions`, `animals` and `plot_data`, all
cells plain text. Write to it with `gspread` and a service account I'll set up, using
`value_input_option='RAW'` and string values, and change only the cells a script owns.

## Adding things

- **Neuron counts**: fill `<area>_n` (Allen acronyms: CP, MOp, MOs, SSp, VAL). A new area is just a new column
  ending in `_n` (e.g. `GPe_n`); the app shows and filters it automatically.
- **Other per-session values**: add a new column. If all its values are numbers I can filter it as `col>2`; if they
  are `yes`/`no` I can filter it as `col` / `no col`. Use short snake_case names.
- **Small charts** (drawn by the app): add rows to `plot_data` (`plot_data.csv` in a folder, or the `plot_data`
  tab): `session, plot, series, x, y, type` with one row per point; `plot` is the chart title, `series` a line or
  colour, `type` is `line`, `bar` or `scatter`. Replace a chart by deleting its old rows first. Only summary numbers
  (per trial, per epoch, per area), not thousands of points.
- **Image plots**: save to `plots/<session name>/NN_short_title.png` (the `NN_` prefix sets the order, the rest becomes the
  caption, underscores shown as spaces). PNG at about 100 dpi; SVG, PDF and HTML also work. Regenerating a plot
  overwrites the same file name; delete plots that are no longer wanted. Every pull copies all of `plots/`, so keep
  the files small.

## What I'd like from you

1. Read the two CSVs and the folder, and tell me briefly what's there (how many sessions, which columns are mostly
   empty, e.g. neuron counts exist for only a few sessions).
2. Find where my processed data lives on this machine (kilosort output, pyal files) and propose a small Python module
   (e.g. `metadata.py`) with helpers: load the sessions table, update chosen columns for chosen sessions (merging on
   `name`, with the backup and atomic write above), and save a matplotlib figure into a session's plots folder.
3. Propose a script that fills the neuron counts per area for every session that has the data. Ask me how a neuron
   should be counted (e.g. which kilosort/quality labels count) before you write it.

Don't write to `{{DATA_DIR}}` until I've agreed to the plan.
