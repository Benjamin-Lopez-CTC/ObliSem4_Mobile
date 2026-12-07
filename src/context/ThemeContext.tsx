import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  const [isUpdating, setIsUpdating] = useState(false);

  // Sincroniza el tema al iniciar sesión o restaurar el perfil del usuario
  useEffect(() => {
    const userPref: ThemePreference = user?.theme ?? null;
    setPreference(userPref);
    setColorScheme(userPref ?? 'system');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.theme]);

  const setThemePreference = useCallback(
    async (pref: ThemePreference) => {
      const previous = preference;
      setPreference(pref);
      setColorScheme(pref ?? 'system');

      if (!isAuthenticated) {
        return;
      }

      // Actualización optimista para evitar parpadeo mientras responde la API
      updateLocalTheme(pref);
      setIsUpdating(true);
      try {
        await usersService.updateTheme(pref);
      } catch (err) {
        // Revertir si la API falla
        setPreference(previous);
        setColorScheme(previous ?? 'system');
        updateLocalTheme(previous);
        throw err;
      } finally {
        setIsUpdating(false);
      }
    },
    [isAuthenticated, preference, setColorScheme, updateLocalTheme]
  );

  return (
    <ThemeContext.Provider
      value={{
        preference,
        isDark: colorScheme === 'dark',
        isUpdating,
        setThemePreference,
      }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme debe usarse dentro de ThemeProvider.');
  }
  return ctx;
}
