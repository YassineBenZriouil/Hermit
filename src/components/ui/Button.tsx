import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'plain';
};

export function Button({ variant = 'plain', className, type = 'button', ...props }: ButtonProps) {
    return (
        <button
            type={type}
            className={[styles.button, styles[variant], className].filter(Boolean).join(' ')}
            {...props}
        />
    );
}
