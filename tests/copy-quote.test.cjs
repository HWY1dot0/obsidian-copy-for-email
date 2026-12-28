const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

// Compile the actual plugin entry point against a small Obsidian API stub.
// Real DOM + actual clipboard flavor serialization, not native Obsidian.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-quote-test-'));
const outfile = path.join(tmp, 'plugin.cjs');
buildSync({
  entryPoints: ['src/main.ts'], bundle: true, platform: 'node', format: 'cjs', outfile,
  alias: { obsidian: path.resolve('tests/obsidian-stub.cjs') },
});
const CopyPlugin = require(outfile).default;
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
const notices = [];
let captured, refresh;
const fakeClipboard = { async write(items) {
  const data = items[0].data;
  captured = { html: await data['text/html'].text(), plain: await data['text/plain'].text() };
}, async writeText(text) { captured = { html: '', plain: text }; }};
before(() => {
  for (const k of ['document','window','Node','Element','HTMLElement','HTMLImageElement','HTMLAnchorElement','HTMLInputElement','HTMLCanvasElement','SVGElement','Range']) {
    globalThis[k] = k === 'window' ? dom.window : dom.window[k];
  }
  HTMLElement.prototype.setCssStyles = function (styles) { Object.assign(this.style, styles); };
  globalThis.activeDocument = document;
  globalThis.activeWindow = window;
  globalThis.getComputedStyle = window.getComputedStyle.bind(window);
  globalThis.notices = notices;
  globalThis.ClipboardItem = class { constructor(data) { this.data = data; } };
  Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: fakeClipboard });
});
after(() => { dom.window.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function editor(value, start = [0,0], finish) {
  const lines = value.split('\n');
  const end = finish ?? [lines.length - 1, lines.at(-1).length];
  const from = { line: start[0], ch: start[1] };
  const to = { line: end[0], ch: end[1] };
  const offset = ({ line, ch }) => lines.slice(0,line).reduce((a,l) => a+l.length+1,0)+ch;
  return { getValue: () => value, getSelection: () => value.slice(offset(from),offset(to)),
    getLine: n => lines[n], getCursor: k => k === 'from' ? from : to, listSelections: () => [{ anchor: from, head: to }] };
}

async function pluginFor(e) {
  captured = undefined;
  notices.length = 0;
  window.getSelection().removeAllRanges();
  document.body.innerHTML = '';
  const file = { path: 'fixture.md', extension: 'md', basename: 'fixture' };
  const view = { editor: e, file };
  const plugin = new CopyPlugin({
    workspace: { getActiveViewOfType: () => view, getActiveFile: () => file, on: (_event, cb) => { refresh = cb; } },
    vault: { cachedRead: async () => e.getValue() },
  });
  await plugin.onload();
  return plugin;
}
async function waitForCopy() {
  for (let i = 0; !captured && i < 150; i++) await new Promise(r => setTimeout(r,10));
  assert.ok(captured, 'No clipboard payload: ' + notices.join(';'));
  return captured;
}
async function copy(e, id = 'copy-selection-without-quote') {
  const plugin = await pluginFor(e);
  assert.ok(plugin.commands[id].checkCallback(false));
  return await waitForCopy();
}
const assertQuote = ({ html, plain }) => { assert.match(html, /<blockquote/); assert.match(plain, /▏/); };
const assertUnquoted = ({ html, plain }) => { assert.doesNotMatch(html, /<blockquote/); assert.doesNotMatch(plain, /▏/); };

test('original command preserves an intentional full quote', async () => {
  assertQuote(await copy(editor('> Dear John,\n>\n> Thanks.'), 'copy-selection'));
});
test('opt-in command flattens a whole draft; keeps bold', async () => {
  const x = await copy(editor('> Dear John,\n>\n> **Thanks.**'));
  assertUnquoted(x);
  assert.match(x.html, /<strong[^>]*>Thanks\.<\/strong>/);
  assert.match(x.plain, /Dear John,[\s\S]*Thanks/);
});
test('mid-line selection in a quote, lazy continuation', async () => {
  const x = await copy(editor('> Dear John,\nThank you.\n> See you.', [0,2]));
  assertUnquoted(x); assert.match(x.plain, /Dear John, Thank you\. See you\./);
});
test('mixed prose and quote preserves quote', async () => {
  assertQuote(await copy(editor('> Quote.\n\nSeparate text.')));
});
test('nested quote enclosing all content is flattened', async () => {
  const x = await copy(editor('> > Nested quote.'));
  assertUnquoted(x); assert.match(x.plain, /Nested quote\./);
});
test('nested quote inside a draft is retained', async () => {
  const x = await copy(editor('> Draft.\n>\n> > Actual quotation.'));
  assert.match(x.html, /<blockquote/); assert.match(x.plain, /Draft\.[\s\S]*▏ Actual quotation\./);
});
test('separate quotes are retained', async () => {
  const x = await copy(editor('> First.\n\n> Second.'));
  assert.equal((x.html.match(/<blockquote/g)||[]).length, 2);
});
test('literal greater-than in partial fenced code stays literal', async () => {
  const x = await copy(editor('```sh\n> output\n```', [1,0], [1,8]));
  assertUnquoted(x); assert.match(x.html, /<pre/); assert.match(x.plain, /> output/);
});
test('unclosed fence last line also remains code', async () => {
  const x = await copy(editor('```sh\n> output', [1,0]));
  assertUnquoted(x); assert.match(x.plain, /> output/);
});
test('code in a quoted draft retains literal greater-than', async () => {
  const x = await copy(editor('> Draft\n>\n> ```sh\n> > output\n> ```'));
  assertUnquoted(x); assert.match(x.html, /<pre/); assert.match(x.plain, /> output/);
});
test('complete callout is not unwrapped', async () => {
  const x = await copy(editor('> [!note]\n> Body'));
  assert.match(x.plain, /※/); assert.match(x.plain, /Body/);
});
test('whole note and ribbon retain existing quote behavior', async () => {
  const e = editor('> Quote.');
  assertQuote(await copy(e, 'copy-note'));
  const plugin = await pluginFor(e);
  plugin.ribbon();
  assertQuote(await waitForCopy());
});
test('right-click menu exposes distinct opt-in action', async () => {
  const e = editor('> Draft.');
  await pluginFor(e);
  const actions = [];
  refresh({ addItem(cb) { const item={ setTitle(title){ this.title=title; return this; },setIcon(){ return this; },onClick(cb){ this.callback=cb;return this; }};cb(item);actions.push(item); } },e,{file:{path:'fixture.md'}});
  assert.equal(actions.length, 2); actions[1].callback();
  assertUnquoted(await waitForCopy());
});
test('plain text hard line break does not add a leading space', async () => {
  const x = await copy(editor('First  \nSecond'), 'copy-selection');
  assert.equal(x.plain, 'First\nSecond\n');
});
async function previewCopy(id) {
  const e = editor('',[0,0],[0,0]);
  const plugin = await pluginFor(e);
  const preview = document.createElement('div');
  preview.className = 'markdown-preview-view';
  preview.innerHTML = '<div><blockquote><p>Dear John</p><p>Thank you</p></blockquote></div>';
  document.body.append(preview);
  const range = document.createRange(); range.selectNodeContents(preview);
  window.getSelection().addRange(range);
  plugin.commands[id].checkCallback(false);
  return waitForCopy();
}
test('reading view default retains quote; new command removes wrapper', async () => {
  assertQuote(await previewCopy('copy-selection'));
  assertUnquoted(await previewCopy('copy-selection-without-quote'));
});
