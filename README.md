# Dark Factory Index

A static, searchable site over the benchmark export in `data/v2/`. It shows what AI models recommend when asked to
pick a model provider, model, agent framework or cloud platform for a described situation.

## Run it locally

Every page has its own path (`/rankings/frameworks/`, `/scenarios/s2/`), so the server must answer an unknown path
with the page shell. `tools/serve.js` does that, the way GitHub Pages does (Node 18 or later, no packages):

```sh
node tools/serve.js
# open http://localhost:8000
```

That serves the source: pages render in the browser, and an edit shows on reload. To see what will be published:

```sh
node tools/build.js       # writes dist/
node tools/serve.js dist
```

The build also draws the share image (`dist/assets/og.png`, the card that LinkedIn, Slack, X and messengers show for
a link) with Playwright, the site's only dependency. Install it once:

```sh
npm install
npx playwright install --only-shell chromium
```

Without it the build still runs and leaves the image out, with a warning. In CI it fails instead, so a deploy never
goes out without one.

## Build and deploy

`tools/build.js` writes one HTML file per page into `dist/`, with the page already rendered, plus `sitemap.xml`,
`robots.txt` and `404.html`. Search engines and link previews read the content without running JavaScript, and each
page carries its own title, description and canonical URL. The pages come from `assets/app.js` itself: the build runs
it without a document, where it returns its router instead of booting, so there is one renderer. In the browser,
the same script takes over the page that is already there.

Answer pages are built as well, so a link to one always opens a real page that reads without JavaScript (the answer
is plain text there, and becomes Markdown in the browser). They are evidence rather than pages to land on from a
search, so they carry `noindex` and stay out of the sitemap. Item pages include every quote that names the item.

Only the pages a reader would land on from a search are indexed: the overview, the four rankings, the scenarios,
about and the section lists (17 URLs). Single models, catalog items, companies and answers are built and linked but
carry `noindex`. To open one of those kinds to search, take it out of `NOINDEX_DETAIL` in `assets/app.js`.
`404.html` is the page shell for any other path; the router shows Not found.

The build fails on a page that does not render or an internal link that leads nowhere.

`.github/workflows/pages.yml` builds on every pull request and publishes `dist/` to GitHub Pages on every push to
`main`. In the repository settings, Pages → Source must be **GitHub Actions**.

## Updating the data

Replace `data/v2/` with a fresh `bench export-v2` and push; the build picks up new models, items and scenarios. The site does no computation: it reads counts and verdicts as
exported and only joins them. All models asked the same way share one table on the site, whenever they were added;
the data keeps each collection batch apart (`batch` fields and `data/v2/batches/`, see `data/v2/README.md`). Files are fetched with their `manifest.json` hash as a cache-busting key, so visitors
get the new data straight away.

## Pages

| Path | What it shows |
|---|---|
| `/?run=&s=` | The stack the models pick, each model's first choice per layer, headline findings |
| `/rankings/{frameworks,models,providers,infrastructure}/?run=&scope=` | Full ranking for one question type, run and scenario; company counts; own-vendor table |
| `/models/`, `/models/{id}/` | Every model tested; one model's answers per scenario, badges, configurations |
| `/catalog/`, `/catalog/{id}/` | Every recommendable item; one item's standing, who ranks it, and every quote that names it |
| `/companies/{id}/` | A company's tested models, catalog items and how often answers pick it |
| `/scenarios/`, `/scenarios/{id}/` | Situation, prompts, per-scenario rankings and every answer |
| `/about/` | What the experiment measures, how answers are evaluated, its limits, links to both repositories |
| `/answers/{run}/{question}/{response}/` | One full answer with its ranking, extracted items, evidence and provenance |

Filters live in the query string and are left out of links when they hold the default, so every link to a page's
default view is its canonical URL.

Search (press `/`) covers models, catalog items, companies and scenarios.

## Files

- `index.html`: page shell, also the template for every built page
- `assets/app.js`: data loading, search, routing and every page
- `tools/build.js`: renders every page into `dist/`, with the sitemap; checks internal links
- `tools/serve.js`: local server that falls back to the shell like GitHub Pages
- `tools/og.js`: draws the share image from the current data (`shareCard` in `assets/app.js`)
- `assets/style.css`: styles, light and dark themes

- `assets/icons.js`: which brand icon each company, model family, provider, framework and cloud gets
- `assets/icons/`: the icon files, downloaded by `tools/fetch_icons.py`

The build links each stylesheet and script with a hash of its contents (`app.js?v=…`), so visitors get a changed file
straight after a deploy and keep an unchanged one cached. Link them bare in `index.html`.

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
