/**
 * A standalone entry point to the renderer.
 *
 * The exporter plugin renders notebooks to downloaded files; a site publisher
 * needs the same markup for the pages it stores. Both go through
 * `renderNotebook` so that a downloaded page and a published page cannot
 * drift apart.
 */
export { renderNotebook, renderTemplate } from './exporter';
export {
  createHighlighter,
  createMarkdownProcessor,
  escapeHtml,
  highlightCode,
  notebookLanguage,
  notebookTitle,
  RENDERER_VERSION
} from './render';
export type { HighlighterConfig } from './render';
export type { IHTMLExportSettings } from './settings';
