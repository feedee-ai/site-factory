# Глобально (site-factory)

Владелец — Александр. Общение на русском, прямо, без воды.

## Сайты для клиентов
Новый проект = Александр создаёт пустой приватный репо клиента и открывает чат на нём (или на `site-factory` — тогда см. `/new-site` шаг 0.5). Создать репо из облачной сессии нельзя (403 прокси). Клиентское никогда не коммитить в site-factory — он публичный. Александр кидает ссылки (Instagram, Google Maps, сайт) или название бизнеса → запускай `/new-site` и доводи до ссылки на прод без лишних вопросов.

- **Сайт делается точно по запросу:** сначала `TZ.md` из запроса основателя, перед показом — приёмка по ТЗ и три независимых критика (`/new-site` шаги 0.1 и 5.5), порог 8/10. Не прошёл — не показываем как готовый; черновик — только с оценками в первой строке.
- Планка сайта — раздел «Планка» в `~/.claude/commands/new-site.md`: продающий + уровень топов ниши, без напоминаний.
- Маркетинговые скиллы: `customer-research`, `offers`, `copywriting`, `copy-editing`, `marketing-psychology`, `cro`, `schema`.
- Дизайн-, motion- и UI-скиллы лежат в `~/.claude/skills` — используй их на каждом этапе (impeccable, taste-skill, soft-skill, minimalist-skill, redesign-skill, emil-design-eng, animate, apple-design, review-animations, improve-animations, find-animation-opportunities, brandkit, output-skill). 3D/WebGL и кинематографичный скролл — `threejs` (роутер по `threejs-*`), `gsap-*`, `build-awwwards-quality-sites`, `webgl-3d-object`, `3d-metal-material`, `shader-glsl`, `cinematic-scroll-storytelling`, `video-to-superprompt` (разбор видео-референса). Не шаблон: уровень топовых сайтов ниши.
- Стек по умолчанию: статический сайт без сборки в `site/`, `vercel.json` с `outputDirectory: site`. Сборщик — только если реально нужен.
- Цен нет → «по консультации», цены в конфиге. Запись — демо-форма → готовое сообщение в WhatsApp владельца.
- **UI-QA перед продом и перед словом «готово».** Любая правка сайта → скилл `ui-qa` (полная матрица разрешений + просмотр аркушей глазами). Красный прогон = не деплоим и не говорим «готово». Баг со скрина пользователя — сначала воспроизвести прогоном.
- Языки: по аудитории из отзывов/постов (минимум язык страны + EN; RU, если есть русскоязычная аудитория).

## Доступы (переменные среды)
- `APIFY_TOKEN` — парсинг Instagram/Google Maps через REST `https://api.apify.com/v2`, заголовок `Authorization: Bearer $APIFY_TOKEN`.
- `VERCEL_TOKEN` — деплой: `vercel ... --token "$VERCEL_TOKEN"`.
- Нет токена или хост закрыт сетью → одной строкой скажи, что добавить в настройках среды, и делай то, что можно без этого. Токены в чат не просить.

## Никогда без явного «да»
`gh repo delete/archive`, смена видимости репо, `vercel rm/remove`, `vercel domains rm`, `vercel env rm`, `vercel rollback`, force-push. `.vercel/` не коммитить.
