import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ToastKind = 'info' | 'success' | 'error';

interface ToastState {
  id: number;
  text: string;
  kind: ToastKind;
}

interface ToastContextValue {
  showInfo: (text: string) => void;
  showSuccess: (text: string) => void;
  showError: (text: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((text: string, kind: ToastKind) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    const id = Date.now();
    setToast({ id, text, kind });

    timerRef.current = setTimeout(
      () => {
        setToast((current) => (current?.id === id ? null : current));
      },
      kind === 'error' ? 8000 : 3800
    );
  }, []);

  const showInfo = useCallback((text: string) => show(text, 'info'), [show]);
  const showSuccess = useCallback((text: string) => show(text, 'success'), [show]);
  const showError = useCallback((text: string) => show(text, 'error'), [show]);

  return (
    <ToastContext.Provider value={{ showInfo, showSuccess, showError }}>
      {children}

      {toast && (
        <View
          pointerEvents="box-none"
          style={{ bottom: Math.max(insets.bottom + 14, 24) }}
          className="absolute left-4 right-4 z-50 items-center">
          <Pressable
            onPress={() => setToast(null)}
            className={`w-full max-w-md flex-row items-center justify-between rounded-lg border px-4 py-3 ${
              toast.kind === 'error'
                ? 'border-danger bg-danger-soft dark:border-danger-dark dark:bg-danger-soft-dark'
                : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
            }`}>
            <Text
              className={`flex-1 pr-3 text-xs leading-5 ${
                toast.kind === 'error'
                  ? 'text-danger dark:text-danger-dark'
                  : 'text-ink dark:text-ink-dark'
              }`}>
              {toast.text}
            </Text>
            <Text className="text-xs text-subtext dark:text-subtext-dark">✕</Text>
          </Pressable>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe usarse dentro de ToastProvider.');
  }
  return ctx;
}
