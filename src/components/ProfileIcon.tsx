import {
    Briefcase,
    Cloud,
    Code,
    Database,
    Flask,
    Folder,
    GearSix,
    House,
    Star,
    TerminalWindow,
} from '@phosphor-icons/react';
import { Icon } from '@/components/ui/Icon';

/** Icon names a profile may use; Rust checks the same list (`config/settings.rs` PROFILE_ICONS). */
export const PROFILE_ICONS = {
    terminal: TerminalWindow,
    code: Code,
    folder: Folder,
    briefcase: Briefcase,
    house: House,
    cloud: Cloud,
    database: Database,
    flask: Flask,
    gear: GearSix,
    star: Star,
};

type ProfileIconName = keyof typeof PROFILE_ICONS;

const isIconName = (name: string): name is ProfileIconName => name in PROFILE_ICONS;

/** A profile's icon, decorative (the profile's name sits next to it). */
export function ProfileIcon({ name }: { name: string }) {
    return isIconName(name) ? <Icon icon={PROFILE_ICONS[name]} /> : null;
}
