import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import type { ButtonHTMLAttributes } from 'react';
import { Icon } from './Icon';
import styles from './IconButton.module.css';

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'type'> & {
    icon: PhosphorIcon;
    /** Accessible name, also shown as the tooltip. */
    label: string;
    /** Shortcut shown in the tooltip, such as `⌘T`. */
    shortcut?: string;
    /** Set for toggles: renders `aria-pressed`. */
    pressed?: boolean;
};

export function IconButton({
    icon,
    label,
    shortcut,
    pressed,
    className,
    ...props
}: IconButtonProps) {
    return (
        <button
            type="button"
            aria-label={label}
            aria-pressed={pressed}
            title={shortcut ? `${label} (${shortcut})` : label}
            className={[styles.button, className].filter(Boolean).join(' ')}
            {...props}
        >
            <Icon icon={icon} />
        </button>
    );
}
