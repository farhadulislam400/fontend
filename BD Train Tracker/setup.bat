@echo off
REM ===== BD Train Tracker: ONE-TIME SETUP =====
REM Double-click this file. Needs Node.js and PostgreSQL 19 installed.

set "PGBIN=C:\Program Files\PostgreSQL\19\bin"
if not exist "%PGBIN%\psql.exe" (
  echo PostgreSQL 19 not found in "%PGBIN%".
  echo Open this file in Notepad and fix the PGBIN line.
  pause
  exit /b 1
)

echo.
set /p PGPASSWORD=Enter your postgres password (the one you set during PostgreSQL install):
echo.

echo WARNING: this creates a fresh database. Old traindb data (users etc.) will be reset.
pause
"%PGBIN%\dropdb.exe" -U postgres --if-exists traindb

echo [1/5] Creating database traindb...
"%PGBIN%\createdb.exe" -U postgres traindb
if errorlevel 1 echo (If it says "already exists", that is fine.)

echo [2/5] Creating tables...
"%PGBIN%\psql.exe" -U postgres -d traindb -v ON_ERROR_STOP=1 -f database\schema.sql
if errorlevel 1 (
  echo Tables failed. If they already exist, run reset.bat first.
  pause
  exit /b 1
)

echo [3/5] Adding sample data...
"%PGBIN%\psql.exe" -U postgres -d traindb -v ON_ERROR_STOP=1 -f database\seed.sql

echo [4/5] Writing backend\.env ...
> backend\.env echo DATABASE_URL=postgresql://postgres:%PGPASSWORD%@localhost:5432/traindb
>> backend\.env echo JWT_SECRET=bdTrainTrackerSecret2026
>> backend\.env echo PORT=3000

echo [5/5] Installing packages (needs internet)...
cd backend
call npm install
if errorlevel 1 (
  echo npm install failed. Check your internet and run setup again.
  pause
  exit /b 1
)
call node create-demo-users.js
cd ..

echo.
echo ===== DONE! Now double-click start.bat =====
pause
