# Шрифты: пул, выгоревшее, проверка

Проверено запросом к Google Fonts 04.12.2026 (`scripts/fontcheck.sh`). Перед использованием шрифта не из этого списка — проверь тем же скриптом. Для UA/RU-сайтов кириллица обязательна у обоих шрифтов (или латинский дисплей только для латинских слов — осознанно).

## Выгорело у нас (последние сайты) — не брать без записи причины в DIRECTION.md
Unbounded, Forum, Comfortaa, Geologica, Golos Text (как текстовый — можно, как «голос» — нет), Onest, Oswald, Spectral, Bodoni Moda, Marck Script.
И всеобщие ИИ-дефолты: Inter (как единственный), Montserrat, Raleway, Playfair Display + Montserrat, Cormorant + что угодно «люкс», Manrope как дисплей.

## С кириллицей ✓ (Google Fonts)
**Гротески текстовые:** Inter Tight, IBM Plex Sans, Wix Madefor Text, Commissioner, Source Sans 3, Sofia Sans, Golos Text, Manrope, Rubik, Mulish, Jost, Ubuntu, Arsenal, Didact Gothic, Exo 2, Roboto Flex.
**Гротески/дисплей с характером:** Wix Madefor Display, Sofia Sans Condensed / Extra Condensed (⚠ по умолчанию болгарские формы кириллицы — «д», «л», «г» как рукописные; для UA/RU только с `lang="uk"` и проверкой глазами, иначе не брать), Roboto Condensed, Fira Sans Condensed, Dela Gothic One, Russo One, Tektur, Climate Crisis (ультраплакат), Seymour One, Stalinist One (только акцент), Train One / Rampart One / Reggae One (игровые).
**Антиквы:** Literata, Source Serif 4, PT Serif, IBM Plex Serif, Alegreya, Lora, Vollkorn, EB Garamond, Merriweather, Bona Nova, Prata, Noto Serif Display, Old Standard TT, Yeseva One, Ledger, Kurale, Philosopher, Playfair Display, Cormorant / Cormorant Garamond, Gabriela.
**Слэбы:** Roboto Slab, Podkova, Kelly Slab.
**Моно:** JetBrains Mono, IBM Plex Mono, Fira Mono, Martian Mono, Victor Mono, Ubuntu Mono.
**Рукописные/игровые (только акцент, подпись):** Caveat, Bad Script, Neucha, Pangolin, Amatic SC, Pixelify Sans, Press Start 2P, Ruslan Display, Poiret One, Stick.

## Без кириллицы (только латинские сайты: ES/EN)
Space Grotesk, Space Mono, Instrument Sans, Instrument Serif, Fraunces, Newsreader, Young Serif, Gloock, DM Serif Display, Bodoni Moda, Bricolage Grotesque, Syne, Schibsted Grotesk, Hanken Grotesk, Familjen Grotesk, Albert Sans, Anybody, Big Shoulders Display, Red Hat Display/Mono, Azeret Mono.
Fontshare (бесплатно для коммерции, `api.fontshare.com`) — Clash Display, Satoshi, General Sans, Cabinet Grotesk, Switzer, Gambetta, Zodiak, Erode, Sentient, Supreme, Chillax, Panchang, Tanker, Boska: в основном без кириллицы — проверяй на сайте Fontshare перед выбором.

## Правила пары
- Контраст по одной оси, не по всем: антиква + гротеск, узкий + широкий, моно + гротеск.
- Дисплей проверяй на реальных словах клиента на 390px: длинные украинские слова в узкой колонке ломают плакатные шрифты.
- Загрузка: только нужные начертания и subset (`&subset=` не нужен у css2 — режет `unicode-range` сам; не подключай 9 весов). `font-display: swap`, preload только для шрифта первого экрана. Суммарно ≤ 300 КБ.
- Лучше self-host woff2 в `site/assets/fonts/` (быстрее и без запроса на Google): скачай css2 c UA современного Chrome, забери woff2 нужных subset.
