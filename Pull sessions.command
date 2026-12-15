#!/bin/sh
# Double-click: copy sessions.csv, animals.csv and the plots/ folder from the remote computer into data/.
# Asks for your password once. If anything goes wrong, the copy you already have is kept.
cd "$(dirname "$0")" || exit 1
[ -f remote.conf ] || { echo "No remote.conf yet: copy remote.conf.example to remote.conf and fill it in."; printf "Press Enter to close. "; read _; exit 1; }
. ./remote.conf
tmp=$(mktemp -d)
echo "Pulling sessions.csv, animals.csv and plots/ from $REMOTE_HOST:$REMOTE_DIR"
if ssh "$REMOTE_HOST" "cd '$REMOTE_DIR' && tar cf - sessions.csv animals.csv \$([ -d plots ] && echo plots)" | tar xf - -C "$tmp" 2>/dev/null \
   && head -1 "$tmp/sessions.csv" | grep -q '^name,' && head -1 "$tmp/animals.csv" | grep -q '^name,'; then
  mkdir -p data/previous
  cp data/sessions.csv data/animals.csv data/previous/ 2>/dev/null
  mv "$tmp/sessions.csv" "$tmp/animals.csv" data/
  rm -rf data/plots
  [ -d "$tmp/plots" ] && mv "$tmp/plots" data/plots
  echo "Done: $(($(wc -l < data/sessions.csv) - 1)) sessions, $(($(wc -l < data/animals.csv) - 1)) animals, $(find data/plots -type f 2>/dev/null | wc -l | tr -d ' ') plot files. Refresh the page."
else
  echo "The pull failed (wrong password, no connection, or the files are missing or not in the expected format)."
  echo "Kept the copy you already had."
fi
rm -rf "$tmp"
printf "Press Enter to close. "; read _
