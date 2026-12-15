# Sourced by the .command scripts. Reads data.conf (or an older remote.conf) and sets:
#   REMOTE_HOST + REMOTE_DIR  when the data path is user@host:/folder (another computer)
#   LOCAL_DIR                 when it is a folder on this computer
#   DATA_LINK                 when it is a link (Google Sheet): nothing to pull
pause() { printf "Press Enter to close. "; read _; }
if [ -f data.conf ]; then
  . ./data.conf
elif [ -f remote.conf ]; then
  . ./remote.conf; DATA_PATH="$REMOTE_HOST:$REMOTE_DIR"
else
  echo "No data path set yet: open the app's Settings page (or copy data.conf.example to data.conf and fill it in)."
  pause; exit 1
fi
REMOTE_HOST=""; REMOTE_DIR=""; LOCAL_DIR=""; DATA_LINK=""
case "$DATA_PATH" in
  http://*|https://*) DATA_LINK="$DATA_PATH" ;;
  *:/*)
    REMOTE_HOST=${DATA_PATH%%:*}; REMOTE_DIR=${DATA_PATH#*:}
    case "$REMOTE_HOST" in *@*) case "$REMOTE_HOST" in */*|*" "*) REMOTE_HOST="";; esac;; *) REMOTE_HOST="";; esac ;;
esac
if [ -z "$REMOTE_HOST" ] && [ -z "$DATA_LINK" ]; then
  REMOTE_DIR=""
  case "$DATA_PATH" in "~"*) LOCAL_DIR="$HOME${DATA_PATH#\~}";; *) LOCAL_DIR="$DATA_PATH";; esac
fi
