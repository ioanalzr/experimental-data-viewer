#!/bin/sh
# Stops the app and removes the login item.
label=local.session-selector
launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
rm -f "$HOME/Library/LaunchAgents/$label.plist"
echo "Removed. The app no longer starts at login."
printf "Press Enter to close. "; read _
