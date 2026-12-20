@echo off
rem Releases commit 752b06b8 of the miner: tests, preview, probes, production, and a rollback if production fails them.
rem It never pushes, signs or touches the wallet.
setlocal
cd /d "%~dp0"
set "SHA=752b06b893b6f025560902f67eb0e56dfc73a6ba"
set "TG_REPO=%CD%"
set "TMPJS=%TEMP%\tg-release-752b06b8.mjs"
git show %SHA%:track1-miner/tools/release.mjs > "%TMPJS%"
if errorlevel 1 (echo Git could not read the release commit. Nothing was deployed. & pause & exit /b 1)
node "%TMPJS%" %SHA% %*
if errorlevel 1 goto end
if not "%~1"=="" goto end
echo.
echo Live. The YAML is already registered (7187), so nothing needs signing.
:end
echo.
pause
