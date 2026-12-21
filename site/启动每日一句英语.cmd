@echo off
chcp 65001 >nul
title 每日一句英语 - 本地服务
cd /d "%~dp0"

set "NODE_EXE="
where node >nul 2>nul && set "NODE_EXE=node"
if not defined NODE_EXE if exist "C:\Users\Administrator\.mcc\node-v22.22.0-win-x64\node.exe" set "NODE_EXE=C:\Users\Administrator\.mcc\node-v22.22.0-win-x64\node.exe"

if not defined NODE_EXE (
  echo.
  echo   未找到 Node.js，无法启动本地服务。
  echo   你仍然可以直接双击 每日一句英语.html 使用，
  echo   只是录音会改成「下载到浏览器下载目录」。
  echo.
  pause
  exit /b 1
)

echo.
echo   正在启动 每日一句英语...
echo   录音将自动保存到固定文件夹（可在网页设置里修改）。
echo   使用期间请不要关闭这个黑色窗口。
echo.

"%NODE_EXE%" "%~dp0server.js"

echo.
echo   服务已退出。
pause
