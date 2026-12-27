@echo off
chcp 65001 >nul
title CHU-World 2.0 · 长安大学渭水校区
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ========================================
  echo   未检测到 Node.js 环境
  echo   请先前往 https://nodejs.org/ 安装 LTS 版本
  echo   安装完成后重新双击本文件即可启动
  echo ========================================
  echo.
  pause
  exit /b 1
)

echo 按 Alt 显示或隐藏指针，单击画面开启无限环视。
echo 正在从当前源码构建并启动 CHU-World 2.0 · 长安大学渭水校区…
node "scripts\serve-dist.mjs" --rebuild
if errorlevel 1 (
  echo.
  echo 启动遇到问题，请查看上方报错信息。
  pause
  exit /b 1
)
