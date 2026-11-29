// State + actions d'un toast local (section settings) - mutualise le pattern useState<ToastData|null> (Power of 10 R4)
import { ReactNode, useCallback, useState } from "react";
import Toast, { ToastData } from "../components/ui/Toast";

export function useLocalToast(): { toastEl: ReactNode; showToast: (t: ToastData) => void; dismissToast: () => void } {
    const [toast, setToast] = useState<ToastData | null>(null);
    const showToast = useCallback((t: ToastData): void => setToast(t), []);
    const dismissToast = useCallback((): void => setToast(null), []);
    const toastEl: ReactNode = toast === null ? null : <Toast toast={toast} onDismiss={dismissToast} />;
    return { toastEl, showToast, dismissToast };
}
