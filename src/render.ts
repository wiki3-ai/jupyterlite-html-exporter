/**
 * The rendering core: notebook cells in, HTML out.
 *
 * This module is deliberately free of JupyterLab services, templates and
 * browsers-only APIs so that it can be exercised outside the lab — the
 * exporter wraps it in a template, and other frontends (for example a site
 * publisher) can call it directly to produce identical markup.
 */
import type { INotebookContent } from '@jupyterlab/nbformat';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeMathjax from 'rehype-mathjax';
import remarkMath from 'remark-math';
import { unified } from 'unified';

import rehypeShikiFromHighlighter from '@shikijs/rehype/core';
import { createHighlighterCoreSync, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import rLang from '@shikijs/langs/r';
import pyLang from '@shikijs/langs/python';
import jsLang from '@shikijs/langs/javascript';
import bashLang from '@shikijs/langs/bash';
import lightPlusTheme from '@shikijs/themes/light-plus';

export type HighlighterConfig = {
  /** One theme, matching the stylesheet the page carries. */
  theme: string;
};

/**
 * Bumped when the rendered markup changes in a way a stylesheet change would
 * not capture, so that pages rendered by an older build can be recognised as
 * out of date.
 */
export const RENDERER_VERSION = '0.4.0';

/**
 * Light+, with no background of its own.
 *
 * Light+ is the closest bundled palette to the Pygments one nbconvert highlighted with.
 * Its background is dropped because the code block sits in a cell that already has the
 * theme's fill: painting white over it made every code cell a lighter rectangle than the
 * cell it is in.
 */
const PAGE_THEME = {
  ...lightPlusTheme,
  name: 'light-plus-page',
  colors: { ...lightPlusTheme.colors, 'editor.background': 'transparent' }
};

/**
 * One theme, because the page has one: JupyterLab's light stylesheet. Asking Shiki for a
 * light *and* a dark palette would colour the code for a scheme the rest of the page is
 * not drawn for, and would need CSS of our own to choose between them.
 */
export const HIGHLIGHTER_CONFIG: HighlighterConfig = {
  theme: PAGE_THEME.name
};

/**
 * Notebook language names that differ from the Shiki grammar name.
 */
const LANGUAGE_ALIASES: Record<string, string> = {
  ipython: 'python',
  ipython3: 'python',
  py: 'python',
  python3: 'python',
  js: 'javascript',
  node: 'javascript',
  nodejs: 'javascript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  rscript: 'r'
};

/**
 * Language used when the notebook's language has no bundled grammar.
 */
export const PLAIN_LANGUAGE = 'text';

/**
 * Build the syntax highlighter.
 *
 * The JavaScript regex engine is used so that highlighting stays synchronous
 * and needs no WebAssembly.
 */
export function createHighlighter(): HighlighterCore {
  return createHighlighterCoreSync({
    themes: [PAGE_THEME],
    langs: [rLang, pyLang, bashLang, jsLang],
    engine: createJavaScriptRegexEngine()
  });
}

export function ensureString(source: string | string[]): string {
  return Array.isArray(source) ? source.join('') : source;
}

export function escapeHtml(source: string): string {
  return source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Resolve the language a notebook is written in.
 *
 * `kernelspec.language` is the language the kernel executes, which is what the
 * source is written in; `language_info.name` sometimes names the *frontend*
 * language (`ipython`) instead. Either may be missing, and the resolved name
 * may have no bundled grammar, in which case plain text is used rather than
 * throwing.
 */
export function notebookLanguage(
  notebook: INotebookContent,
  highlighter: HighlighterCore
): string {
  const metadata = notebook.metadata as
    | { kernelspec?: { language?: string }; language_info?: { name?: string } }
    | undefined;
  const declared =
    metadata?.kernelspec?.language ?? metadata?.language_info?.name ?? 'python';
  const normalised = String(declared).toLowerCase();
  const resolved = LANGUAGE_ALIASES[normalised] ?? normalised;
  if (highlighter.getLoadedLanguages().includes(resolved)) {
    return resolved;
  }
  console.warn(
    `No syntax highlighting grammar for '${declared}' (resolved to '${resolved}'); rendering as plain text.`
  );
  return PLAIN_LANGUAGE;
}

/**
 * Highlight a block of source code.
 *
 * Code cells are handed to Shiki directly rather than being wrapped in a
 * markdown fence, so that a cell containing backticks, headings or list
 * markers is rendered verbatim instead of being reinterpreted as markdown.
 */
export function highlightCode(
  highlighter: HighlighterCore,
  source: string,
  lang: string,
  config: HighlighterConfig = HIGHLIGHTER_CONFIG
): string {
  try {
    return highlighter.codeToHtml(source, { lang, ...config });
  } catch (error) {
    console.warn('Could not highlight source, rendering it plain', error);
    return `<pre class="shiki"><code>${escapeHtml(source)}</code></pre>`;
  }
}

/**
 * A presentable title for a notebook: its first markdown heading, if it has one.
 */
export function notebookTitle(
  notebook: INotebookContent,
  fallback = 'Notebook'
): string {
  for (const cell of notebook.cells ?? []) {
    if (cell.cell_type !== 'markdown') continue;
    for (const line of ensureString(cell.source ?? '').split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('#')) {
        const heading = trimmed.replace(/^#+\s*/, '').trim();
        if (heading) return heading;
      }
    }
  }
  return fallback;
}

/**
 * Build the markdown pipeline.
 *
 * Fenced code blocks inside markdown cells are highlighted too, which is why
 * the highlighter is part of this pipeline; Shiki's transformer is
 * asynchronous, so results must be awaited (`processor.process`, not
 * `processSync`) or the highlighting is silently dropped.
 */
export function createMarkdownProcessor(
  highlighter: HighlighterCore,
  config: HighlighterConfig = HIGHLIGHTER_CONFIG
) {
  return unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeMathjax)
    .use(rehypeShikiFromHighlighter, highlighter as any, config)
    .use(rehypeStringify);
}

export type MarkdownProcessor = ReturnType<typeof createMarkdownProcessor>;

/**
 * Render a markdown cell to HTML.
 */
export async function renderMarkdown(
  processor: MarkdownProcessor,
  source: string
): Promise<string> {
  return String(await processor.process(source));
}
