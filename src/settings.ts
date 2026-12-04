export interface IHTMLExportSettings {
  /**
   * Template the document extends. Register a template under this name to
   * replace the page shell without having to reproduce the cell markup.
   */
  template?: string;
  /**
   * Additional templates, which may also replace 'base'.
   */
  templates: {
    name: string;
    source: string;
  }[];
}

const DEFAULT_SETTINGS: IHTMLExportSettings = {
  template: 'base',
  templates: []
};

class HTMLExportSettings {
  get current(): IHTMLExportSettings {
    return this._current;
  }

  update(raw: Partial<IHTMLExportSettings> | null | undefined): void {
    this._current = {
      template: raw?.template || 'base',
      templates: raw?.templates ?? []
    };
  }
  private _current: IHTMLExportSettings = DEFAULT_SETTINGS;
}

export const htmlExportSettings = new HTMLExportSettings();
