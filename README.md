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

Clicking a Selected Works or Playground card opens a popup about the project.
Cards are still real links. Cmd-click, Ctrl-click, Shift-click, and
middle-click open the project directly, and the links also work without
JavaScript and for agents reading the markup. Each popup has its own URL,
`/#work/<id>`, and Back closes it.

The popup has a header with the title and the card's `description`. Below it,
the left column shows the screenshot, the "Built with" list, and the buttons.
The right column shows the write-up.

A project gets a popup when its entry in `data/portfolio.json` has a `detail`
object with these fields:

- `pitch` (required): one to three short sentences on what the project is
  and who it is for. It is shown as "Solution" when there is a `problem` and as
  "Overview" when there isn't.
- `problem`: shown as "Problem". Describe only the problem. The fix belongs in
  `pitch`.
- `features`: 2 to 5 items, shown as "Details".
- `tryThis`: 1 to 4 steps a visitor can do in the live app while logged out,
  shown as "How to try it". `tryThisHeading` renames the section, for example
  to "Where to look" for a repository.
- `stack`: shown as "Built with".
- `links`: extra `{ "label", "href" }` links next to the main button. GitHub
  links render as an icon button with an accessible name.
- `sources` (required, never shown): where each claim came from. Don't add
  metrics, motives or stack details that no source states.

Stack entries matched by a rule in `scripts/stack-icons.mjs` show a logo from
`images/stack-icons.svg`. Other entries show only their name. To add a logo,
add a rule to that script, run `node scripts/stack-icons.mjs`, and then run
`npm run build`.

Every project also needs `embed` and an `id`, which is the kebab-case slug
used in the URL. With `embed: true`, tablets and desktops get a "Try it here"
button. It loads `embedUrl` in an iframe that fills the popup below the header.
If `embedUrl` is unset, it loads `href`. Phones don't get the button and use
the main button instead, which opens the project directly.

Set `embed: true` only after you load the app in an iframe while logged out.
It must render, and the `tryThis` steps must work without an account or
third-party cookies. Browsers can't report a refused frame, so the build
rejects `embed: true` for hosts known to refuse, such as GitHub and
TestFlight. A `frame-src` or `frame-ancestors` CSP added at the CDN later
would break embeds the same way.

Set `screenshot` to a local JPEG of the real homepage or public demo to show it
in the popup, and use `screenshotAlt` to describe what it shows. Screenshots
fit without cropping, under an address bar with the project's host. Without a
screenshot the popup shows the `image` artwork instead. On the grid, the artwork is grayscale until
hover or keyboard focus, which brings back its colors and zooms it in a
little. Reduced motion turns off the transition and the zoom.

Each `image` is an isometric illustration at `images/projects/<id>-iso.jpg`.
The illustrations are drawn from code, with one scene per project in
`scripts/thumbnails/scenes.mjs`. After adding or editing a scene, run
`npm run build:thumbnails`, then `npm run build`. To redraw only some scenes,
pass their project ids to the first command.

For a recorded demo, use `embed: true`, `embedType: "video"`, and an embeddable
player URL in `embedUrl`. The popup loads the player as soon as it opens,
places it where the screenshot would be, and removes it on close. On phones the
player and the write-up both stay visible. Keep `href` pointing to the project
itself. The player's toolbar has an "Open video" link as a fallback.

`npm run build` checks the popup fields and lists every problem at once.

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
