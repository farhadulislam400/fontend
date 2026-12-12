@echo off
REM Starts the website. Keep this window open while using the site.
cd backend
start "" http://localhost:3000
node server.js
pause
