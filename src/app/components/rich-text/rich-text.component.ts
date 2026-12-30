import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { piecesOf } from '../../services/rich-text';

/** A line of an article with its bold words and links. */
@Component({
  selector: 'app-rich-text',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (piece of pieces(); track $index) {@if (piece.link.startsWith('/')) {<a [routerLink]="'/ar' + piece.link">{{ piece.text }}</a>} @else if (piece.link) {<a target="_blank" rel="noopener" [href]="piece.link">{{ piece.text }}</a>} @else if (piece.isBold) {<b>{{ piece.text }}</b>} @else {{{ piece.text }}}}`,
  styles: `
    a {
      color: var(--link) !important;
      font-weight: 700;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 6px;
    }

    b {
      font-weight: 700;
    }
  `,
})
export class RichTextComponent {
  readonly line = input.required<string>();
  protected readonly pieces = computed(() => piecesOf(this.line()));
}
