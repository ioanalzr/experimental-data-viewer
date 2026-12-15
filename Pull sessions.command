#!/bin/sh
# Double-click: copy sessions.csv, animals.csv, plot_data.csv and the plots/ folder from the other computer into data/.
# Asks for your password once. If anything goes wrong, the copy you already have is kept.
# Not needed when the data path (Settings) is a folder on this computer: the app reads that directly.
cd "$(dirname "$0")" || exit 1
. tools/read-config.sh
if [ -n "$DATA_LINK" ]; then
  echo "Your data path is a link ($DATA_LINK)."
  echo "The app reads it live, so there is nothing to pull: just refresh the page."
  pause; exit 0
fi
if [ -n "$LOCAL_DIR" ]; then
  echo "Your data path is a folder on this computer ($LOCAL_DIR)."
  echo "The app reads it directly, so there is nothing to pull: just refresh the page."
  pause; exit 0
fi
tmp=$(mktemp -d)
echo "Pulling sessions.csv, animals.csv and plots/ from $REMOTE_HOST:$REMOTE_DIR"
if ssh "$REMOTE_HOST" "cd '$REMOTE_DIR' && tar cf - sessions.csv animals.csv \$([ -f plot_data.csv ] && echo plot_data.csv) \$([ -d plots ] && echo plots)" | tar xf - -C "$tmp" 2>/dev/null \
   && head -1 "$tmp/sessions.csv" | grep -q '^name,' && head -1 "$tmp/animals.csv" | grep -q '^name,'; then
  mkdir -p data/previous
  cp data/sessions.csv data/animals.csv data/previous/ 2>/dev/null
  mv "$tmp/sessions.csv" "$tmp/animals.csv" data/
  rm -f data/plot_data.csv; [ -f "$tmp/plot_data.csv" ] && mv "$tmp/plot_data.csv" data/
  rm -rf data/plots
  [ -d "$tmp/plots" ] && mv "$tmp/plots" data/plots
  echo "Done: $(($(wc -l < data/sessions.csv) - 1)) sessions, $(($(wc -l < data/animals.csv) - 1)) animals, $(find data/plots -type f 2>/dev/null | wc -l | tr -d ' ') plot files. Refresh the page."
else
  echo "The pull failed (wrong password, no connection, or the files are missing or not in the expected format)."
  echo "Kept the copy you already had."
fi
rm -rf "$tmp"
pause
