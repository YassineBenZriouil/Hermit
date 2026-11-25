// A tab's panes as a binary split tree (PHASES.md phase 8). Pure functions: every change returns a
// new tree, so the tabs store can swap it in one update.

/** `row`: side by side (split right); `column`: stacked (split down). */
export type SplitDirection = 'row' | 'column';

export type SplitNode =
    | { kind: 'leaf'; paneId: number }
    | { kind: 'split'; direction: SplitDirection; ratio: number; a: SplitNode; b: SplitNode };

/** Which child to follow from the root to reach a split. */
export type SplitPath = ('a' | 'b')[];

/** Fractions of the tab's area, 0 to 1. */
export type Rect = { x: number; y: number; w: number; h: number };

export type FocusDirection = 'left' | 'right' | 'up' | 'down';

export const MIN_RATIO = 0.1;
export const MAX_RATIO = 0.9;
const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const EPSILON = 1e-6;

export const leaf = (paneId: number): SplitNode => ({ kind: 'leaf', paneId });

const clampRatio = (ratio: number) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));

/** Pane ids in reading order (left to right, top to bottom within each split). */
export function paneIds(node: SplitNode): number[] {
    return node.kind === 'leaf' ? [node.paneId] : [...paneIds(node.a), ...paneIds(node.b)];
}

/** Splits `paneId` in two: the old pane keeps the first half, `newPaneId` takes the second. */
export function splitPane(
    node: SplitNode,
    paneId: number,
    newPaneId: number,
    direction: SplitDirection,
): SplitNode {
    if (node.kind === 'leaf') {
        return node.paneId === paneId
            ? { kind: 'split', direction, ratio: 0.5, a: node, b: leaf(newPaneId) }
            : node;
    }
    return {
        ...node,
        a: splitPane(node.a, paneId, newPaneId, direction),
        b: splitPane(node.b, paneId, newPaneId, direction),
    };
}

/** Removes `paneId`; its sibling takes the space. `null` when it was the only pane. */
export function removePane(node: SplitNode, paneId: number): SplitNode | null {
    if (node.kind === 'leaf') return node.paneId === paneId ? null : node;
    const a = removePane(node.a, paneId);
    const b = removePane(node.b, paneId);
    if (!a) return b;
    if (!b) return a;
    return a === node.a && b === node.b ? node : { ...node, a, b };
}

/** Sets the ratio of the split at `path`, kept between `MIN_RATIO` and `MAX_RATIO`. */
export function setRatio(node: SplitNode, path: SplitPath, ratio: number): SplitNode {
    if (node.kind === 'leaf') return node;
    const [step, ...rest] = path;
    if (!step) return { ...node, ratio: clampRatio(ratio) };
    return { ...node, [step]: setRatio(node[step], rest, ratio) };
}

export type PaneBox = { paneId: number; rect: Rect };
export type DividerBox = { path: SplitPath; direction: SplitDirection; ratio: number; rect: Rect };

/** Where each pane sits, and each split's divider (with the area of the split it divides). */
export function layout(
    node: SplitNode,
    rect: Rect = FULL,
    path: SplitPath = [],
): { panes: PaneBox[]; dividers: DividerBox[] } {
    if (node.kind === 'leaf') return { panes: [{ paneId: node.paneId, rect }], dividers: [] };
    const [first, second] =
        node.direction === 'row'
            ? [
                  { ...rect, w: rect.w * node.ratio },
                  { ...rect, x: rect.x + rect.w * node.ratio, w: rect.w * (1 - node.ratio) },
              ]
            : [
                  { ...rect, h: rect.h * node.ratio },
                  { ...rect, y: rect.y + rect.h * node.ratio, h: rect.h * (1 - node.ratio) },
              ];
    const a = layout(node.a, first, [...path, 'a']);
    const b = layout(node.b, second, [...path, 'b']);
    return {
        panes: [...a.panes, ...b.panes],
        dividers: [
            { path, direction: node.direction, ratio: node.ratio, rect },
            ...a.dividers,
            ...b.dividers,
        ],
    };
}

/** Length shared by two ranges, 0 when they don't overlap. */
const overlap = (start1: number, end1: number, start2: number, end2: number) =>
    Math.max(0, Math.min(end1, end2) - Math.max(start1, start2));

/** The pane next to `paneId` in `direction`: touching that edge, overlapping it the most.
 * `null` when `paneId` is already at that edge. */
export function neighbour(node: SplitNode, paneId: number, direction: FocusDirection) {
    const { panes } = layout(node);
    const from = panes.find(pane => pane.paneId === paneId)?.rect;
    if (!from) return null;
    let best: { paneId: number; shared: number } | null = null;
    for (const { paneId: id, rect } of panes) {
        if (id === paneId) continue;
        const touches = {
            left: Math.abs(rect.x + rect.w - from.x) < EPSILON,
            right: Math.abs(from.x + from.w - rect.x) < EPSILON,
            up: Math.abs(rect.y + rect.h - from.y) < EPSILON,
            down: Math.abs(from.y + from.h - rect.y) < EPSILON,
        }[direction];
        if (!touches) continue;
        const shared =
            direction === 'left' || direction === 'right'
                ? overlap(from.y, from.y + from.h, rect.y, rect.y + rect.h)
                : overlap(from.x, from.x + from.w, rect.x, rect.x + rect.w);
        if (shared > EPSILON && (!best || shared > best.shared)) best = { paneId: id, shared };
    }
    return best?.paneId ?? null;
}

/** Most cells on one side of a grid: a split's ratio can't go under `MIN_RATIO` (1 / 10). */
const MAX_GRID_SIDE = 10;
/** Width / height of a comfortable terminal cell; grids aim for it. */
const CELL_ASPECT = 1.6;
/** How much an empty slot in the last row costs against a cell's shape. */
const EMPTY_SLOT_COST = 0.35;

/** Columns for `count` equal cells in an area `aspect` (width / height) wide: the shape closest
 * to a comfortable terminal with the fewest gaps in the last row. */
export function gridColumns(count: number, aspect: number): number {
    let best = { columns: 1, score: Infinity };
    for (let columns = 1; columns <= Math.min(count, MAX_GRID_SIDE); columns++) {
        const rows = Math.ceil(count / columns);
        if (rows > MAX_GRID_SIDE) continue;
        const cell = (aspect * rows) / columns;
        const score =
            Math.abs(Math.log(cell / CELL_ASPECT)) + EMPTY_SLOT_COST * (rows * columns - count);
        // ties go to more columns: windows are wider than tall
        if (score <= best.score) best = { columns, score };
    }
    return best.columns;
}

/** `nodes` side by side (`row`) or stacked (`column`), each the same size. */
function evenly(nodes: SplitNode[], direction: SplitDirection): SplitNode {
    const [first, ...rest] = nodes;
    if (!first) throw new Error('a grid needs at least one pane');
    if (rest.length === 0) return first;
    return {
        kind: 'split',
        direction,
        ratio: 1 / nodes.length,
        a: first,
        b: evenly(rest, direction),
    };
}

/** Panes `ids` in reading order as rows of `columns` equal cells; a short last row's cells
 * share its width. */
export function gridTree(ids: number[], columns: number): SplitNode {
    const width = Math.max(1, Math.min(columns, MAX_GRID_SIDE, ids.length));
    const rows: SplitNode[] = [];
    for (let start = 0; start < ids.length; start += width) {
        rows.push(evenly(ids.slice(start, start + width).map(leaf), 'row'));
    }
    return evenly(rows, 'column');
}
