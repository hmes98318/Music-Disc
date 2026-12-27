export type ToastTone = 'success' | 'warning' | 'danger' | 'info';

export interface ToastOptions {
    tone: ToastTone;
    message: string;
    /** A toast with the key of one that is shown takes its place. The text and tone make the key by default. */
    key?: string;
    /** The operation it tells about is still running */
    busy?: boolean;
}

export interface Toast extends Required<ToastOptions> {
    /** Counts the updates of a toast, each of which restarts its time on screen */
    revision: number;
}
