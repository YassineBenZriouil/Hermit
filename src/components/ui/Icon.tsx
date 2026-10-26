import type { Icon as PhosphorIcon } from '@phosphor-icons/react';

type IconProps = {
    icon: PhosphorIcon;
    /** Accessible name when the icon stands alone; omit when a visible label sits next to it. */
    label?: string;
    className?: string;
};

// DESIGN.md §7: one set, one weight, one 16px grid. Every icon in the app goes through here.
export function Icon({ icon: Glyph, label, className }: IconProps) {
    return (
        <Glyph
            size={16}
            weight="regular"
            color="currentColor"
            className={className}
            aria-hidden={label ? undefined : true}
            aria-label={label}
            role={label ? 'img' : undefined}
        />
    );
}
