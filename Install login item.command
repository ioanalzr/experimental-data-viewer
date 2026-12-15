#!/bin/sh
# Run once: the app starts by itself whenever you log in, so http://localhost:4380 is always there.
cd "$(dirname "$0")" || exit 1
here=$(pwd)
node=$(command -v node || ls /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | head -1)
[ -z "$node" ] && { echo "Node was not found. Install it (https://nodejs.org) and run this again."; printf "Press Enter to close. "; read _; exit 1; }
label=local.session-selector
plist="$HOME/Library/LaunchAgents/$label.plist"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$node</string><string>$here/server.mjs</string></array>
  <key>WorkingDirectory</key><string>$here</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/session-selector.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/session-selector.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
launchctl bootstrap "gui/$(id -u)" "$plist" && sleep 1
if curl -s -o /dev/null http://localhost:4380/; then
  echo "Installed. The app is running at http://localhost:4380 and will start whenever you log in."
else
  echo "Installed, but the app did not answer yet. See ~/Library/Logs/session-selector.log."
  echo "If it says 'Operation not permitted', macOS is blocking background access to OneDrive:"
  echo "System Settings > Privacy & Security > Full Disk Access > add $node, then run this again."
fi
echo "If you move this folder, run this again."
printf "Press Enter to close. "; read _
