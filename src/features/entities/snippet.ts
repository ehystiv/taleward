const OPEN = '';
const CLOSE = '';

/** Splits a search snippet into plain and highlighted runs, dropping the markers. */
export function splitSnippet(snippet: string): { text: string; match: boolean }[] {
  return snippet
    .split(OPEN)
    .flatMap((part, i) => {
      if (i === 0) return [{ text: part, match: false }];
      const [hit, ...rest] = part.split(CLOSE);
      return [
        { text: hit ?? '', match: true },
        { text: rest.join(CLOSE), match: false },
      ];
    })
    .filter((run) => run.text !== '');
}
