# Chat Outline implementation

This handoff describes the v1.6.2 Chrome and Edge extension, its GitHub Pages site, and its distribution process. The extension solves a navigation problem in long ChatGPT conversations. It lets someone find a question, return to its reply or an answer heading, and keep working in the original conversation. A typical workflow is returning to a particular exam question in a chat with dozens of questions and answers.

## Scope and current behavior

- **Outline** shows numbered user prompts with their replies. Users can jump to prompts, replies, detected headings, and numbered questions such as `Q12`. Search covers captured text, with filters for prompts, answers, headings, recent turns, and saved items. The current-turn marker follows scrolling in the chat.
- **History indexing** reads mounted DOM messages first. When the page looks virtualized, it can walk through older content, merge the available messages, and return to the starting point. A clicked outline entry can interrupt indexing. The same conversation retains indexed turns when a new prompt temporarily becomes the only mounted turn.
- **Study library** provides bookmarks, optional notes and colors, local collections of chat links, and reusable prompts. The default neutral theme follows ChatGPT's light or dark appearance. Users can override it in Settings.
- **Import, export, and handoff** are explicit actions. Settings imports a locally selected ChatGPT export JSON and lets the user select a conversation branch. Users can download captured messages as Markdown, JSON, or printable HTML. Handoff formats the selected capture as a summary request, splits long requests into chunks, and lets the user copy a reviewed brief and open a new ChatGPT tab.
- **Scope** is ChatGPT at `https://chatgpt.com`, including ordinary and Project conversation routes. The app works with the rendered page and user-selected export files. It has no backend, separate sign-in, or assistant integration. Use the [README](README.md) for installation and daily use.

## Stack and repository layout

| Path | Responsibility |
|---|---|
| [manifest.json](manifest.json) | Manifest V3, Chrome 116 minimum, toolbar action, native side panel, local storage, clipboard permission, and ChatGPT-only site access. |
| [sidepanel.html](sidepanel.html), [panel.ts](src/outline/panel.ts), [panel.css](src/outline/panel.css) | HTML/CSS and TypeScript for outline, search, study tools, appearance, connection status, import/export, and handoff. No framework is bundled in the active UI. |
| [worker.ts](src/outline/worker.ts) | Sets toolbar action behavior and restricts `chrome.storage.local` access to trusted extension contexts. |
| [model.ts](src/outline/model.ts), [content.ts](src/outline/content.ts) | Shared capture and port types, top-frame connection sessions, debounced capture, route changes, indexing orchestration, and jumps. |
| [chatgpt.ts](src/outline/chatgpt.ts), [history.ts](src/outline/history.ts) | Message and section extraction, virtualized-history walk, in-memory index, and off-screen target recovery. |
| [search.ts](src/outline/search.ts), [navigation.ts](src/outline/navigation.ts), [library.ts](src/outline/library.ts) | Search matching, stable bookmark keys, live jump target matching, and local library records. |
| [export.ts](src/outline/export.ts), [download.ts](src/outline/download.ts), [handoff.ts](src/outline/handoff.ts) | Parse local data exports, format downloadable snapshots, and generate handoff requests. |
| [vite.config.ts](vite.config.ts), [vite.content.config.ts](vite.content.config.ts), [public](public/) | Vite builds the panel and worker, then builds a separate self-contained content script. Static files include icons and the locally bundled Inter font under the SIL Open Font License. |
| [tests](tests/) | Vitest with jsdom for logic and markup fixtures. Optional Playwright runs the packaged extension against synthetic ChatGPT pages in a temporary Chromium profile. |
| [docs](docs/) | GitHub Pages site in static HTML, CSS, and vanilla JavaScript. The interactive example uses sample prompts only. |

Node.js 22 and npm manage the TypeScript/Vite build. `package-lock.json` pins dependencies. The older AI Context Bridge prototype remains in the source tree and accounts for dependencies such as React, Zustand, and `idb`. The Vite entry points select only `src/outline` for distribution. The initial public commit excludes generated archives, build outputs, local editor state, and debug logs. The dormant debug relay uses a generic local label. Never package the repository root as the installable extension.

## Architecture and trust boundaries

```mermaid
flowchart LR
    U[User] --> P[Native side panel]
    W[Extension service worker] --> P
    P <-->|Top-frame Chrome port| C[ChatGPT content script]
    C <-->|DOM read and scroll| G[Open ChatGPT page]
    C <--> I[In-memory history index]
    P <-->|Preferences and saved items| S[Browser extension storage]
    P <-->|Opt-in import and export| F[Local files]
    P -->|Reviewed brief| B[Clipboard]
    H[GitHub Pages landing page] --> R[GitHub Release ZIP]
    R -->|Manual unpacked installation| P
```

The worker configures the native panel and storage access. The side panel looks up the active tab and connects to frame `0` with the `chat-outline` port. `hello` declares protocol `7` and the page kind. `appearance` reports light, dark, or an unknown mode. `snapshot` carries a route, revision, coverage, captured messages, current target, and optional structural counts. `position` updates the highlight without sending another full snapshot. `history`, `scanFailed`, and `jumpResult` report progress and outcomes. Requests include a fresh scan, history start or cancellation, and jumps bound to a route, revision, message ID, and optional section ID. A generation guard drops results from old connections, and the route and revision checks prevent stale jumps. The content script can still accept an indexed target after an ordinary revision change if that ID remains in the current index.

Page content is untrusted. The adapter recognizes expected conversation containers and message role markers, filters hidden and stale conversation elements, and reads text and section labels. The panel inserts captured text as text nodes, and printable HTML export escapes user-controlled fields. The extension uses the signed-in page DOM and keeps capture communication inside the browser extension. The extension has no private ChatGPT API client or telemetry. Connection diagnostics include version, counts, attribute names, timing, and jump outcomes. They omit conversation text, titles, URLs, and message IDs.

The history index is scoped to the current conversation in one tab document. It survives panel reconnections and tab switches while that document remains mounted, and resets on a different conversation, full tab reload, or tab closure. Storage keys include `appearance`, `bookmark:` records, and `study:` records. Bookmark details and explicitly saved reusable prompts can contain text. Imported chats and brief drafts live in panel memory. Downloads stay in the browser's chosen download location. The handoff copies only what the user selects and leaves the new chat ready for the user to paste and send.

## Capture and jump sequence

```mermaid
sequenceDiagram
    actor User
    participant Panel as Side panel
    participant Content as Content script
    participant Page as ChatGPT DOM
    User->>Panel: Open Chat Outline
    Panel->>Content: Connect to active tab frame 0
    Content-->>Panel: hello and appearance
    Content->>Page: Locate active conversation and read mounted messages
    Content-->>Panel: Snapshot with route and revision
    opt Older turns look virtualized
        Content->>Page: Walk scroll windows and merge messages
        Content-->>Panel: History progress
    end
    User->>Panel: Select a prompt, reply, or section
    Panel->>Content: Jump with route, revision, and target ID
    opt Target is outside the mounted window
        Content->>Page: Seek near indexed scroll offset and wait for target
    end
    Content->>Page: Scroll the target into view
    Content-->>Panel: Jump result and reading position
```

`ChatGPTAdapter` uses stable message IDs when present and temporary DOM identity for early placeholders. It caches rendered text for unchanged nodes. The content session listens for route, structural, text, scroll, and appearance changes while at least one panel is connected. Relevant mutations coalesce before a scan. When a chat is initially empty, up to three delayed checks retry the scan. Visible windows are merged into `HistoryIndex` in message order and store scroll offsets to support off-screen jumps. A history walk uses overlapping windows, stops after bounded work, and can be cancelled by user input or a jump. The panel reuses unchanged row nodes and rebuilds the normalized text cache only as needed.

For a local export, `export.ts` validates the conversation mapping and follows parent links for the selected branch. Imported navigation requires matching IDs and the same live conversation. `download.ts` writes the selected capture with coverage information. `handoff.ts` splits large requests at message boundaries where practical and can build a merge request from the resulting partial summaries. The original chat stays the source of truth.

## Design decisions and trade-offs

| Decision | Rationale and trade-off |
|---|---|
| Native side panel alongside the original chat | Keeps the outline visible while the user reads or chats. Requires Chromium's side panel API. |
| DOM extraction plus optional local data export | Runs with the user's open browser session and avoids a server or a private API integration. ChatGPT markup and virtualization can change, so fixture coverage and live browser checks serve different purposes. |
| Single in-memory history index per tab document | Keeps most jumps fast and avoids durable copies of captured conversation history. Reloading the chat requires indexing again. Probe coverage is limited to what the page makes available. |
| Explicit bookmarks and library storage | Retains things the user chooses to save. Message IDs and routes must remain valid to jump from a saved item. |
| Static GitHub Pages site in `main:/docs` | One repository can host source and the site, with no frontend build or server to maintain. Relative page assets work under the `/Chat-Outline/` subpath. The download uses GitHub Releases so visitors get an installable build rather than the automatic source archive. |

## Regressions and diagnosis

| Symptom and evidence | Cause, change, and verification |
|---|---|
| Edge displayed a correct chat title and zero prompts. Synthetic fixtures reproduced unsupported message markup and a separate case where a labeled wrapper was empty beside the populated timeline. The original signed-in page DOM was unavailable. | The adapter gained additional message selectors and prioritizes populated roots for the active chat. v1.6.1 added bounded empty retries, **Scan again**, and **Clear filters**. The browser fixture holds the timeline hidden and checks that it is recovered after a style-only reveal. See [chatgpt.ts](src/outline/chatgpt.ts), [content.ts](src/outline/content.ts), and [browser.mjs](tests/browser.mjs). |
| The outline changed as scrolling unloaded off-screen messages. Reproduced with a fixture that renders only the turns near the viewport. | Live mounted content was previously treated as the entire conversation. The extension now identifies likely virtualization, walks overlapping windows, and can jump back to an unloaded message. The fixture checks 24 turns, restored scroll position, and a jump to an off-screen answer section. See [history fixture](tests/chatgpt-history-fixture.html). |
| Sending a prompt collapsed the outline from 24 indexed turns to one in the Chromium fixture. | The merge treated a window with no shared IDs as an incompatible index when the page mounted the new turn on its own. v1.6.2 retains the older index, adds the newer window when it can place it beyond the indexed tail, and reconciles the streaming reply's final ID when the shared prompt anchors it. The browser fixture checks 25 turns and a jump back to the first one. It also covers the first prompt surviving the transition from the ChatGPT home route to a new conversation. Unit tests cover reply omission and ID replacement. See [history.ts](src/outline/history.ts), [outline.test.ts](tests/outline.test.ts), and [browser.mjs](tests/browser.mjs). |
| An earlier Edge report showed an old panel version with incomplete connection fields. | Version checks now happen during the port handshake. On a mismatch, reload the extension and refresh the ChatGPT tab so both scripts use the same protocol. The browser fixture simulates an old content script replying without a compatible handshake and checks that the panel rejects it. |

To diagnose a signed-in blank panel or failed jump, open **Settings → Connection log → Run connection check**. Start by checking the loaded version and whether the handshake completed, then use candidate and role counts to distinguish delayed mounting, visibility, and unrecognized layout. Use **Clear filters** when a filter hides captured turns. A jump to an indexed message may still fail if ChatGPT never remounts that target.

## Development and releases

Run `npm ci`, `npm test`, and `npm run build` from the repository root. In PowerShell, use `npm.cmd` for these commands if the npm script shim is blocked. The generated `dist/manifest.json` is the unpacked entry point. See the [README tests section](README.md#tests) to install Playwright and Chromium for `npm run test:browser`. Fixture-only environment overrides include `CHAT_OUTLINE_PLAYWRIGHT` for a local Playwright module path, `CHAT_OUTLINE_CHROMIUM` for a browser executable, `CHAT_OUTLINE_HEADED=1` for visible Chromium, and `CHAT_OUTLINE_SCREENSHOT` for capture output.

To preview the landing page, serve `docs/` as a static directory or open `docs/index.html`. GitHub Pages publishes from the `/docs` folder on `main`, with `.nojekyll` for static content. Use the [GitHub Pages publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) to check source and deployment status.

For a release, keep `manifest.json`, `package.json`, and `package-lock.json` versions aligned. Run the unit tests, production build, and browser fixture. Create `chat-outline.zip` from the contents of `dist/`, with `manifest.json` at the archive root. Check that the manifest-declared entry points and icons are present after extraction. Push the commit, tag it with the manifest version prefixed by `v`, and attach `chat-outline.zip` to the matching GitHub Release. Keep the asset name constant and mark public stable releases as latest so the site's download link continues to work. Publish installation steps, behavior, and known limits in the release description. [GitHub CLI release reference](https://cli.github.com/manual/gh_release_create).

## Verification and open checks

- The v1.6.2 implementation passed 18 Vitest tests, a production build, and the Chromium extension fixture. The fixture covers native panel creation, theme changes, route isolation, virtualized history and jumps, a new streamed message, bookmarks, export, and handoff. These are synthetic ChatGPT pages.
- Release preparation verified that all 12 files in `chat-outline.zip` match the production build byte for byte. It checked the archive-root manifest and every manifest-declared script, panel, and icon.
- The local Pages preview passed at widths of 1365, 390, and 320 pixels. Checks covered relative assets under `/Chat-Outline/`, mouse and keyboard interaction in the demo, the installation anchor, the FAQ, and the release download URL.
- The signed-in Chrome and Edge smoke checks are listed in the [README](README.md#signed-in-smoke-test). Real account-specific markup and large real export files remain outside synthetic coverage. There is no store listing or automatic update channel in this GitHub release process.
