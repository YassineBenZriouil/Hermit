import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { layout, MAX_RATIO, MIN_RATIO, type DividerBox, type Rect } from '@/lib/splitTree';
import { resizeSplit, useTabs } from '@/stores/tabs';
import { Pane, percent } from './Pane';
import styles from './SplitView.module.css';

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
/** How far one arrow key press moves a divider. */
const KEY_STEP = 0.05;

/** A tab's panes, side by side and stacked as its split tree says. Panes are one flat keyed list
 * placed by rect, so splitting or closing never remounts (and restarts) a running pane. */
export function SplitView({ tabId }: { tabId: number }) {
    const container = useRef<HTMLDivElement>(null);
    const tab = useTabs(state => state.tabs.find(t => t.id === tabId));
    if (!tab) return null;

    const { panes, dividers } = layout(tab.layout);
    const zoomed = tab.zoomedPaneId;
    const several = panes.length > 1 && zoomed === null;
    // stable order, so React moves nothing when the tree changes shape
    const ordered = [...panes].sort((a, b) => a.paneId - b.paneId);

    return (
        <div ref={container} className={styles.split}>
            {/* dividers first: Tab stays inside a terminal, so they're reached from the tab bar */}
            {zoomed === null &&
                dividers.map(divider => (
                    <Divider
                        key={divider.path.join('') || 'root'}
                        tabId={tabId}
                        divider={divider}
                        container={container}
                    />
                ))}
            {ordered.map(({ paneId, rect }) => (
                <Pane
                    key={paneId}
                    paneId={paneId}
                    rect={zoomed === paneId ? FULL : rect}
                    hidden={zoomed !== null && zoomed !== paneId}
                    outlined={several && tab.focusedPaneId === paneId}
                />
            ))}
        </div>
    );
}

type DividerProps = {
    tabId: number;
    divider: DividerBox;
    container: RefObject<HTMLDivElement | null>;
};

/** The line between the two halves of a split: drag it, or focus it and use the arrow keys. */
function Divider({ tabId, divider, container }: DividerProps) {
    const { path, direction, ratio, rect } = divider;
    const row = direction === 'row';
    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        const box = container.current?.getBoundingClientRect();
        if (!box) return;
        event.preventDefault();
        const target = event.currentTarget;
        target.setPointerCapture(event.pointerId);
        const onMove = (move: globalThis.PointerEvent) => {
            const fraction = row
                ? ((move.clientX - box.left) / box.width - rect.x) / rect.w
                : ((move.clientY - box.top) / box.height - rect.y) / rect.h;
            resizeSplit(tabId, path, fraction);
        };
        const onUp = () => {
            target.removeEventListener('pointermove', onMove);
            target.removeEventListener('pointerup', onUp);
            target.removeEventListener('pointercancel', onUp);
        };
        target.addEventListener('pointermove', onMove);
        target.addEventListener('pointerup', onUp);
        target.addEventListener('pointercancel', onUp);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        const keys: Record<string, number> = row
            ? { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }
            : { ArrowUp: -KEY_STEP, ArrowDown: KEY_STEP };
        const step = keys[event.key];
        const to =
            step !== undefined
                ? ratio + step
                : event.key === 'Home'
                  ? MIN_RATIO
                  : event.key === 'End'
                    ? MAX_RATIO
                    : null;
        if (to === null) return;
        event.preventDefault();
        resizeSplit(tabId, path, to);
    };

    const at = row ? rect.x + rect.w * ratio : rect.y + rect.h * ratio;
    return (
        <div
            role="separator"
            tabIndex={0}
            aria-orientation={row ? 'vertical' : 'horizontal'}
            aria-label={
                row ? 'Resize the left and right panes' : 'Resize the upper and lower panes'
            }
            aria-valuenow={Math.round(ratio * 100)}
            aria-valuemin={MIN_RATIO * 100}
            aria-valuemax={MAX_RATIO * 100}
            className={styles.divider}
            data-direction={direction}
            style={
                row
                    ? {
                          insetInlineStart: percent(at),
                          insetBlockStart: percent(rect.y),
                          blockSize: percent(rect.h),
                      }
                    : {
                          insetBlockStart: percent(at),
                          insetInlineStart: percent(rect.x),
                          inlineSize: percent(rect.w),
                      }
            }
            onPointerDown={onPointerDown}
            onKeyDown={onKeyDown}
        />
    );
}
