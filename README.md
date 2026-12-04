<p align="center">
  <img src="media/icon.png" alt="PixelAnnotator icon: a pink pixel-art pin" width="96">
</p>

<h1 align="center">PixelAnnotator (PxA)</h1>

<p align="center"><b>English</b> · <a href="README.pt-BR.md">Português</a></p>

<p align="center">
  Point, annotate and send it to Claude Code: batch visual feedback with the screen, component and screenshot of every fix
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-%E2%89%A5_116-4285F4?logo=googlechrome&logoColor=fff" alt="Chrome 116 or newer">
  <img src="https://img.shields.io/badge/Firefox-%E2%89%A5_128-FF7139?logo=firefoxbrowser&logoColor=fff" alt="Firefox 128 or newer">
  <img src="https://img.shields.io/badge/Manifest-V3-1a1226" alt="Manifest V3">
  <a href="https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest"><img src="https://img.shields.io/github/v/release/giovannifranco1/plugin-pixel-annotator?label=version" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/permissions-activeTab_%2B_scripting_%2B_storage_%2B_alarms-ff3e7f" alt="Permissions: activeTab, scripting, storage and alarms">
  <a href="https://www.npmjs.com/package/pxa-mcp"><img src="https://img.shields.io/npm/v/pxa-mcp?label=pxa-mcp&color=cb3837&logo=npm" alt="pxa-mcp on npm"></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT">
</p>

<p align="center">
  <img src="media/hero.png" alt="PxA on the pxa.com site: four annotations made on desktop, tablet and mobile, with numbered markers in each screen's color, the hover highlight with tag and size, and the side panel listing each annotation with the screen icon and width" width="900">
</p>

<p align="center"><sub>Annotations made at 1440px 🖥️, 820px 📟 and 390px 📱. Seen on desktop, the tablet and mobile markers show faded.</sub></p>

> [!NOTE]
> Asking Claude for a visual fix usually turns into "this button here, on this screen, breaking on mobile". PxA fixes that on the page itself: you click the elements, write what needs to change, and each annotation already carries the **selector**, the **React/Vue component**, the **screen width in px** (📱 mobile, 📟 tablet, 🖥️ desktop) and a **cropped screenshot**. At the end you copy a compact markdown (or export a `.zip`) for Claude Code or, in **Claude MCP mode**, send it straight to its session with one click and follow the work on the page.

---

## Installation

PxA isn't in the stores yet, but it installs in two minutes with nothing but the browser.

| Browser | Download |
|---|---|
| Chrome, Edge, Brave, Arc | [**pixel-annotator-chrome.zip**](https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest/download/pixel-annotator-chrome.zip) |
| Firefox 128 or newer | [**pixel-annotator-firefox.zip**](https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest/download/pixel-annotator-firefox.zip) |

The links always download the latest version. Older ones are on the [Releases](https://github.com/giovannifranco1/plugin-pixel-annotator/releases) page.

If a link returns 404, the release with the zips hasn't been published yet. Meanwhile, build it with the steps in [For developers](#for-developers).

### Chrome, Edge, Brave and Arc

1. Download `pixel-annotator-chrome.zip` and **unzip** it (double-click the file).
2. Move the `pixel-annotator-chrome` folder somewhere permanent, like Documents. The browser loads the extension from that folder: if it is deleted, PxA disappears.
3. Open the extensions page by typing in the address bar:
   - Chrome and Arc: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
4. Turn on **Developer mode** (top right; in Edge it's in the sidebar).
5. Click **Load unpacked** and pick the `pixel-annotator-chrome` folder.
6. Click the puzzle icon 🧩 in the toolbar and pin PxA 📌.

### Firefox

1. Download `pixel-annotator-firefox.zip`. No need to unzip it.
2. Type `about:debugging#/runtime/this-firefox` in the address bar.
3. Click **Load Temporary Add-on…** and pick `pixel-annotator-firefox.zip`.
4. Click the puzzle icon 🧩 in the toolbar and pin PxA 📌.

> [!IMPORTANT]
> In Firefox, an extension loaded this way goes away when the browser closes. To use it again, repeat steps 2 and 3.

### Updating to a new version

- **Chrome and derivatives:** download and unzip the new zip, replace the contents of the `pixel-annotator-chrome` folder and click ↻ on the PxA card in `chrome://extensions`.
- **Firefox:** load the new zip as in step 3.

### For developers

To build from source you need Node 22 or newer:

```bash
npm install
npm run build          # Chrome → .output/chrome-mv3
npm run build:firefox  # Firefox → .output/firefox-mv3
npm run zip            # Chrome zip → .output/
npm run zip:firefox    # Firefox zip → .output/
```

Load `.output/chrome-mv3` or `.output/firefox-mv3/manifest.json` as in the steps above. After changing the code, build again and reload the extension.

Releases are automatic: the `.github/workflows/release.yml` workflow runs on every version tag (created by `git flow release finish`), builds both zips and attaches them to the GitHub release. For a tag that already exists, run the **Release** workflow from the Actions tab with the tag.

## How to use

> [!TIP]
> The interface is in **English** by default. To use it in Portuguese, open the Panel's ⋮ → **Settings** → **Profile** → **Language** and pick **Português**. It switches right away, in every tab, without losing annotations.

1. Open the page you want to fix (your `localhost` or any site) and **click the PxA icon**. The panel shows up and annotation mode turns on.
2. Hover: the element under the cursor is highlighted with its tag and size (`button 120×40`).
3. **Click the element**, write what needs to change and press **Enter**. Shift+Enter adds a line break and Esc cancels. The click doesn't trigger anything on the page: no link navigates and no button fires.

   <img src="media/editor.png" alt="Note editor open over the See example and Docs buttons of a card, with the element highlighted" width="800">

4. Repeat on as many elements as you want, including at other widths. Open DevTools' responsive mode (`Cmd+Shift+M` / `Ctrl+Shift+M`) and each annotation keeps the width it was made at.
5. Send it to Claude Code. In **Copy** mode (the default):
   - **Copy markdown:** the compact summary goes to your clipboard. Just paste it into Claude Code. The clipboard button on each annotation copies only that one.
   - **Export .zip** (⋮ actions menu in the panel header): the full `feedback.md` with the screenshots in `shots/` and `pxa.json`, which another PxA can import. Unzip it in the project folder and ask *"resolve feedback.md"*.

   In **Claude MCP** mode (**Mode** selector in the Panel), each annotation goes straight to the Claude Code session: see [Claude MCP mode](#claude-mcp-mode).
6. Click the icon again to exit. Annotations stay saved on the site (see *Nothing is lost on refresh* under Features).

## Features

- **Numbered markers** on each annotated element, in the color of the screen you annotated on: green on mobile, yellow on tablet and blue on desktop. When the current width is in another category, the marker fades.
- **Context captured with each annotation:**
  - URL and route
  - a unique CSS selector that ignores classes generated by CSS-in-JS and CSS modules
  - viewport width and height, Tailwind breakpoint (`base sm md lg xl 2xl`), DPR and orientation
  - relevant CSS, only what differs from the browser default
  - the element's HTML
  - a cropped screenshot with the element outlined
- **React and Vue component:** component name and parent chain (`ClientCard ← ClientList ← Dashboard`). The source file shows up when the framework exposes it: Vue 2/3 and React up to 18 in dev.
- **Quest-log panel:** click an item to scroll to the element, and use each item's ⋮ to **Edit**, **Draw on screenshot** or **Delete**. Numbers are never reused.
- **Built for mobile:** below 768px the panel collapses into a bar with the counter, so it doesn't cover the page. The export icon stays at hand.

  <img src="media/mobile.png" alt="The pxa.com site at 390px with two green markers and the panel collapsed into a bar at the bottom" width="300">

- **Works in SPAs:** when the route changes without a reload, the markers show only the current route's annotations and the panel keeps all of them.
- **Isolated UI:** everything runs in Shadow DOM, above any `z-index`. The page's CSS doesn't affect PxA and PxA's CSS doesn't affect the page.
- **Fun (all optional, nothing blocks your flow):**
  - **Mascot:** a pixel pin in the panel header that gets happy when you annotate, gets startled by mobile annotations, parties when you export and falls asleep after 60s idle. With *reduce motion* on in the system, it only switches frames.
  - **8-bit sounds:** off by default; turn them on with the panel's speaker. Generated on the fly with Web Audio, no files.
  - **Themes:** Default (light, pink) and Night (dark), in Settings. Marker colors (mobile/tablet/desktop) don't change.
  - **Secret:** with the mode on, try the Konami code. 🎮
- **English or Portuguese:** the interface, the copied markdown, `feedback.md`, the request sent to Claude and the Changelog follow the language picked in Settings → **Language** (English by default).
- **Nothing is lost on refresh:** annotations (with screenshots) are saved on the site itself. Reload, navigate or close the browser: click the icon again and everything comes back. They only go away with **Clear all** or by deleting them one by one.
- **Console errors with the note:** when you click to annotate, PxA grabs the console errors and network failures from the last minute (`console.error`, exceptions, rejected promises, `fetch`/XHR with status ≥ 400 or no response). The editor shows the list and you remove what's unrelated before saving. In the panel the item gets a `⚠ N` badge.
- **Draw on the screenshot:** **Draw on screenshot**, in the item's ⋮, opens the screenshot in an editor with brush, arrow, circle and X, in pink, yellow or cyan. Ctrl/Cmd+Z undoes and Esc closes without saving. Strokes are pixelated, in 2px blocks.

## Claude MCP mode

Instead of copy and paste, PxA talks to Claude Code directly through a local MCP server, [`pxa-mcp`](https://www.npmjs.com/package/pxa-mcp). You annotate, click the arrow and Claude gets the request with the screenshot. While it works, the annotation shows a loading indicator. When it's done, you see a summary of what it did and a green check on the element.

<p align="center">
  <img src="media/claude.png" alt="Panel in Claude MCP mode with three annotations: #1 resolved, struck through, with Claude's summary and a bubble to ask for a follow-up; #2 with three loading dots while Claude works; #3 with the Generate variants sparkle and the send arrow. On the page, number 1 is green with a check over the Install free button" width="900">
</p>

### Install and connect

You need [Claude Code](https://docs.claude.com/claude-code) and Node 20 or newer. It's a one-time setup and works for every project.

1. Register the server in Claude Code. `npx` fetches the package from npm on the fly, nothing is installed in your project:

   ```bash
   claude mcp add pxa --scope user -- npx -y pxa-mcp
   ```

2. Open Claude Code (in any project) and type `/pxa:connect`. It shows a code like `PXA-4F9K`.
3. In PxA, open the Panel's ⋮ → **Settings** → **MCP connection**, paste the code and click **Pair**. The pairing is saved for future sessions.

Done: in the Panel, switch **Mode** to **Claude MCP**. The Claude mascot in the header shows the connection: green dot connected, yellow connecting, red no connection.

> [!TIP]
> If the send arrow doesn't get anything to the session, use **Copy request** in the send notice and paste it into Claude Code. Ports, environment variables, security and channel mode are in [`packages/pxa-mcp/README.md`](packages/pxa-mcp/README.md).

### How to use

1. Annotate the elements as usual.
2. Click the annotation's **arrow** to send just that one, or **Send to Claude** in the footer to send all open ones. The arrow turns into three dots while Claude works, and that keeps going even when the dev server reloads the page after it edits the code.
3. When Claude resolves it, the annotation is struck through with its summary and the number on the page turns green with a check.
4. Not happy? Click the **bubble** next to it and write the follow-up. It's saved with the arrow back: send it whenever you want. What already went to Claude can't be edited anymore, it only gets another note on top.

**Variants.** Turn on the sparkle in the corner of the note field (or **Generate variants** in the annotation's ⋮) and Claude proposes 2 to 4 versions before touching the code. They show up live on the page: switch with keys `1`–`4` (`0` goes back to the original) and click **Choose**, **Regenerate** (asks for others) or **Cancel**. The recommended one is always **A**. How many to generate is in Settings → **Default variants**.

<p align="center">
  <img src="media/variants.png" alt="Variant picker open next to a card footer with three options: A Highlighted example (recommended, applied live, turning the See example button purple), B Purple outline and C Docs as a link, and the Original, Regenerate, Cancel and Choose buttons" width="900">
</p>

**CSS preview.** Claude can apply CSS live on the page for you to approve before it goes into the code: **OK** keeps it, **Cancel** removes it and **Adjust…** sends back a request in text. The preview is visual only. It keeps the **Preview** badge in the Panel until Claude resolves the annotation or the page reloads. It works on pages with CSP, and you can turn it off in Settings → **Preview CSS**.

<p align="center">
  <img src="media/preview.png" alt="Claude preview window next to the Install free button, already in a darker pink with a shadow, with the message Darker pink, with a solid shadow underneath. Look good? and the Cancel, Adjust and OK buttons" width="900">
</p>

**Project without hot reload?** The server tells Claude to run your project's build after editing and before marking it resolved, so the change reaches the page.

## Teamwork

- **Present:** this item in the actions menu (⋮) walks through the annotations one by one, like slides, in a review call. The page darkens around the element and a card shows the note. Use → or Space to go forward, ← to go back, Home/End for the first/last and Esc to exit. Annotations from another route show up with their screenshot and route; if the screen width is in another category, the card says so (*annotated at 📱 390px, you are at 🖥️ 1440px*).
- **Import .zip** (actions menu ⋮): open the `.zip` a teammate exported and their markers show up on your page. Imported annotations get new numbers and keep the original (`#3 from staging.app.com`). If the `.zip` came from another site, PxA warns and imports anyway. Importing the same file again doesn't duplicate anything. An element the selector can't find is marked *element not found* in the panel, without a marker. Only exports made with `pxa.json` (1.1.0 and later) can be imported.

## What Claude Code receives

**Copy markdown:** 2 lines per fix. With the interface in Portuguese, headings and labels come out in Portuguese and dates as `dd/mm/yyyy`.

```markdown
# PxA · localhost:3000 · 2 visual fixes

- **#1** buttons overflowing the card
  📱 390px `base` · `/dashboard?tab=2` · `ClientCard` `src/components/ClientCard.tsx:42` · `[data-testid="client-card"] > div.card-footer`
- **#2** more padding on top
  🖥️ 1440px `xl` · `/dashboard` · `h1.page-title`
```

**Export .zip:** `pxa-feedback-YYYY-MM-DD-HHmm.zip`, with a full `feedback.md`, the screenshots in `shots/01.png`, `shots/02.png`, … and `pxa.json` (the same data for machines, with a schema version, used by Import). An annotation with a drawing carries the drawn screenshot in `shots/NN.png` and the original in `shots/NN-original.png`.

````markdown
## #1 · 📱 mobile · 390px (`base`) · `/dashboard?tab=2`

- **Component:** `ClientCard` ← `ClientList` ← `DashboardPage` (React)
- **Selector:** `[data-testid="client-card"] > div.card-footer`
- **Viewport:** 390×844 · DPR 3 · portrait
- **Screenshot:** ![#1](shots/01.png)

**Note:**

```text
buttons overflowing the card
```

**Relevant CSS:**

```css
display: flex;
width: 420px;
gap: 16px;
padding: 8px;
```
````

With errors attached, the annotation gets a **Console errors** section and the compact markdown gets `⚠ N errors` on the metadata line:

````markdown
**Console errors:**

```text
14:30:05 console.error: TypeError: client is undefined ×3
14:30:08 network: GET http://localhost:3000/api/clients → 404
```
````

## Permissions and privacy

- It only asks for **`activeTab`**, **`scripting`**, **`storage`** and **`alarms`**. PxA reads no site until you click the icon on that tab. `storage` keeps your preferences (theme, sound, mode, language) and the pairing with Claude Code, in the browser itself. `alarms` wakes the background every 30 s so the connection to Claude Code doesn't drop when you leave the tab. Neither shows a warning at install time.
- Nothing leaves your computer. There's no account and no telemetry. The `.zip` downloads directly and the markdown only goes to your clipboard. In Claude MCP mode, annotations only go to `pxa-mcp` running on your machine (`127.0.0.1`), with a pairing token.
- Annotations are saved in the **site's own IndexedDB** (database `pxa-annotator`), in your browser. Since it belongs to the site's origin, the site's JavaScript can read that database: avoid annotating sensitive data on third-party sites. If the browser blocks IndexedDB, PxA goes back to keeping them only in the tab's memory and warns before you leave.
- On pages where extensions can't run (`chrome://`, extension stores, the PDF viewer), the icon shows a **!**.
- **Console errors:** logging starts when you click the icon, not before. It keeps at most 50 errors and, from the network, only method, URL and status, **never** body or headers. The URL loses the query string and fragment, but tokens that are **in the URL path** stay: review the list in the editor before saving. If the page blocks the script (CSP, special page), the annotation goes out without errors.
- **Import** reads the `.zip` in the browser itself, limited to 50 MB per file and 100 MB unzipped.

## How it works

There are three parts, all injected on demand when you click the icon:

- **Background:** turns the mode on and off and takes the tab screenshot (`tabs.captureVisibleTab`). Captures go through a queue because of the browser's rate limit.
- **Annotator** (content script, isolated world): the Shadow DOM UI, the annotation state, context capture, screenshot cropping and export (with [fflate](https://github.com/101arrowz/fflate)).
- **Probe** (main world): reads React (`__reactFiber$…`) and Vue (`__vueParentComponent`, `__vue__`) internals the content script can't see, and answers through `CustomEvent`. If there's no framework or the read fails within 300ms, the annotation goes out without a component. It also wraps `console.error`, `fetch` and `XMLHttpRequest` (always calling whatever was already there, like Sentry) for the error log.

Built with [WXT](https://wxt.dev) and TypeScript, no UI framework.

## Development

```bash
npm run dev              # Chrome with live reload
npm run dev:firefox      # Firefox with live reload
npm test                 # unit tests (Vitest)
npm run test:e2e         # E2E in Chromium with the extension loaded (Playwright)
npm run compile          # type check
npm run check:manifest   # checks the builds only ask for activeTab + scripting + storage + alarms
npm run screenshots      # regenerates the README screenshots (media/)
npm run icons            # regenerates the pixel-art icons
```

Pure logic lives in `lib/`, with tests in `tests/unit/`. The extension lives in `entrypoints/`, and the E2E tests and test pages in `tests/e2e/`. The specs that guided the project (spec, design, tasks and decisions) are in `.specs/`, in Portuguese.

All visible text goes through `defineMessages(en, pt)` (`lib/i18n.ts`): each module declares both languages and reads the text when it builds the UI. Unit and E2E tests run in Portuguese (`tests/unit/setup.ts` and the E2E harness), with `tests/e2e/idioma.spec.ts` covering the English default and live switching.

## Roadmap

- **M1 — Annotation mode** ✅
- **Team and Claude** ✅: presentation, drawing on the screenshot, session import and console errors
- **M2 — Bridge to Claude Code** ✅: Claude MCP mode with [`pxa-mcp`](https://www.npmjs.com/package/pxa-mcp), CSS preview and variants
- **Language** ✅: interface and export in English (default) or Portuguese

## License

[MIT](LICENSE)
