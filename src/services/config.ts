import * as SecureStore from 'expo-secure-store';

// Único punto de configuración de la URL base de la API.
// Permite cambiar la IP dinámicamente desde la app (Admin o Login) sin recompilar.
const API_URL_STORAGE_KEY = 'memorias_api_base_url';
const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || 'http://10.0.2.2:5026';

let currentBaseUrl = DEFAULT_API_URL;

export function normalizeApiUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return DEFAULT_API_URL;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

export async function initApiBaseUrl(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(API_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      currentBaseUrl = normalizeApiUrl(saved);
    } else {
      currentBaseUrl = DEFAULT_API_URL;
    }
  } catch {
    currentBaseUrl = DEFAULT_API_URL;
  }
  return currentBaseUrl;
}

export function getApiBaseUrl(): string {
  return currentBaseUrl;
}

export function getDefaultApiBaseUrl(): string {
  return DEFAULT_API_URL;
}

export async function setApiBaseUrl(rawUrl: string): Promise<string> {
  const normalized = normalizeApiUrl(rawUrl);
  currentBaseUrl = normalized;
  await SecureStore.setItemAsync(API_URL_STORAGE_KEY, normalized);
  return normalized;
}

export async function resetApiBaseUrl(): Promise<string> {
  currentBaseUrl = DEFAULT_API_URL;
  await SecureStore.deleteItemAsync(API_URL_STORAGE_KEY);
  return currentBaseUrl;
}

// Prueba rápida de conectividad contra el servidor configurado (con timeout de 5 s)
export async function testApiConnection(rawUrl?: string): Promise<{ ok: boolean; message: string }> {
  const target = normalizeApiUrl(rawUrl ?? currentBaseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${target}/swagger/index.html`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (response.ok || response.status === 404 || response.status === 401) {
      return { ok: true, message: `Conexión exitosa con ${target}` };
    }
    return { ok: false, message: `El servidor respondió con estado ${response.status}.` };
  } catch {
    return {
      ok: false,
      message: `No se pudo conectar con ${target}. Verificá la IP, el puerto y el Wi-Fi.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
