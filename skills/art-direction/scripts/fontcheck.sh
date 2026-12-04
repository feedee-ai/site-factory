#!/bin/bash
# Проверка кириллицы у Google Fonts: bash fontcheck.sh "Inter Tight" "Prata" → кириллица ✓ / без кириллицы
for f in "$@"; do
  q=$(echo "$f" | sed 's/ /+/g')
  css=$(curl -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" "https://fonts.googleapis.com/css2?family=$q&display=swap")
  if [ -z "$css" ] || echo "$css" | grep -q "<html"; then echo "$f: НЕТ В GOOGLE FONTS"; continue; fi
  if echo "$css" | grep -q "/\* cyrillic \*/"; then echo "$f: кириллица ✓"; else echo "$f: без кириллицы"; fi
done
