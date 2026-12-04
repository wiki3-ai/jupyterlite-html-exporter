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
import { PAGE_STYLE } from './style';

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
        const renderer = mimeRendererFactories.createPreferredRenderer(
          Object.keys(output.data)
        );
        if (renderer === undefined) {
          // An output we cannot render must not take the whole page with it.
          const plain = output.data['text/plain'];
          return plain === undefined
            ? ''
            : `<pre class="output-plain">${escapeHtml(
                ensureString(plain as any)
              )}</pre>`;
        }
        return renderer(output.data, output.metadata);
      } else if (isError(output)) {
        const rawTraceback = output.traceback.join('\n');
        // There is no bundled ANSI grammar, so the traceback is escaped as-is
        // rather than highlighted.
        return `<pre class="output-error stream-error">${escapeHtml(rawTraceback)}</pre>`;
      } else if (isStream(output)) {
        const stream = ensureString(output.text);
        return `<pre class="output-stream stream-${output.name}">${sanitizeHtml(stream)}</pre>`;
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
    return env.renderTemplate('index', {
      page_title: notebookTitle(notebook),
      notebook,
      page_style: PAGE_STYLE,
      ...variables
    });
  }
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
