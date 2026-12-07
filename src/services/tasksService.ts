import { apiRequest } from './apiClient';
import type {
  DashboardDto,
  PagedResult,
  TaskAdminReadDto,
  TaskCreateDto,
  TaskFilterDto,
  TaskReadDto,
  TaskZoneCompleteDto,
} from '@/types/api';

function buildTaskQuery(filter: TaskFilterDto): string {
  const params = new URLSearchParams();

  if (filter.userId !== undefined) params.append('userId', String(filter.userId));
  if (filter.projectId !== undefined) params.append('projectId', String(filter.projectId));
  if (filter.title?.trim()) params.append('title', filter.title.trim());
  if (filter.description?.trim()) params.append('description', filter.description.trim());
  if (filter.search?.trim()) params.append('search', filter.search.trim());
  if (filter.priority) params.append('priority', filter.priority);
  if (filter.accentColor) params.append('accentColor', filter.accentColor);
  if (filter.dueDate) params.append('dueDate', filter.dueDate);
  if (filter.completedAt) params.append('completedAt', filter.completedAt);
  if (filter.createdAt) params.append('createdAt', filter.createdAt);

  params.append('isDeleted', String(Boolean(filter.isDeleted)));
  params.append('hasSubtasks', String(Boolean(filter.hasSubtasks)));
  params.append('hasLocation', String(Boolean(filter.hasLocation)));
  params.append('hasAttachment', String(Boolean(filter.hasAttachment)));
  params.append('page', String(filter.page ?? 1));
  params.append('pageSize', String(filter.pageSize ?? 10));

  return params.toString();
}

// Endpoints de tareas, subtareas y dashboard (/api/tasks, /api/dashboard)
export const tasksService = {
  getDashboard() {
    return apiRequest<DashboardDto>('/api/dashboard', {
      fallbackError: 'No se pudo cargar el panel.',
    });
  },

  getAll(filter: TaskFilterDto = {}) {
    const query = buildTaskQuery(filter);
    return apiRequest<PagedResult<TaskReadDto>>(`/api/tasks?${query}`, {
      fallbackError: 'No se pudieron cargar las tareas.',
    });
  },

  getById(id: number) {
    return apiRequest<TaskReadDto>(`/api/tasks/${id}`, {
      fallbackError: 'No se pudo cargar la tarea.',
    });
  },

  create(dto: TaskCreateDto) {
    return apiRequest<TaskReadDto>('/api/tasks', {
      method: 'POST',
      body: dto,
      fallbackError: 'No se pudo crear la tarea.',
    });
  },

  // Sube el único archivo adjunto permitido (máx. 10 MB) mediante multipart/form-data
  uploadAttachment(taskId: number, file: { uri: string; name: string; mimeType?: string }) {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || 'application/octet-stream',
    } as unknown as Blob);

    return apiRequest<TaskReadDto>(`/api/tasks/${taskId}/attachment`, {
      method: 'POST',
      formData,
      fallbackError: 'No se pudo subir el archivo adjunto.',
    });
  },

  // Completa la tarea; si tiene zona geográfica, envía las coordenadas GPS actuales
  complete(taskId: number, coords?: TaskZoneCompleteDto) {
    return apiRequest<void>(`/api/tasks/${taskId}/complete`, {
      method: 'PATCH',
      body: coords,
      fallbackError: 'No se pudo completar la tarea.',
    });
  },

  toggleSubtask(taskId: number, subtaskId: number) {
    return apiRequest<void>(`/api/tasks/${taskId}/subtasks/${subtaskId}/toggle`, {
      method: 'PATCH',
      fallbackError: 'No se pudo actualizar la subtarea.',
    });
  },

  softDelete(taskId: number) {
    return apiRequest<void>(`/api/tasks/${taskId}`, {
      method: 'DELETE',
      fallbackError: 'No se pudo mover la tarea a la papelera.',
    });
  },

  restore(taskId: number) {
    return apiRequest<void>(`/api/tasks/${taskId}/restore`, {
      method: 'PATCH',
      fallbackError: 'No se pudo restaurar la tarea.',
    });
  },

  getAllAdmin(filter: TaskFilterDto = {}) {
    const query = buildTaskQuery(filter);
    return apiRequest<PagedResult<TaskAdminReadDto>>(`/api/tasks/admin?${query}`, {
      fallbackError: 'No se pudieron cargar las tareas de administración.',
    });
  },

  hardDelete(taskId: number) {
    return apiRequest<void>(`/api/tasks/${taskId}/hard`, {
      method: 'DELETE',
      fallbackError: 'No se pudo eliminar la tarea permanentemente.',
    });
  },
};
