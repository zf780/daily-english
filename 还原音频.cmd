@echo off
chcp 65001 >nul
title 还原音频资产
cd /d "%~dp0"

set "NODE_EXE="
where node >nul 2>nul && set "NODE_EXE=node"
if not defined NODE_EXE if exist "C:\Users\Administrator\.mcc\node-v22.22.0-win-x64\node.exe" set "NODE_EXE=C:\Users\Administrator\.mcc\node-v22.22.0-win-x64\node.exe"

if not defined NODE_EXE (
  echo.
  echo   未找到 Node.js，无法还原音频资产。
  echo   音频以 base64 文本形式存在 audio-b64 文件夹，
  echo   需要 Node.js 解码回原始 mp3 文件。
  echo.
  pause
  exit /b 1
)

echo.
echo   正在还原音频资产...
echo.

"%NODE_EXE%" "%~dp0restore-assets.js"

echo.
pause
