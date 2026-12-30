// The function that writes the HTML of a page, functions/[[path]].ts, uses this too

/** A stretch of a text: plain, bold, or a link to a page of the site (/app/nusuk) or outside it (https://) */
export interface Piece {
  text: string;
  isBold: boolean;
  link: string;
}

const LINK = /\[([^\]]*)\]\((https:\/\/[^\s)]+|\/[a-z0-9/_-]*)\)/g;

/** Reads the marks of the articles: **bold** and [words](link). Any other link stays plain text. */
export function piecesOf(line: string): Piece[] {
  const pieces: Piece[] = [];
  const parts = line.split('**');
  if (parts.length % 2 === 0) parts.push(`**${parts.pop()}`); // a mark without its pair is only two stars
  parts.forEach((part, index) => {
    const isBold = index % 2 === 1;
    let end = 0;
    for (const { 0: all, 1: text, 2: link, index: start } of part.matchAll(LINK)) {
      pieces.push({ text: part.slice(end, start), isBold, link: '' }, { text, isBold, link });
      end = start + all.length;
    }
    pieces.push({ text: part.slice(end), isBold, link: '' });
  });
  return pieces.filter(({ text }) => text);
}
