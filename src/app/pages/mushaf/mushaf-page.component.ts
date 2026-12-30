import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { Band, highlightPath } from './highlight-shape';
import { MushafStore } from './mushaf-store';

/** The blank sides of a printed page, left and right, in its own units: the binding makes them differ */
const printedSides = (page: number) => (page < 3 ? [8.3, 8.3] : page % 2 ? [4.9, 11.7] : [6.8, 9.8]);
/** What a phone leaves of them; a few signs reach into it */
const PHONE_SIDE_PX = 6;
/** The frame of a surah that opens a page of larger words rises this much above the name */
const FRAME_RISE_PX = 10;
/** Width over height of the frame around the name of a surah */
const FRAME_RATIO = 846.3 / 95.5;
const HOLD_MS = 450;
const MOVED_PX = 10;
/** iPhone draws nothing on a canvas with more pixels than this */
const MAX_CANVAS_PIXELS = 16e6;

/** One page of the mushaf, fitted to the box its parent gives it. */
@Component({
  selector: 'app-mushaf-page',
  standalone: true,
  imports: [TranslateModule],
  template: `
    <div class="sheet" [style.height.px]="height()">
      <svg aria-hidden="true">
        <path [attr.d]="highlight()" />
        @for (frame of frames(); track $index) {
          <svg:image
            href="assets/mushaf/surah-frame.svg"
            [attr.x]="frame.x"
            [attr.y]="frame.y"
            [attr.width]="frame.width"
            [attr.height]="frame.height"
          />
        }
      </svg>
      <canvas #canvas role="img" [attr.aria-label]="label()"></canvas>
    </div>
    @if (hasFailed()) {
      <p role="alert">
        {{ 'mushaf.failed' | translate }}
        <button type="button" (click)="$event.stopPropagation(); load()">{{ 'mushaf.retry' | translate }}</button>
      </p>
    }
  `,
  styleUrls: ['./mushaf-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.scrolls]': '(height() ?? 0) > host.clientHeight',
    '(pointerdown)': 'onDown($event)',
    '(pointerup)': 'endHold()',
    '(pointercancel)': 'endHold()',
    '(click)': 'onClick($event)',
    '(contextmenu)': '$event.preventDefault()',
  },
})
export class MushafPageComponent {
  readonly number = input.required<number>();
  readonly label = input('');
  /** Verses to highlight: '2:255' or '2:196-203' */
  readonly marked = input<string | null>(null);
  readonly tajweed = input(false);
  /** 0 is the printed page; each step makes the words larger and breaks the lines again */
  readonly step = input(0);
  /** Opens the lines up to use the full height, as on a tall phone */
  readonly fill = input(false);

  /** The verse under a tap, or null */
  readonly tapped = output<string | null>();
  readonly held = output<string>();
  readonly loaded = output<void>();

  protected readonly height = signal<number | null>(null);
  protected readonly highlight = signal('');
  protected readonly frames = signal<{ x: number; y: number; width: number; height: number }[]>([]);
  protected readonly hasFailed = signal(false);

  protected readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly store = inject(MushafStore);
  private readonly zone = inject(NgZone);
  private readonly page = signal<any>(null);
  private readonly size = signal('');
  private renderer: any;
  private view = { scale: 1, offsetX: 0, offsetY: 0 };
  private ratio = 1;
  private colors = 0;
  private request = 0;
  private hold = 0;
  private from = { x: 0, y: 0 };
  private isTap = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.zone.runOutsideAngular(() => this.host.addEventListener('pointermove', (event) => this.onMove(event)));
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.size.set(`${this.host.clientWidth}x${this.host.clientHeight}`));
      observer.observe(this.host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    effect(() => {
      this.number();
      untracked(() => this.load());
    });
    // After the page has its new size, which a zoom or a second page changes
    afterRenderEffect(() => {
      const [page] = [this.page(), this.size(), this.step(), this.fill()];
      if (page) untracked(() => this.draw(page));
    });
    effect(() => {
      const [page, isOn] = [this.page(), this.tajweed()];
      if (page) untracked(() => this.color(page, isOn));
    });
    effect(() => {
      const [page] = [this.page(), this.marked()];
      if (page) untracked(() => this.mark(page));
    });
    destroyRef.onDestroy(() => {
      this.request++;
      this.endHold();
      this.uncolor();
    });
  }

  protected async load(): Promise<void> {
    const request = ++this.request;
    const number = this.number();
    this.hasFailed.set(false);
    try {
      this.renderer ??= await this.store.renderer(this.canvas().nativeElement);
      const page = await this.store.page(number);
      if (request !== this.request) return;
      this.uncolor();
      this.host.scrollTop = 0;
      this.page.set(page);
      this.loaded.emit();
    } catch {
      if (request === this.request) this.hasFailed.set(true);
    }
  }

  private draw(page: any): void {
    const viewportW = this.host.clientWidth;
    const viewportH = this.host.clientHeight;
    if (!viewportW || !viewportH) return;
    // On a phone held sideways the page takes the full width, and scrolls
    const isSideways = this.fill() && viewportW > viewportH;
    const [cropLeft, cropRight] = printedSides(this.number());
    const sides = this.fill() ? { cropLeft, cropRight, padLeft: PHONE_SIDE_PX, padRight: PHONE_SIDE_PX } : {};
    const width = { viewportW, viewportH, ...sides };
    const pageH = isSideways ? Math.ceil(page.layoutPrintedHeight(width)) : viewportH;
    const printed = { ...width, viewportH: pageH, fillHeight: this.fill() };
    const zoom = this.step() ? page.zoomAtStep(printed, this.step()) : 1;
    const layout = page.layout(
      // The name of a surah keeps its printed size, to stay inside its frame
      zoom > 1 ? { ...width, padTop: FRAME_RISE_PX, reflow: { zoom }, bannerZoom: 1 } : printed,
    );
    const height = zoom > 1 ? Math.max(layout.contentH, viewportH) : pageH;
    this.height.set(height);
    this.view = { scale: layout.fitScale, offsetX: layout.fitX, offsetY: layout.fitY };

    const canvas = this.canvas().nativeElement;
    const ratio = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PIXELS / (viewportW * height)));
    canvas.width = Math.round(viewportW * ratio);
    canvas.height = Math.round(height * ratio);
    // Its own size, never stretched: the text must keep its shape
    canvas.style.width = `${viewportW}px`;
    canvas.style.height = `${height}px`;
    this.ratio = ratio;
    this.paint(page);
    this.frame(page);
    this.mark(page);
  }

  private frame(page: any): void {
    const { scale, offsetX, offsetY } = this.view;
    this.frames.set(
      page.surahHeadersView().map((name: any) => {
        const width = (name.x1 - name.x0) * scale;
        const height = width / FRAME_RATIO;
        return {
          x: offsetX + ((name.titleX0 + name.titleX1) / 2) * scale - width / 2,
          y: offsetY + ((name.titleY0 + name.titleY1) / 2) * scale - height / 2,
          width,
          height,
        };
      }),
    );
  }

  private paint(page: any): void {
    page.tick(performance.now());
    this.renderer.draw(page, this.view, this.ratio);
  }

  private async color(page: any, isOn: boolean): Promise<void> {
    if (!isOn) {
      if (this.colors) {
        this.uncolor();
        this.paint(page);
      }
      return;
    }
    try {
      const [scheme] = await Promise.all([this.store.tajweed(), this.store.addLetters(this.number(), page)]);
      if (page !== this.page() || !this.tajweed() || this.colors) return;
      this.colors = page.styleTajweed(scheme);
      this.paint(page);
    } catch {
      // The page stays readable in one colour
    }
  }

  /** A page is shared through the store, so it leaves here without our colours */
  private uncolor(): void {
    if (this.colors) this.page()?.removeStyle(this.colors);
    this.colors = 0;
  }

  private mark(page: any): void {
    const target = this.marked();
    const words: number[] = target ? page.targetWords(target) : [];
    if (!words.length) {
      this.highlight.set('');
      return;
    }
    const { scale, offsetX, offsetY } = this.view;
    const verses = new Set(words.map((word) => page.words[word].ayahKey ?? `${page.words[word].surah}:${page.words[word].ayah}`));
    // The bands hold the words; the number that closes a verse belongs to it too
    const ends = page.ayahMarksView().filter((mark: any) => verses.has(`${mark.surah}:${mark.ayah}`));
    const bands: Band[] = page.wordBandsView(words).map((band: any) => {
      const x0 = Math.min(band.x0, ...ends.filter((end: any) => end.cy > band.y0 && end.cy < band.y1).map((end: any) => end.cx - end.r - 3));
      return {
        x0: offsetX + Math.max(0, x0) * scale,
        x1: offsetX + band.x1 * scale,
        y0: offsetY + band.y0 * scale,
        y1: offsetY + band.y1 * scale,
      };
    });
    this.highlight.set(highlightPath(bands));
  }

  private verseAt(event: MouseEvent): string | null {
    const page = this.page();
    if (!page) return null;
    const box = this.canvas().nativeElement.getBoundingClientRect();
    const { x, y } = page.viewToLayout(this.view, event.clientX - box.left, event.clientY - box.top);
    return page.hitTestView(x, y)?.ayahKey ?? null;
  }

  protected onDown(event: PointerEvent): void {
    this.from = { x: event.clientX, y: event.clientY };
    this.isTap = event.button === 0;
    this.endHold();
    if (!this.isTap) return;
    this.zone.runOutsideAngular(() => {
      this.hold = window.setTimeout(() => {
        this.isTap = false;
        const verse = this.verseAt(event);
        if (verse) this.zone.run(() => this.held.emit(verse));
      }, HOLD_MS);
    });
  }

  private onMove(event: PointerEvent): void {
    if (Math.hypot(event.clientX - this.from.x, event.clientY - this.from.y) < MOVED_PX) return;
    this.isTap = false;
    this.endHold();
  }

  protected endHold(): void {
    clearTimeout(this.hold);
  }

  protected onClick(event: MouseEvent): void {
    if (this.isTap) this.tapped.emit(this.verseAt(event));
  }
}
