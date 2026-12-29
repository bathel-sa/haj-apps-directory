// The function that writes the HTML of a page, functions/[[path]].ts, uses these too

/** The start of a text, for the description of a page */
export function summary(text: string | null | undefined, length = 160): string {
  const plain = (text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > length ? plain.slice(0, length).replace(/\s+\S*$/, '') + '…' : plain;
}

/** Search results show about 60 letters of a title: the name of the site gives way first, then the end of the text */
export function fitTitle(title: string): string {
  return title.length <= 60 ? title : summary(title.split(' | ')[0], 60);
}
