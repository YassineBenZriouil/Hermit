import { useId } from 'react';
import styles from './Field.module.css';

export type SelectOption<T extends string> = { value: T; label: string };

type SelectFieldProps<T extends string> = {
    label: string;
    description?: string;
    value: T;
    options: SelectOption<T>[];
    onChange: (value: T) => void;
};

export function SelectField<T extends string>({
    label,
    description,
    value,
    options,
    onChange,
}: SelectFieldProps<T>) {
    const id = useId();
    return (
        <div className={styles.field}>
            <label htmlFor={id} className={styles.label}>
                {label}
            </label>
            <select
                id={id}
                className={styles.control}
                value={value}
                onChange={event => onChange(event.target.value as T)}
                aria-describedby={description ? `${id}-description` : undefined}
            >
                {options.map(option => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            {description && (
                <p id={`${id}-description`} className={styles.description}>
                    {description}
                </p>
            )}
        </div>
    );
}
