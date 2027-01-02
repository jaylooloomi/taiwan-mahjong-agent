@echo off
cd /d "%~dp0"
node scripts/open.js majsoul
if not errorlevel 1 node scripts/capture-majsoul.js --report
pause
