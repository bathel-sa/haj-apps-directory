import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import type { QuranApp } from "../../services/app.service";
import { COVER_COLORS } from "./cover-colors";

const BRAND_GOLD = "#a87b1f";

/** The colour, darkened just enough for white text to reach a contrast of 4.5:1 */
function readable(hex: string): string {
  let rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const contrast = () => {
    const [r, g, b] = rgb.map((v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  };
  while (contrast() < 4.5) rgb = rgb.map((v) => Math.floor(v * 0.98));
  return `rgb(${rgb.join(" ")})`;
}

/**
 * The cover of an app: its colour, its icon and its whole screenshot.
 * Content with the attribute `badge` goes above the icon, other content below it.
 */
@Component({
  selector: "app-cover",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The app's name always stands beside the cover, so both images have an empty alt
  template: `
    <div [class]="'box ' + size()" [style.--color]="color()">
      @if (screenshot() && screenshot() !== broken()) {
        <img
          class="screenshot"
          alt=""
          width="112"
          height="242"
          decoding="async"
          [loading]="isFirst() ? 'eager' : 'lazy'"
          [attr.fetchpriority]="isFirst() ? 'high' : null"
          [src]="screenshot()"
          (error)="broken.set(screenshot())"
        />
      }
      <div class="content">
        <ng-content select="[badge]" />
        @if (app().applicationIcon; as icon) {
          <img class="icon" alt="" width="58" height="58" decoding="async" [loading]="isFirst() ? 'eager' : 'lazy'" [src]="icon" />
        }
        <ng-content />
      </div>
    </div>
  `,
  styleUrl: "./app-cover.component.scss",
  host: { "[attr.dir]": "lang() === 'en' ? 'ltr' : 'rtl'" },
})
export class AppCoverComponent {
  readonly app = input.required<QuranApp>();
  readonly lang = input.required<"ar" | "en" | "ur">();
  readonly size = input.required<"row" | "card" | "hero">();
  /** Visible as soon as the page opens: load its images at once */
  readonly priority = input(false);

  protected readonly isFirst = computed(() => this.priority() || this.size() === "hero");
  protected readonly broken = signal<string | null>(null);

  protected readonly screenshot = computed(() => {
    const app = this.app();
    if (this.lang() === "en") return app.mainImage_en;
    return (this.lang() === "ur" && app.mainImage_ur) || app.mainImage_ar;
  });

  protected readonly color = computed(() => {
    const { Cover_Color, slug } = this.app();
    const isHex = /^#[0-9a-f]{6}$/i.test(Cover_Color ?? "");
    return readable(isHex ? Cover_Color! : (COVER_COLORS[slug] ?? BRAND_GOLD));
  });
}
