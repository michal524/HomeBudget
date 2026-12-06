#!/bin/sh
set -eu
npm run db:init
nohup npm start > /tmp/homebudget.log 2>&1 < /dev/null &
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/api/demo >/dev/null 2>&1; then
    echo "HomeBudget jest gotowy. Otwórz port 3000."
    exit 0
  fi
  sleep 1
done
cat /tmp/homebudget.log
exit 1
