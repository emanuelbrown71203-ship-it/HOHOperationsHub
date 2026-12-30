/** One line of a note: a numbered step ("1."), a bullet ("•") or plain words. */
export interface NoteLine { mark: string; text: string; under: boolean; gap: boolean }

/** Steps typed or pasted as one long line ("1. Take out… 2. Clean…") go back on their own lines. */
function split(line: string): string[] {
  const cuts: number[] = [];
  let want = 1;
  for (const m of line.matchAll(/(^|\s)(\d{1,2})[.)]\s+(?=\S)/g)) {
    if (Number(m[2]) !== want) continue;
    cuts.push(m.index + m[1].length);
    want += 1;
  }
  if (cuts.length > 1) return [line.slice(0, cuts[0]), ...cuts.map((c, i) => line.slice(c, cuts[i + 1]))].filter((x) => x.trim());
  if ((line.match(/•/g) ?? []).length > 1) return line.split(/(?=•)/).filter((x) => x.trim());
  return [line];
}

/** Reads a note the way it was typed: numbered steps, bullets (-, • or *) and plain lines. */
export function noteLines(text: string): NoteLine[] {
  const out: NoteLine[] = [];
  let gap = false;
  let inSteps = false;
  for (const raw of text.replace(/\r/g, '').split('\n').flatMap(split)) {
    const line = raw.trim();
    if (!line) {
      gap = out.length > 0;
      continue;
    }
    const step = line.match(/^(\d{1,2})[.)](?!\d)\s*(.+)$/);
    const bullet = !step && line.match(/^(?:[•●▪–]\s*|[-*]\s+)(.+)$/);
    const indented = /^(\s{2,}|\t)/.test(raw);
    if (step) inSteps = true;
    else if (!bullet && !indented) inSteps = false;
    // A bullet under a numbered step sits under that step's words.
    out.push({ mark: step ? `${step[1]}.` : bullet ? '•' : '', text: step ? step[2] : bullet ? bullet[1] : line, under: !step && inSteps && (!!bullet || indented), gap });
    gap = false;
  }
  return out;
}

export const hasList = (text: string) => noteLines(text).filter((l) => l.mark).length > 0;
