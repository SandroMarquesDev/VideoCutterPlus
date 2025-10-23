#!/bin/bash

export DISPLAY=:99

Xvfb :99 -screen 0 1400x900x24 -nolisten tcp -nolisten unix &
XVFB_PID=$!

sleep 2

npm start

kill $XVFB_PID 2>/dev/null
