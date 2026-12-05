# Bundled browser libraries

These files are copies of open-source libraries, bundled so the chat page works
without an internet connection and without running `npm install`.

| File | Library | Version | License |
|---|---|---|---|
| `marked.js` | [marked](https://github.com/markedjs/marked) | 18.4.0 | MIT (`LICENSE-marked.txt`) |
| `purify.js` | [DOMPurify](https://github.com/cure53/DOMPurify) | 3.5.1 | Apache-2.0 or MPL-2.0 (`LICENSE-dompurify.txt`) |
| `highlight.js`, `hljs-dark.css` | [highlight.js](https://github.com/highlightjs/highlight.js) | 11.12.0 | BSD-3-Clause (`LICENSE-highlightjs.txt`) |

To update them, run `npm install --ignore-scripts && npm run vendor` in `llm-chat/`
and update the versions in this table.
