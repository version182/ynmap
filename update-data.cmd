@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Can cai Node.js 22 tro len & pause & exit /b 1)
node scripts/update.mjs
if errorlevel 1 (echo Khong cap nhat duoc. Giu nguyen du lieu cu.) else (echo Da tao stations-vn.json. Dua tep nay len cung ma nguon.)
pause
