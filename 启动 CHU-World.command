#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

# 兼容双击 .command 时非交互 shell 未加载 Homebrew / nvm 路径的问题
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node" 2>/dev/null | sort -V | tail -n 1)/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "========================================"
  echo "  未检测到 Node.js 环境"
  echo "  请先前往 https://nodejs.org/ 安装 LTS 版本后再双击启动"
  echo "========================================"
  echo ""
  read -r -p "按回车键关闭窗口…" _
  exit 1
fi

echo "正在构建并启动 CHU-World 2.0（优先使用 Chrome，未安装则自动使用 Edge，均无则回退系统默认浏览器）…"
echo "按 Option 显示或隐藏指针 · 按 M 搜索瑞幸或 75周年，离开瑞幸时按 Esc 回到店门口。"
echo "回访时按 WASD 或单击画面开启连续环视。Safari 请单击画面。"
echo "按 / 搜索「东门」「明远三区」「14号宿舍」或「乾健游泳馆」，看看新调整的门厅、外墙和台阶。"
echo "在地图搜索「坡道」，按 B 召唤单车，按住 W + Shift 冲坡。"
echo "在设置里选择 15 首原创轻音乐，或让音乐随场景切换。"
echo "按 / 直接搜索，飞行时蜘蛛侠按钮亮起按 Z 进入。右上角反馈支持拍照和录屏。"
node scripts/serve-dist.mjs --rebuild
