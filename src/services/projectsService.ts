import { apiRequest } from './apiClient';
import type {
  AccentColor,
  ProjectCreateDTO,
  ProjectFilterDto,
  ProjectReadDTO,
  ProjectStatus,
  ProjectStatusDTO,
} from '@/types/api';

// Endpoints de proyectos (/api/projects)
export const projectsService = {
  getAll(filter: ProjectFilterDto = {}) {
    const params = new URLSearchParams();
    params.append('isDeleted', String(Boolean(filter.isDeleted)));
    params.append('sortDesc', String(filter.sortDesc ?? true));

    if (filter.name?.trim()) params.append('name', filter.name.trim());
    if (filter.description?.trim()) params.append('description', filter.description.trim());
    if (filter.status) params.append('status', filter.status);
    if (filter.startDate) params.append('startDate', filter.startDate);
    if (filter.endDate) params.append('endDate', filter.endDate);
    if (filter.accentColor) params.append('accentColor', filter.accentColor);
    if (filter.sortBy) params.append('sortBy', filter.sortBy);

    return apiRequest<ProjectReadDTO[]>(`/api/projects?${params.toString()}`, {
      fallbackError: 'No se pudieron cargar los proyectos.',
    });
  },

  getById(id: number) {
    return apiRequest<ProjectReadDTO>(`/api/projects/${id}`, {
      fallbackError: 'No se pudo cargar el proyecto.',
    });
  },

  create(dto: ProjectCreateDTO) {
    return apiRequest<ProjectReadDTO>('/api/projects', {
      method: 'POST',
      body: dto,
      fallbackError: 'No se pudo crear el proyecto.',
    });
  },

  updateStatus(id: number, status: ProjectStatus) {
    const dto: ProjectStatusDTO = { status };
    return apiRequest<void>(`/api/projects/${id}/status`, {
      method: 'PATCH',
      body: dto,
      fallbackError: 'No se pudo actualizar el estado del proyecto.',
    });
  },

  updateColor(id: number, color: AccentColor | null) {
    const path = color
      ? `/api/projects/${id}/color?color=${encodeURIComponent(color)}`
      : `/api/projects/${id}/color`;

    return apiRequest<void>(path, {
      method: 'PATCH',
      fallbackError: 'No se pudo actualizar el color del proyecto.',
    });
  },

  softDelete(id: number) {
    return apiRequest<void>(`/api/projects/${id}`, {
      method: 'DELETE',
      fallbackError: 'No se pudo mover el proyecto a la papelera.',
    });
  },

  restore(id: number) {
    return apiRequest<void>(`/api/projects/${id}/restore`, {
      method: 'PATCH',
      fallbackError: 'No se pudo restaurar el proyecto.',
    });
  },

  getAllAdmin() {
    return apiRequest<ProjectReadDTO[]>('/api/projects/admin', {
      fallbackError: 'No se pudieron cargar los proyectos de administración.',
    });
  },

  hardDelete(id: number) {
    return apiRequest<void>(`/api/projects/${id}/hard`, {
      method: 'DELETE',
      fallbackError: 'No se pudo eliminar el proyecto permanentemente.',
    });
  },
};
