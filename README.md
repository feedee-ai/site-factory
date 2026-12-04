# site-factory

Завод клиентских сайтов 2BRO.LAB: процесс (`/new-site`, `/rebuild-site`, `/deploy`), скиллы, глобальные правила. Ставится в `~/.claude` setup-скриптом облачной среды:

```bash
git clone --depth 1 https://github.com/feedee-ai/site-factory /tmp/site-factory && bash /tmp/site-factory/install.sh
```
`main` уходит во все сессии сразу — меняем через ветку и мерж по «да» основателя. **Репо публичный: никаких клиентских данных, цен, стратегии, токенов.** Вкус студии, референсы и реестр сделанных сайтов — в приватной библиотеке (`skills/art-direction/references/library.md`).

## Процесс (v2, декабрь 2026)
```
ссылки → материалы → АУДИТ + ВОПРОСЫ КЛИЕНТУ → СТОП (ворота A: ответы)
      → референсы ниши (5–10, «что берём») → 3 направления → выбор против реестра (ворота B: DIRECTION.md)
      → структура под задачу бизнеса → сборка (мобилка первая)
      → 3 независимых критика по скриншотам и коду, порог 8/10 (ворота C)
      → tech-gate + ui-qa, скриптом (ворота D) → деплой → строка в реестр
```
Режимы контента: богатый / бедный (честные заглушки + SHOTLIST) / только название. Почему так — `docs/audit-2026-12.md`.

## Свои скиллы
| Скилл | Что делает |
|---|---|
| `site-brief` | аудит бизнеса для созвона, вопросы клиенту, режим контента; демо — только после ответов |
| `art-direction` | реестр → доноры → 3 направления → DIRECTION.md; каталог архетипов, «дефолтный набор Claude» (запрещён), шрифты с проверенной кириллицей |
| `critics` | арт-директор, конверсия, техлид — субагенты по рубрикам; `capture.mjs` снимает кадры 1440/390 |
| `tech-gate` | LCP на 4G, вес, CLS загрузки и прокрутки, скачки от адресной строки, тяжёлые фильтры, разрешение картинок, пустые экраны; `images.py` режет srcset без апскейла |
| `ui-qa` | 20 разрешений: переполнения, наложения, контраст, тач-зоны, без JS/анимаций |

## Набор скиллов (27 ставятся, 52 — в `skills-later/`)
**Ставятся:** site-brief, art-direction, critics, tech-gate, ui-qa · customer-research, offers, copywriting, copy-editing, marketing-psychology, cro, schema · impeccable, emil-design-eng, no-ai-design-slop · animate, review-animations, find-animation-opportunities, optimize-web-animations, gsap-core, gsap-scrolltrigger, gsap-timeline, gsap-performance, gsap-plugins, masked-reveal · humanizer · output-skill.

**`skills-later/` — следующий этап (3D/WebGL, кино-скролл, видео), не ставятся по умолчанию** (`INSTALL_LATER=1 bash install.sh`): все `threejs-*`, webgl-3d-object, 3d-metal-material, 3d-retina-resolution, add-mouse-driven-orbit, shader-glsl, shaders-cursor-ripples, particle-system, spline-interactive, unicorn-studio, web3d-*, atmosphere-background, mesh-gradient-dark-blue-clean, build-awwwards-quality-sites, awwwards-animations, cinematic-*, horizontal-scroll-scenes, scroll-scrubbed-*, reveal-hover-effect, video-to-superprompt, gsap-react, gsap-frameworks, gsap-utils, apple-design, brandkit.

**Удалены (история в git):**
| Скилл | Почему |
|---|---|
| soft-skill | прописывает кремовый фон, антикву, таблетки, blur-reveal и `100dvh` — источник и «яичного» вида, и рывков |
| minimalist-skill | пресет «warm bone + serif + pastel» — тот же вид |
| taste-skill, redesign-skill, awwwards | дублируют impeccable + art-direction, советуют `dvh`; разные эстетики смешивались в «среднее» |
| audit-ai-design-slop | дубль no-ai-design-slop; ревью теперь в `critics` |
| improve-animations, animation-vocabulary | аудит кодовой базы приложений / словарь — не наш поток |
| staggered-word-reveal | дубль masked-reveal |
| progressive-blur | blur-слои = рывки на телефонах |
| stitched-full-page-capture, html-to-interaction-prompts | заменены `critics/scripts/capture.mjs` |
| ask-sonner, pick-ui-library, prototype | React-библиотеки и React-песочница; у нас статика без сборки |

Источники и лицензии вендоренных скиллов — `skills/MANIFEST-3d-motion.txt`, `skills/LICENSE-*` (копии в `skills-later/`).

## Как обновлять
Положи/замени папку в `skills/`, ветка → мерж по «да». Новый стилевой скилл — только если он не навязывает одну эстетику всем сайтам (проверь: не прописывает ли конкретные цвета/шрифты/радиусы «для премиума»).
