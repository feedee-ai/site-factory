#!/bin/bash
# Ставит завод в ~/.claude: скиллы, команды, глобальные правила, Vercel CLI.
# Запускается из Setup script облачной среды (один раз на старте каждой сессии).
#   INSTALL_LATER=1 bash install.sh  — добавить скиллы следующего этапа (3D/WebGL, кино-скролл, видео) из skills-later/
set -uo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
mkdir -p ~/.claude/skills ~/.claude/commands
# убрать скиллы, которые ставил прошлый install, но которых больше нет в заводе
if [ -f ~/.claude/.site-factory-skills ]; then
  while read -r s; do [ -n "$s" ] && [ ! -e "$SRC/skills/$s" ] && [ ! -e "$SRC/skills-later/$s" -o "${INSTALL_LATER:-0}" != 1 ] && rm -rf ~/.claude/skills/"$s"; done < ~/.claude/.site-factory-skills
fi
cp -r "$SRC"/skills/* ~/.claude/skills/
ls "$SRC"/skills > ~/.claude/.site-factory-skills
if [ "${INSTALL_LATER:-0}" = 1 ]; then
  cp -r "$SRC"/skills-later/* ~/.claude/skills/
  ls "$SRC"/skills-later >> ~/.claude/.site-factory-skills
fi
cp "$SRC"/commands/*.md ~/.claude/commands/
cp "$SRC"/global-CLAUDE.md ~/.claude/CLAUDE.md
if [ ! -f ~/.claude/settings.json ]; then
  cp "$SRC"/global-settings.json ~/.claude/settings.json
fi
command -v vercel >/dev/null 2>&1 || npm i -g vercel@latest >/dev/null 2>&1 || echo "vercel CLI install failed" >&2
echo "site-factory installed: $(ls -d "$SRC"/skills/*/ | wc -l) skills$([ "${INSTALL_LATER:-0}" = 1 ] && echo " + $(ls -d "$SRC"/skills-later/*/ | wc -l) later")"
