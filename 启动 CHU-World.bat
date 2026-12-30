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

echo 正在启动 CHU-World 2.0（优先使用 Chrome，未安装则自动使用 Edge，均无则回退系统默认浏览器）· 按 Alt 显示或隐藏指针，按 M 搜索瑞幸或 75周年。离开瑞幸时，按 Esc 回到店门口。

echo 回访时按 WASD 或单击画面开启连续环视。关地图后自动尝试恢复。

echo 按 / 搜索「东门」「明远三区」「14号宿舍」或「乾健游泳馆」，看看新调整的门厅、外墙和台阶。

echo 在地图搜索「坡道」，按 B 召唤单车，按住 W + Shift 冲坡。

echo 在设置里选择 15 首原创轻音乐，或让音乐随场景切换。

echo 按 / 直接搜索，飞行时蜘蛛侠按钮亮起按 Z 进入。右上角反馈支持拍照和录屏。

node "scripts\serve-dist.mjs" --rebuild
if errorlevel 1 (
  echo.
  echo 启动遇到问题，请查看上方报错信息。
  pause
  exit /b 1
)
