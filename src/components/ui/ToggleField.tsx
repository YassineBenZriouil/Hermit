import { useId } from 'react';
import styles from './Field.module.css';

type ToggleFieldProps = {
    label: string;
    description?: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
};

export function ToggleField({ label, description, checked, disabled, onChange }: ToggleFieldProps) {
    const id = useId();
    return (
        <div className={styles.field}>
            <label
                htmlFor={id}
                className={`${styles.label} ${styles.toggleRow}`}
                data-disabled={Boolean(disabled)}
            >
                {label}
            </label>
            <input
                id={id}
                type="checkbox"
                className={styles.toggle}
                checked={checked}
                disabled={disabled}
                onChange={event => onChange(event.target.checked)}
                aria-describedby={description ? `${id}-description` : undefined}
            />
            {description && (
                <p id={`${id}-description`} className={styles.description}>
                    {description}
                </p>
            )}
        </div>
    );
}
