@echo off
rem Windows: starts the app. Keep this window open while you use it; close it to stop the app.
cd /d "%~dp0"
start "" http://localhost:4380
node server.mjs
