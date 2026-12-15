#!/bin/sh
# Run once: puts the cleaned CSVs from data/ on the remote computer as the master copy.
# Refuses if the remote folder already has them, so it can never overwrite your master copy.
cd "$(dirname "$0")" || exit 1
[ -f remote.conf ] || { echo "No remote.conf yet: copy remote.conf.example to remote.conf and fill it in."; printf "Press Enter to close. "; read _; exit 1; }
. ./remote.conf
echo "Uploading data/sessions.csv and data/animals.csv to $REMOTE_HOST:$REMOTE_DIR"
tar cf - -C data sessions.csv animals.csv | ssh "$REMOTE_HOST" "mkdir -p '$REMOTE_DIR' && cd '$REMOTE_DIR' && if [ -e sessions.csv ] || [ -e animals.csv ]; then echo 'The remote folder already has sessions.csv or animals.csv: nothing was uploaded.'; cat >/dev/null; exit 1; fi; tar xf - && echo 'Uploaded.'"
printf "Press Enter to close. "; read _
