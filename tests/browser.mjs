import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.CHAT_OUTLINE_PLAYWRIGHT
  ? pathToFileURL(process.env.CHAT_OUTLINE_PLAYWRIGHT).href : 'playwright');
const profile = await mkdtemp(join(tmpdir(), 'chat-outline-'));
const dist = resolve('dist');
const html = await readFile(new URL('./chatgpt-fixture.html', import.meta.url), 'utf8');
const projectHtml = await readFile(new URL('./chatgpt-project-fixture.html', import.meta.url), 'utf8');
const historyHtml = await readFile(new URL('./chatgpt-history-fixture.html', import.meta.url), 'utf8');
let browser;
try {
  browser = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: process.env.CHAT_OUTLINE_HEADED !== '1',
    executablePath: process.env.CHAT_OUTLINE_CHROMIUM || undefined,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  await browser.route('https://chatgpt.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      contentType: 'text/html',
      body: path === '/g/g-study/c/project' ? projectHtml
        : path === '/g/g-study/c/empty-shell' ? projectHtml.replace('</head>',
          '<style id="pending-layout">[data-turn-key] { display: none }</style></head>')
          .replace('<body>', '<body><div data-chatgpt-conversation-selection-target="empty-shell" style="height:1px"></div>')
        : path === '/c/history-fixture' || path === '/c/history-interrupt' ? historyHtml
        : path === '/c/other' ? html.replace('Explain DBSCAN', 'Other conversation')
        : path === '/c/unknown-layout' ? '<!doctype html><title>Unknown layout</title><main data-thread-find-target="conversation"><div>private synthetic text</div></main>'
        : path === '/' ? '<!doctype html><title>New chat</title><main>Fresh ChatGPT fixture</main>' : html,
    });
  });
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
  const base = worker.url().split('/background/')[0];
  const chat = await browser.newPage();
  await chat.goto('https://chatgpt.com/c/first');
  const panel = await browser.newPage();
  await panel.goto(base + '/sidepanel.html');
  panel.setDefaultTimeout(9000);
  const errors = [];
  panel.on('pageerror', error => errors.push(error.message));
  chat.on('pageerror', error => errors.push(error.message));

  const behavior = await worker.evaluate(() => chrome.sidePanel.getPanelBehavior());
  assert.equal(behavior.openPanelOnActionClick, true);
  const chatTabId = await worker.evaluate(async () =>
    (await chrome.tabs.query({ url: 'https://chatgpt.com/c/first' }))[0].id);
  await panel.evaluate(tabId => {
    const button = document.createElement('button');
    button.textContent = 'Open native panel for fixture';
    button.onclick = () => void chrome.sidePanel.open({ tabId });
    document.body.prepend(button);
  }, chatTabId);
  await chat.bringToFront();
  await panel.getByRole('button', { name: 'Open native panel for fixture' }).click();
  const until = Date.now() + 8000;
  let nativePanel;
  while (!nativePanel && Date.now() < until) {
    [nativePanel] = await worker.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] }));
    if (!nativePanel) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(nativePanel?.documentUrl, base + '/sidepanel.html');
  await panel.getByRole('button', { name: 'Open native panel for fixture' }).evaluate(button => button.remove());

  const prompt = name => panel.getByRole('button', { name, exact: typeof name === 'string' });
  const at = async (chatPage, id) => {
    await chatPage.waitForFunction(id => {
      const message = document.querySelector(`[data-message-id="${id}"]`);
      return message && Math.abs(message.getBoundingClientRect().top) < 7;
    }, id);
  };
  await prompt(/Explain DBSCAN/).waitFor();
  assert.equal(await panel.locator('#turns li').count(), 2);
  await panel.emulateMedia({ colorScheme: 'light' });
  assert.equal(await panel.evaluate(async () =>
    (await document.fonts.load('650 13px Inter')).some(font => font.status === 'loaded')), true);
  await panel.evaluate(() => { window.fixtureThemeRow = document.querySelector('#turns li'); });
  await prompt('Settings').click();
  await panel.getByText('Dark', { exact: true }).click();
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await panel.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(33, 33, 33)');
  assert.ok(await panel.evaluate(() => window.fixtureThemeRow === document.querySelector('#turns li')));
  await panel.waitForFunction(async () => (await chrome.storage.local.get('appearance')).appearance === 'dark');
  await panel.reload();
  await chat.bringToFront();
  await prompt(/Explain DBSCAN/).waitFor();
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await prompt('Settings').click();
  await panel.emulateMedia({ colorScheme: 'dark' });
  await chat.evaluate(() => document.documentElement.classList.add('dark'));
  await panel.getByText('Light', { exact: true }).click();
  assert.equal(await panel.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
  await panel.emulateMedia({ colorScheme: 'light' });
  await panel.getByText('Match ChatGPT', { exact: true }).click();
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await chat.evaluate(() => { document.documentElement.className = 'light'; });
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await chat.evaluate(() => { document.documentElement.className = ''; });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await panel.emulateMedia({ colorScheme: 'light' });
  await panel.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await prompt('Settings').click();
  await panel.getByRole('searchbox').fill('K-means');
  assert.equal(await panel.locator('#turns li').count(), 1);
  await prompt(/K-means numerical/).click();
  await at(chat, 'u2');
  await prompt('Previous').click();
  await at(chat, 'u1');
  await prompt('Show current turn').click();
  assert.equal(await panel.getByRole('searchbox').inputValue(), '');
  await panel.getByRole('searchbox').fill('no fixture message has this string');
  await prompt('Clear filters').click();
  assert.equal(await panel.locator('#turns > li').count(), 2);
  await panel.getByRole('button', { name: 'Answer', exact: true }).first().click();
  await at(chat, 'a1');
  await chat.locator('main').evaluate(main => { main.scrollTop += 0.75 * innerHeight; });
  await panel.waitForFunction(() => document.querySelector('#reading').textContent.includes('Reading turn 1'));
  await chat.locator('[data-message-id="u2"]').evaluate(element => element.scrollIntoView());
  await panel.waitForFunction(() => document.querySelector('#reading').textContent.includes('Reading turn 2'));
  await panel.locator('#next').focus();
  await panel.keyboard.press('Alt+Shift+ArrowUp');
  await at(chat, 'u1');

  await panel.evaluate(() => { window.fixtureFirstRow = document.querySelector('#turns li'); });
  await prompt('Bookmark turn 2').click();
  await panel.locator('[aria-label="Bookmark turn 2"][aria-pressed=true]').waitFor();
  assert.equal(await panel.evaluate(() => window.fixtureFirstRow === document.querySelector('#turns li')), true);
  await panel.getByRole('checkbox', { name: 'Bookmarks only' }).check();
  assert.equal(await panel.locator('#turns li').count(), 1);
  await panel.getByRole('checkbox', { name: 'Bookmarks only' }).uncheck();
  await chat.evaluate(() => history.pushState({}, '', '/c/second'));
  assert.equal(new URL(chat.url()).pathname, '/c/second');
  await prompt(/Explain DBSCAN/).waitFor({ state: 'hidden' });
  await panel.waitForFunction(() => document.querySelector('#coverage').textContent.includes('Waiting for the new conversation'));
  await chat.evaluate(() => {
    const message = document.querySelector('[data-message-id="u1"]');
    message.dataset.messageId = 'u-new';
    message.textContent = 'Second conversation';
    for (const message of document.querySelectorAll('[data-message-id]:not([data-message-id="u-new"])'))
      message.closest('article').remove();
  });
  await prompt(/Second conversation/).waitFor();
  await prompt(/Second conversation/).click();
  await at(chat, 'u-new');
  await chat.locator('main').evaluate(main => main.insertAdjacentHTML('beforeend', '<article><div data-message-author-role="assistant" data-message-id="a-new">Streamed answer</div></article>'));
  await panel.getByRole('button', { name: 'Answer', exact: true }).waitFor();

  const other = await browser.newPage();
  await other.goto('https://chatgpt.com/c/other');
  await other.bringToFront();
  await prompt(/Other conversation/).waitFor();
  assert.equal(await panel.locator('[aria-label="Bookmark turn 2"]').getAttribute('aria-pressed'), 'false');
  await chat.goto('https://chatgpt.com/c/first');
  await chat.bringToFront();
  await panel.locator('[aria-label="Bookmark turn 2"][aria-pressed=true]').waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Transcript', exact: true }).count(), 0);

  await chat.goto('https://chatgpt.com/g/g-study/c/project');
  await panel.getByRole('heading', { name: 'Project conversation fixture' }).waitFor();
  assert.equal(await panel.locator('#coverage').textContent(), '2 turns');
  assert.equal(await panel.locator('#turns li').count(), 2);
  await prompt(/Attachment contents unavailable/).click();
  await chat.waitForFunction(() => Math.abs(document.querySelector('[data-chatgpt-search-unit-key$=":user"]').getBoundingClientRect().top) < 7);
  await prompt('Answer 2').click();
  await chat.waitForFunction(() => Math.abs(document.querySelector('[data-chatgpt-selection-message-id="project-a2"]').getBoundingClientRect().top) < 7);
  await panel.getByText('Sections (12)', { exact: true }).click();
  await panel.locator('.answer-sections[open] .answer-section').last().waitFor();
  assert.equal(await panel.locator('.answer-sections[open] .answer-section').count(), 12);
  await prompt('Question 12: Explain database indexing').click();
  await chat.waitForFunction(() => {
    const question = document.querySelector('#exam-question-12');
    const viewport = document.querySelector('[data-app-action-timeline-scroll]');
    return question && Math.abs(question.getBoundingClientRect().top - viewport.getBoundingClientRect().top) < 7;
  });
  await chat.locator('[data-markdown-text-style="assistant-message"]').first().evaluate(body => {
    body.querySelector('p').firstChild.data = 'The question paper arrived.';
  });
  await panel.getByRole('searchbox').fill('The question paper arrived.');
  await panel.locator('#turns li').first().waitFor();
  assert.equal(await panel.locator('#turns li').count(), 1);
  await panel.getByRole('searchbox').fill('');
  await panel.locator('#next').focus();
  await panel.keyboard.press('/');
  await panel.locator('#filter').fill('q12');
  await panel.getByLabel('Search scope').selectOption('sections');
  assert.equal(await panel.locator('#turns > li').count(), 1);
  await chat.locator('[data-chatgpt-selection-message-id="project-a1"]').evaluate(message => message.scrollIntoView());
  await panel.locator('#filter').press('Enter');
  await chat.waitForFunction(() => Math.abs(document.querySelector('#exam-question-12').getBoundingClientRect().top -
    document.querySelector('[data-app-action-timeline-scroll]').getBoundingClientRect().top) < 7);
  await panel.getByRole('button', { name: 'Question 12: Explain database indexing options' }).click();
  await panel.getByLabel('Note', { exact: true }).fill('Review the B-tree diagram.');
  await panel.getByLabel('Bookmark color').selectOption('teal');
  await panel.getByRole('button', { name: 'Save bookmark' }).click();
  await panel.getByText('Review the B-tree diagram.', { exact: true }).waitFor();
  await panel.getByRole('searchbox').press('Escape');
  await panel.getByLabel('Search scope').selectOption('all');
  await panel.getByRole('checkbox', { name: 'Bookmarks only' }).check();
  await panel.getByText('Review the B-tree diagram.', { exact: true }).waitFor();
  assert.equal(await panel.locator('#turns > li').count(), 1);
  await panel.getByRole('checkbox', { name: 'Bookmarks only' }).uncheck();

  await prompt('Settings').click();
  await panel.getByText('Study library', { exact: true }).click();
  await panel.getByLabel('Collection', { exact: true }).fill('Exam prep');
  await prompt('Save this chat').click();
  await panel.getByText('Chat saved to the study library.').waitFor();
  await prompt('Settings').click();
  await prompt('Turn 2 options').click();
  await prompt('Save as reusable prompt').click();
  await panel.getByText('Prompt saved to the study library.').waitFor();
  await prompt('Close').click();
  await prompt('Settings').click();
  await panel.getByLabel('Browse collection').selectOption('Exam prep');
  await panel.evaluate(() => {
    navigator.clipboard.writeText = async value => { window.copiedFixturePrompt = value; };
  });
  await panel.locator('#saved-prompts').getByRole('button', { name: 'List the repeated questions.', exact: true }).click();
  await panel.getByText('Reusable prompt copied.').waitFor();
  assert.equal(await panel.evaluate(() => window.copiedFixturePrompt), 'List the repeated questions.');
  await panel.evaluate(() => { delete navigator.clipboard.writeText; });
  await panel.getByText('Export conversation', { exact: true }).click();
  await panel.getByLabel('Bookmarked turns only').check();
  const exportRequest = panel.waitForEvent('download');
  await prompt('JSON').click();
  const exported = JSON.parse(await readFile(await (await exportRequest).path(), 'utf8'));
  assert.equal(Object.keys(exported.mapping).length, 3);
  assert.match(exported.mapping['message-2'].message.metadata.chat_outline_sections.at(-1).title, /Question 12/);
  await prompt('Settings').click();
  if (process.env.CHAT_OUTLINE_SCREENSHOT) {
    await panel.setViewportSize({ width: 380, height: 780 });
    await panel.emulateMedia({ colorScheme: 'dark' });
    await panel.evaluate(() => window.scrollTo(0, 0));
    await panel.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await panel.screenshot({ path: process.env.CHAT_OUTLINE_SCREENSHOT });
    await panel.emulateMedia({ colorScheme: 'light' });
    await panel.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await panel.screenshot({ path: process.env.CHAT_OUTLINE_SCREENSHOT.replace(/\.png$/, '-light.png') });
  }
  await chat.goto('https://chatgpt.com/g/g-study/c/empty-shell');
  await prompt('Scan again').waitFor();
  await chat.evaluate(() => document.querySelector('#pending-layout').sheet.deleteRule(0));
  await prompt(/List the repeated questions/).waitFor();
  await prompt('Scan again').waitFor({ state: 'hidden' });
  await chat.goto('https://chatgpt.com/c/unknown-layout');
  await prompt('Open connection log').waitFor();
  await prompt('Open connection log').click();
  await panel.waitForFunction(() => document.querySelector('#connection-events').value.includes('0 candidates, 0 prompts, 0 replies'));
  await prompt('Run connection check').click();
  await panel.waitForFunction(() => {
    const log = document.querySelector('#connection-events').value;
    return log.includes('requested a fresh page scan') &&
      log.lastIndexOf('title received') > log.lastIndexOf('requested a fresh page scan');
  });
  await panel.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('clipboard fixture'); };
  });
  await prompt('Copy connection log').click();
  await panel.getByText('Clipboard unavailable. Copy the selected log text.').waitFor();
  const report = await panel.locator('#connection-events').inputValue();
  assert.match(report, /handshake received/);
  assert.match(report, /jump requested; target top/);
  assert.match(report, /"visibleCandidates": 0/);
  assert.doesNotMatch(report, /private synthetic text|unknown-layout|https:\/\//);
  await panel.evaluate(() => { delete navigator.clipboard.writeText; });
  await prompt('Settings').click();
  await chat.goto('https://chatgpt.com/c/history-interrupt');
  await chat.bringToFront();
  await panel.getByRole('heading', { name: 'Virtualized history fixture' }).waitFor();
  await panel.getByRole('searchbox').fill('Explain database joins');
  await prompt('Cancel').waitFor();
  assert.equal(await prompt('First').isEnabled(), true);
  await chat.waitForFunction(() => !document.querySelector('[data-message-id="a11"]'));
  await prompt('Question 11: Explain database joins').click();
  await panel.getByText('Indexing paused.', { exact: true }).waitFor();
  await prompt('Continue indexing').waitFor();
  await chat.waitForFunction(() => {
    const question = document.querySelector('[data-message-id="a11"] h3');
    return question && Math.abs(question.getBoundingClientRect().top) < 7;
  });
  const interruptedAt = await chat.locator('main').evaluate(main => main.scrollTop);
  await panel.waitForTimeout(1000);
  assert.equal(await chat.locator('main').evaluate(main => main.scrollTop), interruptedAt);
  await panel.getByRole('searchbox').fill('');
  await chat.goto('https://chatgpt.com/c/history-fixture');
  await chat.bringToFront();
  await panel.getByRole('heading', { name: 'Virtualized history fixture' }).waitFor();
  await panel.waitForFunction(() =>
    document.querySelector('#connection-events').value.includes('history scan finished; 48 messages indexed'),
  null, { timeout: 25000 });
  assert.equal(await panel.locator('#turns li').count(), 24);
  await panel.getByLabel('Turns shown').selectOption('10');
  assert.equal(await panel.locator('#turns > li').count(), 10);
  await panel.getByLabel('Turns shown').selectOption('0');
  assert.equal(await chat.locator('main').evaluate(main => main.scrollTop), 3100);
  const scrolls = await chat.evaluate(() => window.fixtureScrolls);
  await other.bringToFront();
  await prompt(/Other conversation/).waitFor();
  await chat.bringToFront();
  await panel.getByText('24 turns', { exact: true }).waitFor();
  await panel.waitForTimeout(1000);
  assert.equal(await chat.evaluate(() => window.fixtureScrolls), scrolls, 'reopening the tab must reuse the history index');
  assert.equal(await prompt('Rebuild outline').isVisible(), false);
  await prompt('First').click();
  await at(chat, 'u1');
  await prompt('Last').click();
  await at(chat, 'u24');
  assert.equal(await chat.locator('[data-message-id="a1"]').count(), 0);
  await panel.getByRole('searchbox').fill('Compare clustering methods');
  await prompt('Question 7: Compare clustering methods').click();
  await chat.waitForFunction(() => {
    const heading = document.querySelector('[data-message-id="a1"] h3');
    return heading && Math.abs(heading.getBoundingClientRect().top) < 7;
  });
  await panel.getByRole('searchbox').fill('');
  await panel.locator('#turns li').first().getByRole('button', { name: 'Answer', exact: true }).click();
  await at(chat, 'a1');
  assert.equal(await panel.locator('#turns li').count(), 24);

  await chat.evaluate(() => window.fixtureSend());
  await prompt(/Question 25/).waitFor();
  assert.equal(await panel.locator('#turns li').count(), 25, 'submitting must retain off-screen indexed turns');
  await chat.evaluate(() => window.fixtureFinishReply());
  await chat.locator('[data-message-id="a25"]').waitFor();
  await prompt('First').click();
  await at(chat, 'u1');
  assert.equal(await panel.locator('#turns li').count(), 25);

  await chat.goto('https://chatgpt.com/');
  await panel.getByText('Open an existing ChatGPT conversation to see its outline.').waitFor();
  await chat.locator('main').evaluate(main => {
    main.innerHTML = '<article><div data-message-author-role="user" data-message-id="first-prompt">A new chat starts</div></article>';
  });
  await prompt(/A new chat starts/).waitFor();
  await chat.evaluate(() => history.pushState({}, '', '/c/just-started'));
  await panel.waitForFunction(() => document.querySelector('#save-chat').disabled === false);
  assert.equal(await panel.locator('#turns li').count(), 1);

  await chat.goto('https://chatgpt.com/c/first');
  await prompt(/Explain DBSCAN/).waitFor();

  const mapping = {
    u1: { parent: null, message: { id: 'u1', author: { role: 'user' }, content: { parts: ['Imported prompt'] } } },
    a1: { parent: 'u1', message: { id: 'a1', author: { role: 'assistant' }, content: { parts: ['Imported answer'] } } },
    alt: { parent: 'u1', message: { id: 'alt', author: { role: 'assistant' }, content: { parts: ['Alternate answer ' + 'x'.repeat(20000)] } } },
  };
  await panel.getByText('Settings', { exact: true }).click();
  await panel.locator('#file').setInputFiles({
    name: 'conversations.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{ title: 'Imported study chat', id: 'first', mapping }])),
  });
  await panel.getByText('Choose a conversation and branch to capture.').waitFor();
  await panel.locator('#branch').selectOption('a1');
  await prompt('Outline').click();
  await prompt(/Imported prompt/).click();
  await at(chat, 'u1');
  await panel.getByRole('button', { name: 'Answer', exact: true }).click();
  await at(chat, 'a1');
  await prompt('Settings').click();
  await panel.locator('#branch').selectOption('alt');
  assert.equal(await panel.getByRole('button', { name: 'Answer', exact: true }).count(), 0);
  await prompt('Continue in new chat').click();
  await panel.locator('#chunks').waitFor();
  assert.match(await panel.locator('#chunk-instructions').textContent(), /3 chunks/);
  await panel.bringToFront();
  await prompt('Copy full summary request').click();
  await panel.getByText('Summary request copied.', { exact: true }).waitFor();
  await panel.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('fixture clipboard failure'); };
  });
  await panel.locator('#brief').fill('Use SPPU style and finish K-means.');
  await prompt('Copy brief & open new chat').click();
  await panel.getByText(/Clipboard access failed/).waitFor();
  assert.match(await panel.locator('#manual-copy').inputValue(), /finish K-means/);
  await panel.evaluate(() => { delete navigator.clipboard.writeText; });
  const fresh = browser.waitForEvent('page');
  await prompt('Copy brief & open new chat').click();
  await (await fresh).waitForURL('https://chatgpt.com/');
  assert.equal(await panel.locator('#brief').inputValue(), 'Use SPPU style and finish K-means.');

  // Simulate a content script from an earlier build replying without a handshake.
  await prompt('Settings').click();
  await panel.locator('#source').selectOption('live');
  await prompt('Outline').click();
  await panel.evaluate(() => {
    window.legacyRequests = 0;
    chrome.tabs.connect = () => ({
      onDisconnect: { addListener() {} },
      onMessage: {
        addListener(receive) {
          queueMicrotask(() => receive({
            type: 'snapshot', route: '/c/first', revision: 1, current: 'old',
            capture: { conversationId: 'first', title: 'Stale snapshot', source: 'live', coverage: '',
              messages: [{ id: 'old', role: 'user', stable: true, text: 'Legacy prompt', order: 0 }] },
          }));
        },
      },
      disconnect() {},
      postMessage() { window.legacyRequests++; },
    });
  });
  await chat.bringToFront();
  await panel.getByText(/Chat Outline versions do not match/).waitFor();
  assert.equal(await panel.locator('#turns li').count(), 0);
  await prompt('Settings').click();
  assert.equal(await prompt('Rebuild outline').isEnabled(), false);
  await prompt('Run connection check').click();
  assert.equal(await panel.evaluate(() => window.legacyRequests), 0);
  assert.match(await panel.locator('#connection-events').inputValue(), /without a compatible handshake/);
  assert.deepEqual(errors, []);
  console.log('Chromium extension fixture passed: local font, themes, row reuse, native panel, Project jumps, virtualized history, navigation during indexing, off-screen sections, bookmarks, connection guards, export, and handoff.');
} finally {
  await browser?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
