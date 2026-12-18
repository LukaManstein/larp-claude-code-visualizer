@echo off
rem Neuro LARP: starts the server (port 3200) and opens the page with the access key
cd /d "%~dp0"
if not exist node_modules call npm install
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 3200 -State Listen -ErrorAction SilentlyContinue)) { Start-Process node.exe -ArgumentList 'server.js' -WorkingDirectory '%~dp0' -WindowStyle Hidden; foreach ($i in 1..40) { Start-Sleep -Milliseconds 300; if (Get-NetTCPConnection -LocalPort 3200 -State Listen -ErrorAction SilentlyContinue) { break } } }; $t = (Get-Content '%~dp0.token' -Raw).Trim(); Start-Process ('http://127.0.0.1:3200/?t=' + $t)"
