import { Editor } from 'obsidian';

// Text picked from inside a quote is wanted for itself, so the quote level(s)
// that enclose the whole selection are dropped. Quotes that are only part of
// the selection, and callouts selected with their title line, stay as they are.

const QUOTE_MARK = /^ {0,3}> ?/;
const CALLOUT_TITLE = /^ {0,3}> ?\[![^\]]+\]/;

/** The editor's selection as markdown, without the quote marks around all of it. */
export function selectionWithoutEnclosingQuote(editor: Editor): string {
  const selection = editor.getSelection();
  if (editor.listSelections().length !== 1) return selection;

  const from = editor.getCursor('from');
  const to = editor.getCursor('to');
  // Whole lines, because the selection may start behind the first quote mark.
  const lines: { text: string; start: number; end: number }[] = [];
  for (let n = from.line; n <= to.line; n++) {
    const text = editor.getLine(n);
    lines.push({
      text,
      start: n === from.line ? from.ch : 0,
      end: n === to.line ? to.ch : text.length,
    });
  }

  // Lines at either end that add no text (e.g. the cursor at the start of the
  // line below the quote) don't decide whether the selection is inside it.
  const isEmpty = (l: { text: string; start: number; end: number }): boolean =>
    !l.text.slice(l.start, l.end).trim();
  while (lines.length > 0 && isEmpty(lines[0])) lines.shift();
  while (lines.length > 0 && isEmpty(lines[lines.length - 1])) lines.pop();
  if (lines.length === 0) return selection;

  let stripped = false;
  while (
    lines.every((l) => QUOTE_MARK.test(l.text)) &&
    !CALLOUT_TITLE.test(lines[0].text)
  ) {
    for (const l of lines) {
      const mark = QUOTE_MARK.exec(l.text)?.[0].length ?? 0;
      l.text = l.text.slice(mark);
      l.start = Math.max(0, l.start - mark);
      l.end = Math.max(0, l.end - mark);
    }
    stripped = true;
  }
  if (!stripped) return selection;
  return lines.map((l) => l.text.slice(l.start, l.end)).join('\n');
}

/** Same for a rendered selection: unwrap quotes that hold all of its content. */
export function unwrapEnclosingQuote(root: HTMLElement): void {
  let el: Element = root;
  for (;;) {
    const content = Array.from(el.childNodes).filter(hasContent);
    if (content.length !== 1 || !isElement(content[0])) return;
    const only: Element = content[0];
    const tag = only.tagName.toLowerCase();
    if (tag === 'blockquote') {
      root.replaceChildren(...Array.from(only.childNodes));
      el = root;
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
