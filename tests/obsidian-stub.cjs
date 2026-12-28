// Minimal host stub: real plugin commands, copy pipeline and DOM serialization;
// Markdown rendering is markdown-it, not the native Obsidian runtime.
const MarkdownIt = require('markdown-it');
const parser = new MarkdownIt();
class Plugin {
  constructor(app) { this.app = app; this.commands = {}; }
  async loadData() { return {}; }
  addRibbonIcon(_icon, _name, fn) { this.ribbon = fn; }
  addCommand(command) { this.commands[command.id] = command; }
  registerEvent() {}
  addSettingTab() {}
}
class MarkdownView {}
class Component { load() {} unload() {} }
class Notice { constructor(text) { globalThis.notices.push(text); } }
class PluginSettingTab {}
class TFile {}
const MarkdownRenderer = {
  async render(_app, markdown, inner) {
    inner.innerHTML = parser.render(markdown);
    // Simulate Obsidian's callout markup for checking the opt-in DOM transform.
    for (const quote of Array.from(inner.querySelectorAll('blockquote'))) {
      const first = quote.querySelector('p');
      const match = first?.textContent.match(/^\[!([^\]]+)\](.*)/);
      if (!match) continue;
      const callout = document.createElement('div');
      callout.className = 'callout';
      callout.dataset.callout = match[1].toLowerCase();
      const title = document.createElement('div');
      title.className = 'callout-title';
      title.textContent = match[1];
      const body = document.createElement('div');
      body.className = 'callout-content';
      // Separate title and body in this approximation.
      const content = first.textContent.split('\n').slice(1).join('\n');
      if (content) { const p = document.createElement('p'); p.textContent = content; body.append(p); }
      first.remove();
      body.append(...quote.childNodes);
      callout.append(title, body);
      quote.replaceWith(callout);
    }
  },
};
module.exports = { Plugin, MarkdownView, Component, Notice, PluginSettingTab, TFile, MarkdownRenderer, Platform: { isMobile: false }, requestUrl: () => { throw Error('unexpected network'); } };
