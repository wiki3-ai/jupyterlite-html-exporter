/**
 * The stylesheet for a rendered notebook.
 *
 * Kept as a module so that other frontends (for example an index page for a
 * published site) can use exactly the same styles as a rendered notebook.
 */
export const PAGE_STYLE = `
/* Shiki is asked for two themes, so every token carries both colours in
   custom properties and the scheme decides which one wins. Without these
   rules the code blocks are unstyled, because the light colours are applied
   inline while the dark ones are only ever declared as variables. */
@media (prefers-color-scheme: dark) {
  .shiki,
  .shiki span {
    color: var(--shiki-dark) !important;
    background-color: var(--shiki-dark-bg) !important;
    font-style: var(--shiki-dark-font-style) !important;
    font-weight: var(--shiki-dark-font-weight) !important;
    text-decoration: var(--shiki-dark-text-decoration) !important;
  }
}

.shiki,
.cell-markdown pre {
  margin: 0;
  padding: 0.6em 0.8em;
  overflow-x: auto;
  border-radius: 4px;
  font-family: var(--mono-font-family);
  font-size: 0.9em;
  line-height: 1.45;
  tab-size: 4;
}

.shiki code,
.cell-markdown pre code {
  font-family: inherit;
  font-size: inherit;
  background: none;
  padding: 0;
}

.cell {
  display: grid;
  grid-column: left / right;
  min-width: 0;
}

/* Markdown cells are a document in their own right, so they need the
   typography that a notebook normally inherits from the editor theme. */
.cell-markdown {
  min-width: 0;
  overflow-wrap: break-word;
}

.cell-markdown > :first-child {
  margin-top: 0;
}

.cell-markdown > :last-child {
  margin-bottom: 0;
}

.cell-markdown h1,
.cell-markdown h2,
.cell-markdown h3,
.cell-markdown h4,
.cell-markdown h5,
.cell-markdown h6 {
  margin: 1.4em 0 0.6em;
  line-height: 1.3;
  font-weight: 600;
}

.cell-markdown h1 {
  font-size: 1.7em;
  padding-bottom: 0.25em;
  border-bottom: 1px solid var(--border-color);
}

.cell-markdown h2 {
  font-size: 1.4em;
  padding-bottom: 0.2em;
  border-bottom: 1px solid var(--border-color);
}

.cell-markdown h3 {
  font-size: 1.2em;
}

.cell-markdown p,
.cell-markdown li {
  line-height: var(--line-height);
}

.cell-markdown a {
  color: var(--link-color);
}

.cell-markdown img,
.cell-markdown svg {
  max-width: 100%;
  height: auto;
}

.cell-markdown table {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
  margin: 1em 0;
}

.cell-markdown th,
.cell-markdown td {
  border: 1px solid var(--border-color);
  padding: 0.35em 0.7em;
  text-align: left;
}

.cell-markdown th {
  background: var(--subtle-bg);
  font-weight: 600;
}

.cell-markdown blockquote {
  margin: 1em 0;
  padding: 0.1em 0 0.1em 1em;
  border-left: 3px solid var(--border-color);
  color: var(--muted-color);
}

.cell-markdown hr {
  border: none;
  border-top: 1px solid var(--border-color);
  margin: 1.5em 0;
}

.cell-markdown code {
  font-family: var(--mono-font-family);
  font-size: 0.9em;
  background: var(--subtle-bg);
  padding: 0.12em 0.32em;
  border-radius: 3px;
}

.cell-markdown pre {
  background: var(--code-bg);
}

/* MathJax emits an SVG at a fixed size; let wide equations scroll instead of
   overflowing the page. */
mjx-container[jax="SVG"] {
  max-width: 100%;
}

mjx-container[jax="SVG"][display="true"] {
  overflow-x: auto;
  overflow-y: hidden;
  padding: 0.2em 0;
}

.cell-markdown,
.cell-raw {
  grid-column: cell / right-gutter;
}

.cell-code {
  grid-template-columns: subgrid;

  & .execution-count {
    grid-column: left-gutter;

    padding: 0.5em 0.5em;
    font-family: monospace;
    text-align: right;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    color: var(--execution-count-color);
  }

  & .input-area {
    display: grid;
    grid-column: left / right;
    grid-template-columns: subgrid;

    padding-bottom: 0.5em;

    & .input-source {
      overflow-x: auto;
      border: 1px solid var(--border-color);
      border-radius: 4px;
      grid-column: cell / right-gutter;
    }
  }

  & .output-area {
    display: grid;
    grid-template-columns: subgrid;
    grid-column: left / right;

    & .output-collection {
      grid-column: cell / right-gutter;
      overflow-x: auto;
    }
  }
}

.output pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
.stream-error {
  background-color: var(--error-color-bg);
}
.notebook {
  display: grid;
  row-gap: 1em;

  /*   Default mode ÃÂ¢ÃÂÃÂ maximise content, no margins */
  grid-template-columns:
    [left left-gutter] var(--gutter-width)
    [cell] 1fr [right-gutter] var(--gutter-width) [right-spacer right];

  @media (min-width: 768px) {
    --nb-cell-size: 768px;

    /*   Margin mode ÃÂ¢ÃÂÃÂ shrink margins between breakpoints */
    grid-template-columns:
      [left] 1fr [left-gutter] var(--gutter-width)
      [cell] calc(var(--nb-cell-size) - 2 * var(--gutter-width))
      [right-gutter] var(--gutter-width) [right-spacer] 1fr [right];
  }
  @media (min-width: 992px) {
    --nb-cell-size: 992px;
  }
  @media (min-width: 1200px) {
    --nb-cell-size: 1200px;
  }
}
body {
  margin: 0;
  padding: 1.5em 0 4em;
  font-size: var(--font-size);
  font-family: var(--font-family);
  line-height: var(--line-height);
  color: var(--text-color);
  background: var(--page-bg);
}
:root {
  /*   Out [10] */
  --gutter-width: 8em;
  --line-height: 1.5;
  /* Colors */
  --page-bg: #ffffff;
  --text-color: #1a1a1a;
  --muted-color: #5b5b5b;
  --border-color: #d6d6d6;
  --subtle-bg: #f4f4f4;
  --code-bg: #f4f4f4;
  --link-color: #1a5fb4;
  --error-background: #ffdddd;
  --error-color-bg: #ffdddd;
  --execution-count-color: #616161;
  /* Fonts */
  --font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;
  --mono-font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --font-size: 14px;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page-bg: #1b1b1f;
    --text-color: #dedede;
    --muted-color: #a1a1a6;
    --border-color: #3a3a40;
    --subtle-bg: #26262b;
    --code-bg: #26262b;
    --link-color: #7aa7ff;
    --error-background: #4a1f1f;
    --error-color-bg: #4a1f1f;
    --execution-count-color: #9a9a9f;
  }
}
`;
