# mj-kang.com

Source for [mj-kang.com](https://mj-kang.com/), MJ Kang's portfolio, served by
GitHub Pages from `main`. It is a static site with no deploy-time build:
what is committed is what ships.

- `index.html`, `css/`, `js/`: the homepage, with a human view and a
  machine-readable view of the same content.
- `data/portfolio.json` and `scripts/build.mjs`: the data and generator
  behind the homepage's project and history sections.
- `block-fighter/`, `jagyeokru/`, `jeonse/`, `retirement-calculator/`,
  `three-body-problem-simulation/`: the self-contained Playground pages.
- `analytics/`, `docs/analytics.md`: the anonymous counter's Worker and notes.
- `tests/`: structure, counter and browser tests.

To preview locally, run `python3 tests/serve.py` and open
http://127.0.0.1:4173/.

## Analytics

Cloudflare Web Analytics supplies aggregate traffic and performance reports.
The portfolio also increments anonymous daily counters for pageviews and clicks
through a first-party Cloudflare Worker and D1 database. It uses no visitor or
session identifiers, sends no Google analytics requests, and shows no consent banner.
The counter schema, deployment settings and report queries are documented in
[docs/analytics.md](docs/analytics.md). The privacy notice and optional opt-out
are at [/privacy/](https://mj-kang.com/privacy/).

## Editing projects and history

The Selected Works grid, the Playground list, the History timeline, and their machine-readable
blocks in `index.html` are generated from `data/portfolio.json`. Edit the JSON,
then run:

```sh
npm run build
```

The generated regions sit between `<!-- generated:NAME -->` markers; anything
outside them is hand-written. In the machine view, History, Selected Works and
Playground are generated here, while `js/homepage.js` mirrors the hand-written
blocks (navigation, hero, profile, footer) from the visible page at load. Image `width`/`height` attributes are read from
the JPEG files at build time. CI fails if `index.html` drifts from the data
(`npm run check:generated`).

## Selected Works and Playground

Projects are split into two sections by their `collection`:

- `"work"` (the default when `collection` is omitted): the Selected Works
  grid of full artwork cards. These are the projects to evaluate first.
- `"playground"`: a compact section below it for single-page simulations,
  games and calculators. Each gets one dense row (square thumbnail, `kind`
  label, title, description) and no hover screenshot.

Playground entries need less metadata: `cta` defaults to "Open" and
`domain` is optional. A playground project can still have a
`detail` popup with all the same fields, and with `embed: true` it opens
in place with "Try it here".

Each section has its own generated regions (`projects`/`playground` and
`machine:works`/`machine:playground`). Keep the hand-written `llms.txt`
lists in the same split.

## Project popups

Clicking a Selected Works or Playground card opens a popup that explains the project before
sending the visitor to it. Cards stay real links: Cmd/Ctrl/Shift/middle-click,
visitors without JavaScript, and agents reading the markup all go straight to
the project. Each popup has its own URL, `/#work/<id>`, and Back closes it.

A project gets a popup when its entry in `data/portfolio.json` has a `detail`
object:

- `pitch` (required): one or two sentences on what it is and who it is for.
- `problem`: shown as "Why it exists".
- `features`: 2–5 items, shown as "What it does".
- `tryThis`: 1–4 steps a visitor can do in the live app, logged out.
  `tryThisHeading` renames the section (e.g. "Where to look" for a repo).
- `stack`: shown as "Built with".
- `links`: extra `{ "label", "href" }` links next to the main button. GitHub
  links render as icons with accessible names.
- `sources` (required, never rendered): where each claim came from. Don't add
  metrics, motives or stack details that no source states.

Every project also needs an `id` (a kebab-case slug, used in the URL) and
`embed`. With `embed: true` the popup offers "Try it here", which loads the
live app (`embedUrl`, defaulting to `href`) in an iframe on tablets and
desktops; phones get "Open full site" instead. Set it only after loading the
app in an iframe while logged out: it must render, and the `tryThis` steps must
work without an account or third-party cookies. Browsers can't report a
refused frame, so the build rejects `embed: true` for hosts known to refuse
(GitHub, TestFlight). A `frame-src`/`frame-ancestors` CSP added at the CDN
later would break embeds the same way.

Set `screenshot` to a local JPEG capture of the actual homepage or public demo
to show it inside the popup. Screenshots fit without cropping.
Use `screenshotAlt` to describe what the screenshot shows.
The grid uses grayscale `image` artwork at rest, then smoothly reveals its
original colors with a gentle zoom on hover or keyboard focus. Reduced motion
disables the transition and zoom.
Without a screenshot the popup shows the `image` artwork instead.

Each `image` is an isometric illustration at `images/projects/<id>-iso.jpg`,
drawn from code: one scene per project in `scripts/thumbnails/scenes.mjs`. After
adding or editing a scene, run `npm run build:thumbnails` (or pass project ids
to redraw only those), then `npm run build`.

For a recorded demo, use `embed: true`, `embedType: "video"`, and an embeddable
player URL in `embedUrl`. The popup
loads the video player immediately and removes it on close. The player and
project explanation stay visible on phones. Keep `href` pointing to the project
itself; the player toolbar includes an "Open video" fallback link.

`npm run build` validates all of this and lists every problem at once.

## Shared styles

`css/base.css` is linked from every page except Block Fighter, which is kept
self-contained by design (see `block-fighter/AGENTS.md`), and the plain
`/privacy/` notice; neither has CSS motion to govern. It carries only what must behave the same site-wide: the `--motion-*` duration tokens, easing curves, and the
`prefers-reduced-motion` fallback. Each project page keeps its own palette and
type. Page-local transitions should use `var(--motion-base)` and friends rather
than literal durations so reduced motion works without extra rules.

## Tests

```sh
npm install
npx playwright install chromium
npm test
```

`npm test` checks the generated markup, syntax-checks every script including
the pages' inline ones (`npm run check:syntax`), runs the Python structure
tests and the counter tests, and runs the Playwright smoke tests (mode toggle,
motion, reduced motion, the project popups, and each sub-project page). CI
runs the same steps, static checks first. The browser tests are served by
`tests/serve.py`, a stdlib server with a deeper listen queue than
`python3 -m http.server`, which resets connections under parallel workers.

## Agent readiness

The homepage's “Ask an AI” button opens ChatGPT, Claude, or Google AI Mode
with a shared introduction prompt. Gemini is labeled with its Google AI Mode
destination. Edit the prompt in `js/ask-ai.js`; keep public background in
`llms.txt` consistent with the portfolio. The menu also supports copying the
prompt, with a selectable text fallback if clipboard access is unavailable.
No API keys or backend are required.

The widget follows the design at https://lnkiai.com/, including its provider
SVGs and a lightweight recreation of the round bot. Its eyes follow the pointer
and blink; reduced motion disables the animation. Desktop hover opens the panel,
click keeps it open, and Escape or an outside click closes it.

The site exposes agent-friendly discovery files:

- `/sitemap.xml` lists canonical public pages and is referenced from `/robots.txt`.
- `/llms.txt` provides a concise agent-readable site summary.
- `/.well-known/agent-skills/index.json` publishes a small site-navigation skill.
  Its `SKILL.md` lists the same projects as the site; after editing it, update
  the `sha256` digest in `index.json` (`sha256sum` of the file), which
  `npm test` verifies.

`.nojekyll` is included so GitHub Pages publishes dot-prefixed discovery paths
such as `/.well-known/`.

`_headers` contains HTTP `Link` headers for hosts that support static header
configuration, such as Cloudflare Pages or Netlify. GitHub Pages does not apply
this file, so `mj-kang.com` needs the same `Link` headers added at the CDN or
proxy layer, for example with a Cloudflare Transform Rule or Worker.
