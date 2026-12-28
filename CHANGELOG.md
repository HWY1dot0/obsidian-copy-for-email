# Changelog

## 0.1.5

- Added **Copy selection without enclosing quote** to the command palette in editing and reading view, and to the editor context menu. Useful for drafts saved in blockquotes.
- The existing Copy selection, Copy note and ribbon behavior remains unchanged. Mixed content and nested quotations within a draft retain their structure; literal greater-than signs in code are preserved.
- Fixed stray leading spaces after line breaks in the chat-ready plain-text copy.
- Added automated regression coverage for HTML and plain-text output.

Thanks to [cassus](https://github.com/cassus) for the original idea and contributions in [#2](https://github.com/HWY1dot0/obsidian-copy-for-email/pull/2).
