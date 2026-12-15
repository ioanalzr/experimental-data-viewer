#!/bin/sh
# Run once: puts the cleaned CSVs from data/ into your data path (Settings) as the master copy.
# Refuses if the data path already has them, so it can never overwrite your master copy.
cd "$(dirname "$0")" || exit 1
. tools/read-config.sh
[ -f data/sessions.csv ] && [ -f data/animals.csv ] || { echo "Put sessions.csv and animals.csv in data/ first."; pause; exit 1; }
if [ -n "$DATA_LINK" ]; then
  echo "Your data path is a link: put the CSVs in the Google Sheet instead (one tab each: sessions, animals, plot_data)."
  pause; exit 0
fi
if [ -n "$LOCAL_DIR" ]; then
  echo "Copying data/sessions.csv and data/animals.csv to $LOCAL_DIR"
  mkdir -p "$LOCAL_DIR"
  if [ -e "$LOCAL_DIR/sessions.csv" ] || [ -e "$LOCAL_DIR/animals.csv" ]; then
    echo "That folder already has sessions.csv or animals.csv: nothing was copied."
  else
    cp data/sessions.csv data/animals.csv "$LOCAL_DIR/" && echo "Copied."
  fi
  pause; exit 0
fi
echo "Uploading data/sessions.csv and data/animals.csv to $REMOTE_HOST:$REMOTE_DIR"
tar cf - -C data sessions.csv animals.csv | ssh "$REMOTE_HOST" "mkdir -p '$REMOTE_DIR' && cd '$REMOTE_DIR' && if [ -e sessions.csv ] || [ -e animals.csv ]; then echo 'The remote folder already has sessions.csv or animals.csv: nothing was uploaded.'; cat >/dev/null; exit 1; fi; tar xf - && echo 'Uploaded.'"
pause
