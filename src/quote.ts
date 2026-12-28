import type { Editor } from 'obsidian';
import MarkdownIt from 'markdown-it';

// Parse source block boundaries, not the rendered content. Obsidian's own
// renderer still produces all rich text, embeds, callouts and math.
const parser = new MarkdownIt();
const QUOTE_PREFIX = /^(?: {0,3}> ?)+/;

export interface PreparedSelection {
  markdown: string;
  unwrap: boolean;
}

/** Preserve source context for the explicit unquote command only. */
export function prepareUnquotedSelection(editor: Editor): PreparedSelection {
  const markdown = editor.getSelection();
  const unchanged = { markdown, unwrap: false };
  if (!markdown.trim() || editor.listSelections().length !== 1) return unchanged;
  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  // End at the beginning of the next line is not part of that line.
  const last = to.ch === 0 && to.line > from.line ? to.line - 1 : to.line;
  const tokens = parser.parse(editor.getValue(), {});
  const contains = (map: [number, number] | null) =>
    map !== null && map[0] <= from.line && last < map[1];
  const quotes = tokens.filter(t => t.type === 'blockquote_open' && contains(t.map));

  // A literal ">" selected from within a code fence is not a quote.
  // Render the selected code in a fresh fence so it stays literal even when
  // the original opening/closing markers are outside the selection.
  const code = tokens.find(t => (t.type === 'fence' || t.type === 'code_block') && contains(t.map));
  // A fence may be unclosed, in which case its last mapped line is code too.
  const closing = code?.type === 'fence' && code.map
    ? editor.getLine(code.map[1] - 1).replace(QUOTE_PREFIX, '').trim()
    : '';
  const closed = code?.type === 'fence' && code.map &&
    code.map[1] > code.map[0] + 1 &&
    closing.length >= code.markup.length &&
    closing.split('').every(c => c === code.markup[0]);
  if (code?.map && (code.type === 'code_block' ||
      (from.line > code.map[0] && last < code.map[1] - (closed ? 1 : 0)))) {
    const lines: string[] = [];
    for (let n = from.line; n <= last; n++) {
      const line = editor.getLine(n);
      let prefix = 0;
      // Remove only the actual enclosing quote prefixes, never a code >.
      for (const _ of quotes) {
        const mark = /^ {0,3}> ?/.exec(line.slice(prefix));
        if (!mark) break;
        prefix += mark[0].length;
      }
      const start = Math.max(prefix, n === from.line ? from.ch : 0);
      const end = n === to.line ? to.ch : line.length;
      lines.push(line.slice(start, end));
    }
    const selected = lines.join('\n');
    let fenceLength = 3;
    for (const match of selected.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, match[0].length + 1);
    const fence = '`'.repeat(fenceLength);
    return { markdown: fence + '\n' + selected + '\n' + fence, unwrap: false };
  }

  if (!quotes.length) return unchanged;
  // A partial first line may start behind its quote prefix. Restore only the
  // omitted syntax; let the markdown renderer handle lazy continuation lines,
  // nested blocks and fenced code instead of stripping > from each line.
  const first = editor.getLine(from.line);
  const prefix = QUOTE_PREFIX.exec(first)?.[0];
  const restored = prefix !== undefined
    ? prefix.slice(0, Math.min(from.ch, prefix.length))
    : '> '.repeat(quotes.length);
  return { markdown: restored + markdown, unwrap: true };
}

/** Unwrap only quotes that enclose the entire rendered selection.
 * Leave mixed content, callouts, and literal code alone.
 */
export function unwrapEnclosingQuote(root: HTMLElement): void {
  let el: Element = root;
  for (;;) {
    const content = Array.from(el.childNodes).filter(hasContent);
    if (content.length !== 1 || !isElement(content[0])) return;
    const only = content[0];
    const tag = only.tagName.toLowerCase();
    if (tag === 'blockquote') {
      only.replaceWith(...Array.from(only.childNodes));
      // Re-evaluate the same parent, preserving any Obsidian wrapper divs.
    } else if (tag === 'div' && !only.classList.contains('callout')) {
      el = only;
    } else {
      return;
    }
  }
}

// Not instanceof: nodes from a pop-out window have that window's own Element.
function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE;
}

function hasContent(node: Node): boolean {
  if (node.textContent?.trim()) return true;
  if (!isElement(node)) return false;
  const media = 'img, svg, canvas, video, audio, iframe, input, hr, mjx-container';
  return node.matches(media) || node.querySelector(media) !== null;
}
