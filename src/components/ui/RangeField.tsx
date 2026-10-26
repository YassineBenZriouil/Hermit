import { useId } from 'react';
import styles from './Field.module.css';

type RangeFieldProps = {
    label: string;
    description?: string;
    value: number;
    min: number;
    max: number;
    step: number;
    /** Shown next to the slider and read out as its value, such as `85%`. */
    format: (value: number) => string;
    onChange: (value: number) => void;
};

export function RangeField({
    label,
    description,
    value,
    min,
    max,
    step,
    format,
    onChange,
}: RangeFieldProps) {
    const id = useId();
    return (
        <div className={styles.field}>
            <label htmlFor={id} className={styles.label}>
                {label}
            </label>
            <span className={styles.range}>
                <input
                    id={id}
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={value}
                    aria-valuetext={format(value)}
                    onChange={event => onChange(Number(event.target.value))}
                    aria-describedby={description ? `${id}-description` : undefined}
                />
                <output htmlFor={id} className={styles.output}>
                    {format(value)}
                </output>
            </span>
            {description && (
                <p id={`${id}-description`} className={styles.description}>
                    {description}
                </p>
            )}
        </div>
    );
}
