import { create } from 'zustand';

export type Toast = {
    id: number;
    severity: 'success' | 'danger' | 'neutral';
    message: string;
    /** One button that acts on the message, such as "Open fish in a new tab". */
    action?: { label: string; run: () => void };
};

type ToastsState = { toasts: Toast[] };

let nextId = 1;

export const useToasts = create<ToastsState>(() => ({ toasts: [] }));

/** Shows a toast until it's dismissed. Never the only copy of an error (DESIGN.md §8). */
export function showToast(toast: Omit<Toast, 'id'>) {
    const id = nextId++;
    useToasts.setState(state => ({ toasts: [...state.toasts, { ...toast, id }] }));
    return id;
}

export function dismissToast(id: number) {
    useToasts.setState(state => ({ toasts: state.toasts.filter(toast => toast.id !== id) }));
}
