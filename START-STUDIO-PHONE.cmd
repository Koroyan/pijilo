@echo off
rem PIJILO Studio that phones on the same Wi-Fi can open too (home network only).
cd /d "%~dp0"
where node >nul 2>&1 || (echo Please install Node.js 24 from nodejs.org & pause & exit /b 1)
if not exist node_modules\.bin\next.cmd (
  call npm ci
  if errorlevel 1 goto done
)
node scripts\preview.mjs --studio --lan
:done
pause
