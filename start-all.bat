@echo off
rem Starts the whole project on this PC: one window for each part. Double-click it.
rem To stop a part, press Ctrl+C in its window or close the window.

start "Infinity Backend - 5000" /D "%~dp0backend" cmd /k npm run dev
rem The web panels started here use the backend on this PC, not the live server.
set "API_TARGET=http://localhost:5000"
start "Infinity Web panels - 5173" /D "%~dp0frontend" cmd /k npm run dev
set "API_TARGET="
start "Infinity Customer web - 5174" /D "%~dp0apps\customer-app" cmd /k npm run web
start "Infinity Vendor web - 5175" /D "%~dp0apps\vendor-app" cmd /k npm run web
start "Infinity Captain web - 5176" /D "%~dp0apps\driver-app" cmd /k npm run web

echo.
echo Web panels    http://localhost:5173/admin
echo Customer web  http://localhost:5174
echo Vendor web    http://localhost:5175
echo Captain web   http://localhost:5176
echo Backend       http://localhost:5000
echo.
pause
