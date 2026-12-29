/** The start of a text, for the description of a page; functions/[[path]].ts uses it too */
export function summary(text: string | null | undefined, length = 160): string {
  const plain = (text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return plain.length > length ? plain.slice(0, length).replace(/\s+\S*$/, '') + '…' : plain;
}
