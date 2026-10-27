import { TerminalView } from '@/features/terminal/TerminalView';
import type { Rect } from '@/lib/splitTree';
import { focusPane } from '@/stores/tabs';
import styles from './Pane.module.css';

export const percent = (fraction: number) => `${fraction * 100}%`;

type PaneProps = {
    paneId: number;
    rect: Rect;
    /** Hidden while another pane of the tab is zoomed; it stays mounted and keeps running. */
    hidden: boolean;
    /** The focused pane, outlined only when more than one pane shows. */
    outlined: boolean;
};

/** One pane of a split tab, placed by its rect. Focus inside it makes it the tab's focused pane. */
export function Pane({ paneId, rect, hidden, outlined }: PaneProps) {
    return (
        <div
            className={styles.pane}
            hidden={hidden}
            data-outlined={outlined}
            style={{
                insetInlineStart: percent(rect.x),
                insetBlockStart: percent(rect.y),
                inlineSize: percent(rect.w),
                blockSize: percent(rect.h),
            }}
            onFocus={() => focusPane(paneId)}
        >
            <TerminalView paneId={paneId} />
        </div>
    );
}
