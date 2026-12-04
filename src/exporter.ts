import type { INotebookContent, IOutput } from '@jupyterlab/nbformat';
import {
  isExecuteResult,
  isDisplayData,
  isStream,
  isError
} from '@jupyterlab/nbformat';
import { Contents } from '@jupyterlab/services';
import { IExporter } from '@jupyterlite/services';
import init, { Environment } from 'minijinja-js/dist/web';
import sanitizeHtml from 'sanitize-html';

import { htmlExportSettings, type IHTMLExportSettings } from './settings';
import { mimeRendererFactories } from './mimeRenderers';
import {
  createHighlighter,
  createMarkdownProcessor,
  ensureString,
  escapeHtml,
  highlightCode,
  HIGHLIGHTER_CONFIG,
  notebookLanguage,
  notebookTitle,
  renderMarkdown,
  type HighlighterConfig
} from './render';
import defaultTemplate from './template.html.j2';

export interface Stylesheet {
  href: string;
  media?: string;
}

namespace Private {
  /**
   * Convert from a recursive Map structure to plain JS objects
   *
   * These Maps are produced by minijinja-js
   */
  function mapToObject(obj: Map<string, any>): any {
    const result: any = {};
    for (const [key, value] of obj.entries()) {
      if (value instanceof Map) {
        result[key] = mapToObject(value);
      } else {
        result[key] = value;
      }
    }

    return result;
  }
  /**
   * Wrap one output in the classes JupyterLab gives it, so the theme styles it.
   */
  function wrapOutput(mimeType: string, html: string, stderr = false): string {
    const base = 'jp-OutputArea-output';
    if (mimeType === 'text/html') {
      return `<div class="jp-RenderedHTMLCommon ${base}" data-mime-type="text/html">${html}</div>`;
    }
    if (mimeType.startsWith('image/')) {
      return `<div class="jp-RenderedImage ${base}" data-mime-type="${mimeType}">${html}</div>`;
    }
    if (mimeType === 'application/vnd.jupyter.error') {
      return `<div class="jp-RenderedText ${base} stream-error" data-mime-type="application/vnd.jupyter.error"><pre>${html}</pre></div>`;
    }
    if (mimeType === 'application/vnd.jupyter.stream') {
      const name = stderr ? 'stream-stderr' : 'stream-stdout';
      return `<div class="jp-RenderedText ${base} ${name}" data-mime-type="application/vnd.jupyter.stream"><pre>${html}</pre></div>`;
    }
    return `<div class="jp-RenderedText ${base}" data-mime-type="text/plain"><pre>${html}</pre></div>`;
  }

  /** Where the app's own stylesheets live. */
  const DEFAULT_STYLESHEETS: Stylesheet[] = [
    { href: '/static/jupyterlab-pygments.css', media: '' },
    { href: '/static/jupyterlab.css', media: '' },
    {
      href: '/build/themes/@jupyterlab/theme-light-extension/index.css',
      media: '(prefers-color-scheme: light), (prefers-color-scheme: no-preference)'
    },
    {
      href: '/build/themes/@jupyterlab/theme-dark-extension/index.css',
      media: '(prefers-color-scheme: dark)'
    }
  ];

  /**
   * The stylesheets a file carries with it, fetched from the site that renders it. When
   * they cannot be fetched the page is unstyled rather than broken.
   */
  async function inlineStylesheets(
    sheets: Stylesheet[]
  ): Promise<{ media: string; css: string }[]> {
    return Promise.all(
      sheets.map(async sheet => ({
        media: sheet.media ?? '',
        css: await fetch(sheet.href, { cache: 'force-cache' })
          .then(response => (response.ok ? response.text() : ''))
          .catch(() => '')
      }))
    );
  }

  export async function renderNotebook(
    notebook: INotebookContent,
    settings: IHTMLExportSettings,
    /**
     * Extra variables for the template. A template supplied through the
     * `template` setting can use these to add its own chrome -- a page
     * published by a site, for example, needs a title and navigation that an
     * exported file does not.
     */
    variables: Record<string, unknown> = {}
  ): Promise<string> {
    await init();

    const highlighterConfig: HighlighterConfig = HIGHLIGHTER_CONFIG;
    const highlighter = createHighlighter();
    const processor = createMarkdownProcessor(highlighter, highlighterConfig);
    const lang = notebookLanguage(notebook, highlighter);
    const env = new Environment();

    // Shiki and MathJax are asynchronous, and minijinja filters are not, so
    // both cell kinds are rendered before templating begins and the filters
    // become lookups. Calling `processSync` here instead silently drops the
    // asynchronous steps, which is what left earlier exports unhighlighted.
    const codeBlocks = new Map<string, string>();
    const markdownBlocks = new Map<string, string>();
    for (const cell of notebook.cells ?? []) {
      const source = ensureString(cell.source ?? '');
      if (cell.cell_type === 'code') {
        codeBlocks.set(
          source,
          highlightCode(highlighter, source, lang, highlighterConfig)
        );
      } else if (cell.cell_type === 'markdown') {
        markdownBlocks.set(
          source,
          await renderMarkdown(processor, source)
        );
      }
    }

    env.addFilter('render_code', (source: string) => {
      const key = ensureString(source);
      // A custom template may ask for source the notebook does not contain.
      return (
        codeBlocks.get(key) ??
        highlightCode(highlighter, key, lang, highlighterConfig)
      );
    });
    env.addFilter('render_markdown', (source: string) => {
      const key = ensureString(source);
      const rendered = markdownBlocks.get(key);
      if (rendered !== undefined) {
        return rendered;
      }
      // No synchronous markdown pass is available, so escape rather than
      // return nothing.
      return `<pre>${escapeHtml(key)}</pre>`;
    });
    env.addFilter('render_output', (_output: any) => {
      const output = mapToObject(_output) as IOutput;

      if (isExecuteResult(output) || isDisplayData(output)) {
        const preferred = mimeRendererFactories.createPreferred(
          Object.keys(output.data)
        );
        if (preferred === undefined) {
          // An output we cannot render must not take the whole page with it.
          const plain = output.data['text/plain'];
          return plain === undefined
            ? ''
            : wrapOutput('text/plain', escapeHtml(ensureString(plain as any)));
        }
        return wrapOutput(
          preferred.mimeType,
          preferred.renderer(output.data, output.metadata)
        );
      } else if (isError(output)) {
        const rawTraceback = output.traceback.join('\n');
        // There is no bundled ANSI grammar, so the traceback is escaped as-is
        // rather than highlighted.
        return wrapOutput('application/vnd.jupyter.error', escapeHtml(rawTraceback), true);
      } else if (isStream(output)) {
        const stream = ensureString(output.text);
        return wrapOutput(
          'application/vnd.jupyter.stream',
          sanitizeHtml(stream),
          output.name === 'stderr'
        );
      }
      // Unknown output types (e.g. update_display_data) are skipped.
      return '';
    });

    env.addFilter('ensure_str', ensureString);

    const templates = new Map<string, string>();
    const shell = settings.template || 'base';
    templates.set('index', `{% extends "${shell}" %}`);
    templates.set('base', defaultTemplate);

    // Register user templates, permitting them to clobber the built-in one.
    for (const { name, source } of settings.templates) {
      templates.set(name, source);
    }

    // Write templates to env
    for (const [name, source] of templates.entries()) {
      env.addTemplate(name, source);
    }
    // A page is styled by JupyterLab's own stylesheets. A site links them (they are served
    // from the same origin); a file has to carry them, so they are fetched and inlined --
    // with the same media queries, so it still follows the reader's colour scheme.
    const stylesheets = Array.isArray(variables.stylesheets)
      ? (variables.stylesheets as Stylesheet[])
      : [];
    const inlineStyles = stylesheets.length
      ? []
      : await inlineStylesheets(DEFAULT_STYLESHEETS);

    return env.renderTemplate('index', {
      page_title: notebookTitle(notebook),
      notebook,
      content_class: String(variables.content_class ?? 'jp-Notebook'),
      stylesheets,
      inline_styles: inlineStyles,
      ...variables
    });
  }
}

/**
 * Render a template with the templating engine the exporter already uses.
 *
 * A page's markup belongs in a template, not in the bundle that calls this, so the site
 * keeps its index page and its toolbar as templates and only hands over the data.
 */
export async function renderTemplate(
  source: string,
  context: Record<string, unknown> = {}
): Promise<string> {
  await init();
  const env = new Environment();
  env.addTemplate('page', source);
  return env.renderTemplate('page', context);
}

/**
 * Render a notebook to a standalone HTML document.
 *
 * Exposed so that other frontends (for example a site publisher) can produce
 * exactly the same markup as the exporter instead of maintaining a second
 * renderer that drifts from this one.
 */
export const renderNotebook = Private.renderNotebook;

export class HTMLExporter implements IExporter {
  /**
   * The MIME type of the exported format.
   */
  readonly mimeType = 'text/html';

  constructor() {}

  /**
   * Export a notebook to Markdown format.
   *
   * @param model The notebook model to export
   * @param path The path to the notebook
   */
  async export(model: Contents.IModel, path: string): Promise<void> {
    const notebook = model.content;
    const settings = htmlExportSettings.current;
    const content = await Private.renderNotebook(notebook, settings);
    const filename = path.replace(/\.ipynb$/, '.html');
    this.triggerDownload(content, this.mimeType, filename);
  }

  /**
   * Trigger a browser download of the exported content.
   */
  protected triggerDownload(
    content: string,
    mimeType: string,
    filename: string
  ): void {
    const element = document.createElement('a');
    element.href = `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`;
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  }
}
