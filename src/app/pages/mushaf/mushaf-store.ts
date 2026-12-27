import { Injectable } from '@angular/core';

// Pinned, so a page never changes without us. The CDN never rewrites a version.
const PAGES = 'https://cdn.quran.ws/qvp/v0.9.0';
const TAJWEED = 'https://cdn.quran.ws/tajweed/v0.3.0/dar-al-maarifa.qtd';
const WASM = 'assets/mushaf/qvp_ffi.wasm';
export const LAST_PAGE = 604;
/** Pages kept decoded; each holds memory outside JavaScript */
const MAX_OPEN_PAGES = 8;

const bytes = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};
const file = (page: number, extension: string) => `${PAGES}/${String(page).padStart(3, '0')}.${extension}`;

/** Loads the printed Madinah mushaf of the King Fahd Complex, drawn by Quran Engine. */
@Injectable({ providedIn: 'root' })
export class MushafStore {
  private engine?: Promise<any>;
  private atlasFile?: Promise<any>;
  private tajweedFile?: Promise<any>;
  private readonly pages = new Map<number, Promise<any>>();

  atlas(): Promise<any> {
    return (this.atlasFile ??= this.keep(
      Promise.all([this.start(), bytes(`${PAGES}/atlas.qva`)]).then(([{ engine }, data]) => engine.loadAtlas(data)),
      () => (this.atlasFile = undefined),
    ));
  }

  tajweed(): Promise<any> {
    return (this.tajweedFile ??= this.keep(
      Promise.all([this.start(), bytes(TAJWEED)]).then(([{ engine }, data]) => engine.loadTajweed(data)),
      () => (this.tajweedFile = undefined),
    ));
  }

  page(number: number): Promise<any> {
    const open = this.pages.get(number);
    this.pages.delete(number);
    const page =
      open ??
      this.keep(
        Promise.all([this.start(), bytes(file(number, 'qvp'))]).then(([{ engine }, data]) => engine.loadPage(data)),
        () => this.pages.delete(number),
      );
    this.pages.set(number, page); // last used, last dropped
    return page;
  }

  /** The outlines of single letters, which the tajweed colours need */
  async addLetters(number: number, page: any): Promise<void> {
    if (!page.hasLetters()) page.attachLetters(await bytes(file(number, 'qvl')));
  }

  /** Frees the pages used longest ago, except those on screen */
  trim(shown: number[]): void {
    for (const [number, page] of this.pages) {
      if (this.pages.size <= MAX_OPEN_PAGES) return;
      if (shown.includes(number)) continue;
      this.pages.delete(number);
      page.then((loaded) => loaded.free()).catch(() => {});
    }
  }

  async renderer(canvas: HTMLCanvasElement): Promise<any> {
    const { CanvasRenderer } = await this.start();
    return new CanvasRenderer(canvas);
  }

  private start(): Promise<any> {
    return (this.engine ??= this.keep(
      Promise.all([import('@quran.ws/engine'), bytes(WASM)]).then(async ([{ QvpEngine, CanvasRenderer }, wasm]) => ({
        engine: await QvpEngine.init(wasm),
        CanvasRenderer,
      })),
      () => (this.engine = undefined),
    ));
  }

  /** Forgets a failed download, so the next try asks again */
  private keep<T>(loading: Promise<T>, forget: () => void): Promise<T> {
    loading.catch(forget);
    return loading;
  }
}
