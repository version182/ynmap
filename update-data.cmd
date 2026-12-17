@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Can cai Node.js 22 tro len & pause & exit /b 1)
node scripts/update.mjs
if errorlevel 1 (echo Khong cap nhat duoc. Giu nguyen du lieu cu.) else (echo Da tao osm-update\stations-vn.json. Can gop voi du lieu cu truoc khi dung.)
pause
