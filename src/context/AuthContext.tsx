import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { setClientToken, setUnauthorizedHandler } from '@/services/apiClient';
import { initApiBaseUrl } from '@/services/config';
import {
  cancelAllScheduledNotifications,
  registerDeviceForPushNotifications,
  unregisterDeviceForPushNotifications,
} from '@/services/notificationsService';
import { usersService } from '@/services/usersService';
import type {
  AuthResponseDto,
  ThemePreference,
  UserLoginDto,
  UserReadDto,
  UserRegisterDto,
} from '@/types/api';

const TOKEN_KEY = 'memorias_jwt_token';
const EXPIRES_KEY = 'memorias_jwt_expires';
const USER_KEY = 'memorias_user_json';

interface AuthContextValue {
  user: UserReadDto | null;
  token: string | null;
  isHydrating: boolean;
  isAuthenticated: boolean;
  projectsVersion: number;
  signIn: (dto: UserLoginDto) => Promise<void>;
  signUp: (dto: UserRegisterDto) => Promise<void>;
  signOut: () => Promise<void>;
  updateLocalTheme: (theme: ThemePreference) => void;
  notifyProjectsChanged: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserReadDto | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const [projectsVersion, setProjectsVersion] = useState(0);

  const clearSession = useCallback(async () => {
    setClientToken(null);
    setToken(null);
    setUser(null);
    await Promise.all([
      SecureStore.deleteItemAsync(TOKEN_KEY),
      SecureStore.deleteItemAsync(EXPIRES_KEY),
      SecureStore.deleteItemAsync(USER_KEY),
      cancelAllScheduledNotifications(),
    ]);
  }, []);

  const persistSession = useCallback(async (auth: AuthResponseDto) => {
    setClientToken(auth.token);
    setToken(auth.token);
    setUser(auth.user);
    await Promise.all([
      SecureStore.setItemAsync(TOKEN_KEY, auth.token),
      SecureStore.setItemAsync(EXPIRES_KEY, auth.expiresAt),
      SecureStore.setItemAsync(USER_KEY, JSON.stringify(auth.user)),
    ]);
  }, []);

  // Registra el cierre automático de sesión ante cualquier respuesta 401
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Restaura la URL de la API y la sesión guardada en SecureStore al iniciar
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await initApiBaseUrl();

        const [savedToken, savedExpires, savedUserJson] = await Promise.all([
          SecureStore.getItemAsync(TOKEN_KEY),
          SecureStore.getItemAsync(EXPIRES_KEY),
          SecureStore.getItemAsync(USER_KEY),
        ]);

        if (!active) return;

        if (savedToken && savedExpires && new Date(savedExpires) > new Date()) {
          setClientToken(savedToken);
          setToken(savedToken);

          if (savedUserJson) {
            try {
              setUser(JSON.parse(savedUserJson) as UserReadDto);
            } catch {
              // Se refrescará desde /api/users/me
            }
          }

          // Refrescar perfil real en segundo plano (actualiza tema o rol)
          try {
            const freshUser = await usersService.getMe();
            if (active) {
              setUser(freshUser);
              await SecureStore.setItemAsync(USER_KEY, JSON.stringify(freshUser));
            }
          } catch {
            // Si da 401 lo limpia el handler; si no hay red, mantiene el usuario cacheado
          }
        } else if (savedToken) {
          await clearSession();
        }
      } finally {
        if (active) {
          setIsHydrating(false);
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [clearSession]);

  // Registra el dispositivo en FCM al iniciar o restaurar sesión
  useEffect(() => {
    if (!token || !user) return;

    let active = true;
    let cleanup: (() => void) | undefined;

    void registerDeviceForPushNotifications().then((unsub) => {
      if (active) cleanup = unsub;
      else unsub();
    });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [token, user?.id]);

  const signIn = useCallback(
    async (dto: UserLoginDto) => {
      const auth = await usersService.login(dto);
      await persistSession(auth);
    },
    [persistSession]
  );

  const signUp = useCallback(
    async (dto: UserRegisterDto) => {
      const auth = await usersService.register(dto);
      await persistSession(auth);
    },
    [persistSession]
  );

  const signOut = useCallback(async () => {
    await unregisterDeviceForPushNotifications();
    await clearSession();
  }, [clearSession]);

  const updateLocalTheme = useCallback((theme: ThemePreference) => {
    setUser((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, theme };
      void SecureStore.setItemAsync(USER_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const notifyProjectsChanged = useCallback(() => {
    setProjectsVersion((v) => v + 1);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isHydrating,
        isAuthenticated: Boolean(token && user),
        projectsVersion,
        signIn,
        signUp,
        signOut,
        updateLocalTheme,
        notifyProjectsChanged,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider.');
  }
  return ctx;
}
