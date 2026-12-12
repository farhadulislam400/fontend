@echo off
REM DELETES the traindb database and starts fresh. Then run setup.bat again.
set "PGBIN=C:\Program Files\PostgreSQL\19\bin"
set /p PGPASSWORD=Enter your postgres password:
"%PGBIN%\dropdb.exe" -U postgres --if-exists traindb
echo Database deleted. Now run setup.bat.
pause
