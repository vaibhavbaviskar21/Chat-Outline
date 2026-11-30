# Chat Outline

Chat Outline is a Chrome Manifest V3 extension for navigating ChatGPT conversations and preparing a handoff for a new chat. It runs in the browser's native side panel and supports Chrome and Microsoft Edge.

[Website and installation guide](https://vaibhavbaviskar21.github.io/Chat-Outline/) · [Download ZIP](https://github.com/vaibhavbaviskar21/Chat-Outline/releases/latest/download/chat-outline.zip) · [Release notes](https://github.com/vaibhavbaviskar21/Chat-Outline/releases/latest) · [Implementation handoff](PROJECT_IMPLEMENTATION.md)

## Install from GitHub Releases

1. Download `chat-outline.zip` and extract it to a folder you can keep.
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, and select **Load unpacked**.
3. Select the extracted folder containing `manifest.json`. Open a conversation at `chatgpt.com`, refresh the tab if it was already open, and click **Chat Outline** from the browser's Extensions menu.

For updates, extract the new ZIP over the same unpacked install directory, select **Reload** on the extension card, and refresh your ChatGPT tab. Keep the same directory path to retain the existing unpacked extension identity and local settings.

## Build from source

Use Node.js 22 LTS, npm, and Chrome 116 or later. From the project folder, run:

```powershell
npm.cmd ci
npm.cmd run build
```

On macOS or Linux, use `npm` in place of `npm.cmd`.

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** and select **Load unpacked**.
3. Select the project's **dist** directory.
4. Open a signed-in conversation at `https://chatgpt.com`. If it was open during installation or an extension reload, reload that tab once.
5. Open Chrome's Extensions menu and select **Chat Outline**. Pin it there to open the native side panel from the toolbar.

After rebuilding, click **Reload** on the Chat Outline card in `chrome://extensions`, then reload the existing ChatGPT tab. If Chrome is limiting site access, allow Chat Outline to run on `chatgpt.com`.

In Microsoft Edge, use `edge://extensions` for the same reload steps. **Settings** shows the loaded extension version and connection log. If an open conversation shows no prompts or a jump doesn't work, open **Connection log**, choose **Run connection check**, then select **Copy connection log**. The log shows the tab handshake, detected prompt and reply counts, and the outcome of jumps. It contains no conversation text, titles, URLs, or message IDs.

Under **Settings → Appearance**, **Match ChatGPT** follows the active ChatGPT tab's light or dark mode and uses your device preference when the page does not expose a mode. Choose **Light** or **Dark** to override it. The panel uses neutral colors in both modes and ships the [Inter font](https://fonts.google.com/specimen/Inter) locally with its SIL Open Font License.

If the log shows an older version than the packaged manifest, check the unpacked folder on the extension card. Load this workspace's `dist` and disable any older duplicate. Refresh ChatGPT after reloading the extension so the page and panel start with the same protocol.

## Navigate a conversation

- Open the panel to see the currently available turns. When the page indicates that some history may be unmounted, the extension starts indexing automatically after a brief pause and restores your place on completion. It reuses the index when you return to the tab or reopen the panel. Use **Cancel** to stop, or **Settings → Rebuild outline** to scan again.
- Keep the panel open while you chat. Previously indexed turns stay in the outline when ChatGPT mounts a new turn on its own, and the reply updates as it streams.
- In **Outline**, select a numbered prompt to jump to it. **Answer** jumps to the first available reply. Additional reply buttons jump to their own messages.
- Prompt, answer, and section links stay usable during indexing. Selecting one pauses the scan and jumps to your selection. Use **Settings → Rebuild outline** when you are ready to finish indexing.
- For a reply that contains multiple exam questions or topics, open **Sections** under the turn. Select a heading or numbered question to jump straight to that part of the reply, even after ChatGPT has unloaded it. Search opens matching section links. Plain paragraphs without a heading or question marker still use the **Answer** jump.
- **First**, **Previous**, **Next**, and **Last** use the full captured conversation. With focus in Outline and outside a text field or selector, use **Alt+Shift+Up** and **Alt+Shift+Down** for Previous and Next.
- The highlighted row and reading label follow manual scrolling. **Show current turn** scrolls the panel to that row and clears filters if they hide it.
- **Bookmark** stores a turn's conversation and prompt IDs in Chrome local storage. Use **Saved** to filter to bookmarked turns. If ChatGPT unloads an indexed turn, a jump first scrolls near its recorded position and waits for it to mount again. Temporary IDs only follow the DOM elements that supplied them.
- The panel follows the active tab and conversation. Use **Refresh / reconnect** if access changes or results appear stale.

## Study tools

- Search **All content**, **Questions & headings**, **Prompts**, or **Answers**. Type **Q12** to match a heading such as “Question 12”. Press **/** to focus search, **↑/↓** to move between results, **Enter** to jump from the search field, and **Esc** to clear a search. Answer text matches include an excerpt and jump to the reply.
- Use the star for a quick turn bookmark. Open a prompt, answer, or section’s **…** menu to add a label, color, and note. **Saved** shows turns with any bookmark, and saved sections can be opened directly.
- Use **Latest 10**, **Latest 25**, or **Latest 50** to narrow the outline. **Current** reveals the reading position even when filters hide it. **Continue indexing** is available when a history scan pauses or finds gaps.
- Under **Settings → Study library**, save conversations to a named collection. Save a reusable prompt from its **…** menu and click it in the library to copy it. The library and bookmark notes use local extension storage.
- Under **Settings → Export conversation**, download Markdown, printable HTML, or JSON from the current capture, optionally limited to bookmarked turns. Open the HTML file and use the browser’s **Save as PDF** print destination. Exports carry the capture’s coverage, which may be partial. Exported JSON can be selected in the existing local import control.

### Competitor features reviewed

| Extension | Features reviewed | Chat Outline implementation |
| --- | --- | --- |
| [OutlineSave](https://chromewebstore.google.com/detail/chatgpt-outline-search-ex/opbngifmlnoahbhjhgmngkggedlofddj) | Two-level outline, heading bookmarks and notes, filtered export | Numbered-question search, turn/reply/section bookmarks with labels, colors, and notes, bookmarked-turn downloads |
| [Scroll](https://chromewebstore.google.com/detail/scroll/mpcklmodkihbiblhffoganikkdfoaphe) | Jump to prompts, replies, and headings, keyboard input, copy | Native panel with search shortcuts, direct jump controls, text copying from item options |
| [LunaTOC](https://chromewebstore.google.com/detail/chatgpt-table-of-contents/ibfdglfgljonajofiiaonlimoiolkcpa) | Virtualized histories, custom labels, reusable prompts | Existing history index with jump priority, bookmark labels, local prompt library |
| [Long Conversation Toolkit](https://chromewebstore.google.com/detail/chatgpt-long-conversation/heeioiefmkfoajlaahfbicganjplkfae) | Navigation, bookmarks, and a view limited to recent turns | Recent-turn filters in the outline and controls for full-history indexing |
| [Speed Booster Toolkit](https://chromewebstore.google.com/detail/speed-booster-toolkit-for/finipiejpmpccemiedioehhpgcafnndo) | Full-chat search, folders, downloads, history controls | Capture-wide search with excerpts, local collections, and export in Settings |

## Continue in a new chat

1. Open **Handoff** and check the listed message count and coverage. Select **Use latest capture** after loading more history if you already opened Handoff.
2. Select **Copy summary request** and paste it into a separate ChatGPT chat. For a long conversation, expand **Split a long transcript into requests**. Send each numbered chunk manually, keep its summaries in order, then paste them under the merge request in a separate chat.
3. Paste the resulting brief into the **Handoff brief** editor and revise it, or write your brief directly. Select **Copy brief & open new chat**, then paste and send it yourself. **Save brief** downloads the edited brief as a text file.

Local export import lives under **Settings**. Choose the conversations JSON from your extracted ChatGPT data export and select a conversation. The extension uses the active branch when available and asks you to choose when multiple branches are possible. [OpenAI's export instructions](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data).

## Architecture

| Component | Responsibility |
| --- | --- |
| `manifest.json` and `src/outline/worker.ts` | Register the native side panel, site-scoped content script, toolbar behavior, and trusted bookmark storage. |
| `sidepanel.html` and `src/outline/panel.ts` | Render Outline, Handoff, Settings, and Connection log with plain HTML, CSS, and TypeScript. Connect to the active tab and render text safely. |
| `src/outline/model.ts` and `src/outline/content.ts` | Define the Chrome port messages and coordinate route changes, debounced capture, current position, history scanning, and jumps. |
| `src/outline/chatgpt.ts` and `src/outline/history.ts` | Find and serialize mounted messages. Merge overlapping windows in order, retain indexed turns in memory, and bring an off-screen target back into the DOM when needed. |
| `src/outline/navigation.ts`, `search.ts`, and `library.ts` | Resolve message jumps, match question numbers, and define local bookmark and library records. |
| `src/outline/export.ts`, `download.ts`, and `handoff.ts` | Parse locally exported branches, serialize downloads, and generate manual handoff requests. |

The Vite build packages the side panel, worker, and standalone content script into `dist`. The older AI Context Bridge prototype remains outside those entry points. Each tab uses one capture session across all connected panels. The content script attaches observers only while a panel is connected, batches page changes, and reuses captured text for unchanged nodes. It keeps one in-memory history index for the tab's current conversation across panel reconnects. Closing or reloading the chat tab clears the cache. Conversation changes replace the index.

The panel keeps a message-to-turn lookup and only updates the previous and next highlight rows as you scroll. Outline refreshes reuse unchanged rows. Collapsed sections build their controls on first expansion, and search builds its normalized text cache when you start filtering. Theme changes use CSS variables and don't rebuild the outline.

## Build and troubleshooting notes

- **Initial build.** The first version connected a native side panel to a page adapter, then added turn navigation, stable bookmarks, local export import, manual handoff, and synthetic Chromium tests. The signed-in page markup was still an open check.
- **Edge connected but showed zero prompts.** The correct title established that the content script could answer. Synthetic regressions reproduced two ways extraction could still be empty: a newer message layout and an empty wrapper taking precedence over the populated timeline. The adapter gained newer selectors and candidate-aware root selection. Version 1.0.3 added a handshake, selector counts, scan status, and jump results. The user confirmed the outline then appeared in their Edge conversation. The live DOM was unavailable for direct inspection, so the exact cause in that tab remains unconfirmed.
- **The outline changed as the page scrolled.** ChatGPT can unmount older turns outside the viewport. The previous panel replaced its data with each mounted window. The full-chat scan now walks that history in overlapping steps, indexes each window, and returns to the original position. The Chromium history fixture mounts only nearby turns and verifies full indexing plus jumps back to previously unmounted turns.
- **Panel cleanup.** The standalone Transcript view was removed and export import moved under Settings. Handoff still uses captured text internally when building a summary request.
- **Mixed installation.** An Edge report labeled v1.0.0 contained prompt and reply counts but no handshake or candidate counts. The panel had interpreted missing fields as zero. The current panel requires a compatible handshake before accepting page results or requesting history and displays reload instructions when versions differ.
- **Repeated scans.** Earlier builds required a button and kept the results only while one panel connection was open. The page now indexes likely virtualized history automatically and shares the cached result across connections until the chat changes. The panel keeps optional tools in Settings.
- **Connected with an empty outline.** Version 1.6.1 fixes a reproduced layout where the container labeled with the current chat ID was empty while visible messages lived beside it. Capture checks the populated timeline and excludes explicitly identified previous conversations. It retries an empty scan briefly as the chat mounts. Use **Scan again** beside the connection log when the page has finished loading, or **Clear filters** if the captured turns are filtered out.
- **Sending a prompt collapsed the outline.** The Chromium fixture reproduced a drop from 24 indexed turns to one when the page replaced the visible window with the new prompt and streaming reply. Version 1.6.2 keeps the index through that redraw, appends the next turn, and reconciles the reply when its final ID arrives. The first prompt also stays visible when a new chat gets its conversation URL.

## Permissions and data

- **ChatGPT site access** loads the content script on `https://chatgpt.com/*` and lets the panel identify the active ChatGPT tab by URL. Chrome grants temporary `activeTab` access when the user executes an extension action, a registered context menu command, a registered keyboard command, or an omnibox suggestion. Merely switching tabs or clicking a panel control does not grant that access. The single-site permission lets the open panel follow the active ChatGPT tab without a toolbar click for each tab. [Chrome activeTab documentation](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
- **Side panel** opens the native panel from the toolbar action. The panel uses a Chrome runtime port to exchange snapshots, reading positions, and jump requests with the active tab's top-frame content script. [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel). [Chrome extension messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging).
- **Storage** holds preferences, bookmark details, and explicitly saved conversation links and reusable prompts. History indexes, imported chats, and draft briefs are held in memory. Downloads are written to files through the browser.
- **Clipboard write** enables copy buttons. The extension processes data locally and makes no external network requests. **Copy brief & open new chat** navigates to ChatGPT after copying. Sending any content is a separate user action.

## Coverage and limitations

- While indexing, the outline retains the turns it has already captured. A completed scan covers the start-to-end ranges ChatGPT exposed during the walk. The scan is bounded and reports detected gaps. If overlapping IDs reveal an incompatible conversation branch, the visible branch becomes the starting point for a new index.
- The adapter uses ChatGPT's rendered markup. Site changes can affect detection, exact formatting, or scroll offsets. Bookmarks require stable conversation and message IDs. Imported jumps require the same conversation ID and known matching message and section IDs in the live capture.
- Import supports JSON with the ChatGPT conversation mapping and parent links, including a single conversation object or an array. Choose a JSON file individually if the export was split into multiple files. ZIP files, rendered HTML, attachments, and arbitrary JSON schemas are outside this parser's scope. Missing branch nodes and unsupported message parts are flagged. Import was verified with synthetic mapping exports, since a real export sample was unavailable.
- A chunk target is 18,000 transcript characters plus instructions and labels. The split preserves message boundaries when possible and labels continuations of oversized messages. Context limits vary by model and chat history.

## Tests

```powershell
npm.cmd test
npm.cmd run build
```

To run the optional end-to-end Chromium fixture, install its separate test runner and browser, then run it against the built `dist`:

```powershell
npm.cmd install --no-save --package-lock=false playwright@1.59.1
npx.cmd playwright install chromium
npm.cmd run test:browser
```

The fixture runs in a temporary Chromium profile with synthetic pages served at intercepted ChatGPT URLs. It exercises the built extension, including the native side-panel context and the toolbar's configured behavior. See the checklist below for the physical toolbar click and signed-in smoke test.

## Signed-in smoke test

1. Open a long, signed-in ChatGPT conversation and click the pinned **Chat Outline** toolbar icon. Verify that the native panel shows the correct title, count, and first two prompts.
2. Jump to an old question and its **Answer**. Scroll midway through a long answer and verify its turn stays highlighted. Use **Next**, **Previous**, and **Show current turn**. Filter out some turns and verify the global navigation still reaches them.
3. Bookmark a prompt. Switch to a different conversation in the same tab, then to another ChatGPT tab. Verify the titles, prompts, and jump targets follow the active conversation. Return to the original chat and confirm the bookmark remains.
4. From the middle of a long thread, open the panel and wait for indexing. Verify it retains early and late turns, restores your place, and can jump off-screen. Close and reopen the panel and confirm the outline is available immediately. If you have an export, import it under **Settings** and verify branch selection.
5. In **Continue in new chat**, copy a summary request. Paste it into a separate chat, generate a brief, and paste the result into the editor. Select **Copy brief & open new chat** and verify that an empty chat opens and the reviewed brief can be pasted there. If the transcript is split, check the first and last chunk labels and the merge request.
