import { apiRequest } from './apiClient';
import type {
  AuthResponseDto,
  ThemePreference,
  UserBlockDto,
  UserLoginDto,
  UserReadDto,
  UserRegisterDto,
  UserThemeDto,
} from '@/types/api';

// Endpoints de usuarios (/api/users)
export const usersService = {
  login(dto: UserLoginDto) {
    return apiRequest<AuthResponseDto>('/api/users/login', {
      method: 'POST',
      body: dto,
      requiresAuth: false,
      fallbackError: 'Credenciales inválidas.',
    });
  },

  register(dto: UserRegisterDto) {
    return apiRequest<AuthResponseDto>('/api/users/register', {
      method: 'POST',
      body: dto,
      requiresAuth: false,
      fallbackError: 'No se pudo crear la cuenta.',
    });
  },

  getMe() {
    return apiRequest<UserReadDto>('/api/users/me', {
      fallbackError: 'No se pudo obtener el perfil.',
    });
  },

  updateTheme(theme: ThemePreference) {
    const dto: UserThemeDto = { theme };
    return apiRequest<void>('/api/users/theme', {
      method: 'PATCH',
      body: dto,
      fallbackError: 'No se pudo actualizar el tema.',
    });
  },

  getAllAdmin() {
    return apiRequest<UserReadDto[]>('/api/users', {
      fallbackError: 'No se pudieron cargar los usuarios.',
    });
  },

  updateBlocked(id: number, isBlocked: boolean) {
    const dto: UserBlockDto = { isBlocked };
    return apiRequest<void>(`/api/users/${id}/block`, {
      method: 'PATCH',
      body: dto,
      fallbackError: 'No se pudo actualizar el bloqueo del usuario.',
    });
  },

  updateFcmToken(fcmToken: string | null) {
    return apiRequest<void>('/api/users/fcm-token', {
      method: 'PATCH',
      body: { fcmToken },
      fallbackError: 'No se pudo registrar el token de notificaciones.',
    });
  },

  sendTestPush(priority: 'high' | 'low' = 'high') {
    return apiRequest<void>(`/api/users/test-push?priority=${priority}`, {
      method: 'POST',
      fallbackError: 'No se pudo enviar la notificación de prueba.',
    });
  },
};
