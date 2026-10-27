// Fuzzy matching for the command palette: the query's characters in order, anywhere in the text.

const WORD_START_BONUS = 3;
const RUN_BONUS = 2;

/** How well `text` matches `query` (higher is better), or `null` when it doesn't. Letters at word
 * starts and runs of consecutive letters score more; an empty query matches everything with 0. */
export function fuzzyScore(query: string, text: string): number | null {
    const q = query.trim().toLowerCase();
    if (!q) return 0;
    const t = text.toLowerCase();
    let score = 0;
    let from = 0;
    let previous = -2;
    for (const char of q) {
        if (char === ' ') continue;
        const at = t.indexOf(char, from);
        if (at === -1) return null;
        score += 1;
        if (at === 0 || /[\s\-_./:]/.test(t.charAt(at - 1))) score += WORD_START_BONUS;
        if (at === previous + 1) score += RUN_BONUS;
        previous = at;
        from = at + 1;
    }
    // shorter texts win ties: "Split right" before "Split right with fish"
    return score - t.length / 1000;
}
