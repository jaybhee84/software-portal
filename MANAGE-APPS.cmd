@echo off
rem Opens the App Manager window for adding and editing apps on the site.
cd /d "%~dp0"
node manager/server.mjs
pause
