#!/bin/sh
cd "$(dirname "$0")"
(sleep 1; open http://localhost:4380 2>/dev/null || xdg-open http://localhost:4380 2>/dev/null) &
exec node server.mjs
