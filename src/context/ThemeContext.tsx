import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'nativewind';
import { useAuth } from './AuthContext';
import { usersService } from '@/services/usersService';
import type { ThemePreference } from '@/types/api';

interface ThemeContextValue {
  preference: ThemePreference;
  isDark: boolean;
  isUpdating: boolean;
  setThemePreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { colorScheme, setColorScheme } = useColorScheme();
  const { user, isAuthenticated, updateLocalTheme } = useAuth();
  const [preference, setPreference] = useState<ThemePreference>(null);
  const lastAppliedRef = useRef<ThemePreference | undefined>(undefined);
  const lastUserKeyRef = useRef<string | null>(null);

  // Sincroniza el tema solo cuando cambia realmente el usuario o su tema en el servidor
  useEffect(() => {
    const userPref: ThemePreference = user?.theme ?? null;
    const userKey = `${user?.id ?? 'anon'}:${userPref ?? 'system'}`;
    if (lastUserKeyRef.current === userKey) return;
    lastUserKeyRef.current = userKey;

    if (lastAppliedRef.current === userPref) return;
    lastAppliedRef.current = userPref;
    setPreference(userPref);
    setColorScheme(userPref ?? 'system');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.theme]);

  const setThemePreference = useCallback(
    async (pref: ThemePreference) => {
      if (pref === lastAppliedRef.current) return;

      const previous = lastAppliedRef.current ?? null;
      lastAppliedRef.current = pref;
      lastUserKeyRef.current = `${user?.id ?? 'anon'}:${pref ?? 'system'}`;

      // Aplica inmediatamente en un único render sin esperar la red ni disparar re-renders extra
      setPreference(pref);
      setColorScheme(pref ?? 'system');

      if (!isAuthenticated) {
        return;
      }

      try {
        await usersService.updateTheme(pref);
        updateLocalTheme(pref);
      } catch (err) {
        // Revertir si la API falla
        lastAppliedRef.current = previous;
        lastUserKeyRef.current = `${user?.id ?? 'anon'}:${previous ?? 'system'}`;
        setPreference(previous);
        setColorScheme(previous ?? 'system');
        updateLocalTheme(previous);
        throw err;
      }
    },
    [isAuthenticated, user?.id, setColorScheme, updateLocalTheme]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      isDark: colorScheme === 'dark',
      isUpdating: false,
      setThemePreference,
    }),
    [preference, colorScheme, setThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme debe usarse dentro de ThemeProvider.');
  }
  return ctx;
}
