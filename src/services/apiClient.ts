import { getApiBaseUrl } from './config';
import { ApiError, parseApiErrorMessage } from '@/utils/errors';

// Cliente HTTP centralizado: adjunta Bearer token, parsea errores y maneja 401 globalmente
let authToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setClientToken(token: string | null) {
  authToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  requiresAuth?: boolean;
  fallbackError?: string;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    requiresAuth = true,
    fallbackError = 'Ocurrió un error al comunicarse con el servidor.',
  } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (requiresAuth && authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  if (body !== undefined && !formData) {
    headers['Content-Type'] = 'application/json';
  }

  const baseUrl = getApiBaseUrl();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${cleanPath}`, {
      method,
      headers,
      body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    console.warn('[apiClient network error]', method, `${baseUrl}${cleanPath}`, err);
    throw new ApiError(0, 'No se pudo conectar con la API. Verificá tu red y la URL del servidor.');
  }

  if (!response.ok) {
    const raw = await response.text();
    console.warn('[apiClient http error]', response.status, method, cleanPath, raw);
    const message = parseApiErrorMessage(raw, fallbackError);

    if (response.status === 401 && requiresAuth) {
      unauthorizedHandler?.();
    }

    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}
