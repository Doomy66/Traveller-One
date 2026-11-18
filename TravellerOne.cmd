@echo off
rem Starts TravellerOne: the Vite server and the game's two windows (the desktop shortcut runs this).
rem Closing the bridge window stops both.
title TravellerOne
cd /d "%~dp0"
call npm run dev
