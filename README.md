# Dark Factory Index

A static, searchable site over the benchmark export in `data/v2/`. It shows what AI models recommend when asked to
pick a model provider, model, agent framework or cloud platform for a described situation.

## Run it locally

The site loads `data/v2/*.json` with `fetch`, which browsers block on `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy

It is plain HTML, CSS and JavaScript with no build step. Publish the repository root to any static host (GitHub
Pages, Netlify, Cloudflare Pages, S3). `.nojekyll` keeps GitHub Pages from processing the folder.

## Updating the data

Replace `data/v2/` with a fresh `bench export-v2`. The site does no computation: it reads counts and verdicts as
exported and only joins them. Files are fetched with their `manifest.json` hash as a cache-busting key, so visitors
get the new data straight away.

## Pages

| Route | What it shows |
|---|---|
| `#/` | Headline numbers, top picks per question type, scenarios, runs |
| `#/rankings?run=&target=&scope=` | Full ranking for one run, question type and scenario; company counts; own-vendor table |
| `#/models`, `#/model/{id}` | Every model tested; one model's answers per scenario, badges, configurations |
| `#/catalog`, `#/item/{id}` | Every recommendable item; one item's standing, who ranks it, and every quote that names it |
| `#/vendor/{id}` | A company's tested models, catalog items and how often answers pick it |
| `#/scenarios`, `#/scenario/{id}` | Situation, prompts, per-scenario rankings and a progress grid |
| `#/about` | What the experiment measures, how answers are evaluated, its limits, links to both repositories |
| `#/answer/{run}/{question}/{response}` | One full answer with its ranking, extracted items, evidence and provenance |

Search (press `/`) covers models, catalog items, companies and scenarios.

## Files

- `index.html`: page shell
- `assets/app.js`: data loading, search, routing and every page
- `assets/style.css`: styles, light and dark themes

- `assets/icons.js`: which brand icon each company, model family, provider, framework and cloud gets
- `assets/icons/`: the icon files, downloaded by `tools/fetch_icons.py`

After editing an asset, bump the `?v=` number on its link in `index.html` so browsers fetch the new copy.

## Icons

Brand logos come from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT) and
[Simple Icons](https://simpleicons.org) (CC0), copied into `assets/icons/` so the site does not depend on another CDN.
Logos are trademarks of their owners and are used only to identify them. Anything without a logo gets a monogram tile.

When a new export brings a new company or framework, add it to `assets/icons.js`, then run:

```sh
python3 tools/fetch_icons.py
```

The script downloads only the missing icons from pinned package versions and rejects any file that is not a plain
SVG. It also warns about colour logos that would vanish in dark mode.

Answer Markdown is rendered with [marked](https://marked.js.org) and sanitised with
[DOMPurify](https://github.com/cure53/DOMPurify), both loaded from jsDelivr. Without them, answers fall back to plain
text.

## Licence

- Code (HTML, CSS, JavaScript, `tools/`): [MIT](LICENSE).
- Data (`data/`): [CC BY 4.0](data/LICENSE). Reuse it freely, with credit to Dark Factory Index.
- Icons (`assets/icons/`): their own licences, listed in [assets/icons/LICENSE.md](assets/icons/LICENSE.md). Logos are
  trademarks of their owners.
