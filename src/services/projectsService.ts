import { apiRequest } from './apiClient';
import { toDateOnlyString } from '@/utils/format';
import type {
  AccentColor,
  ProjectCreateDTO,
  ProjectFilterDto,
  ProjectReadDTO,
  ProjectStatus,
  ProjectStatusDTO,
} from '@/types/api';

// Calcula el estado automático del proyecto según tareas completadas y fecha de inicio.
// "Archivado" es manual y se preserva salvo que se pida ignorarlo (al desarchivar).
export function computeAutoProjectStatus(
  project: ProjectReadDTO,
  options?: { ignoreArchived?: boolean; todayStr?: string }
): ProjectStatus {
  if (!options?.ignoreArchived && project.status === 'Archivado') {
    return 'Archivado';
  }

  const today = options?.todayStr ?? toDateOnlyString(new Date());

  if (project.tasksCount > 0 && project.completeTasks >= project.tasksCount) {
    return 'Completado';
  }

  if (
    project.completeTasks > 0 ||
    (Boolean(project.startDate) && (project.startDate as string) <= today)
  ) {
    return 'En progreso';
  }

  return 'Pendiente';
}

// Indica si pasó la fecha de fin sin haberse completado todas las tareas (sin autocompletar).
export function isProjectOverdue(project: ProjectReadDTO, todayStr?: string): boolean {
  if (project.status === 'Completado' || project.status === 'Archivado') {
    return false;
  }
  if (!project.endDate) {
    return false;
  }
  const today = todayStr ?? toDateOnlyString(new Date());
  return project.endDate < today;
}

async function reconcileProjectObject(project: ProjectReadDTO): Promise<ProjectReadDTO> {
  if (project.isDeleted || project.status === 'Archivado') {
    return project;
  }
  const expected = computeAutoProjectStatus(project);
  if (expected === project.status) {
    return project;
  }
  try {
    const dto: ProjectStatusDTO = { status: expected };
    await apiRequest<void>(`/api/projects/${project.id}/status`, {
      method: 'PATCH',
      body: dto,
      fallbackError: 'No se pudo sincronizar el estado del proyecto.',
    });
    return { ...project, status: expected };
  } catch {
    return project;
  }
}

// Endpoints de proyectos (/api/projects)
export const projectsService = {
  async getAll(filter: ProjectFilterDto = {}) {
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

    const list = await apiRequest<ProjectReadDTO[]>(`/api/projects?${params.toString()}`, {
      fallbackError: 'No se pudieron cargar los proyectos.',
    });

    if (filter.isDeleted) {
      return list;
    }

    const reconciled = await Promise.all(list.map(reconcileProjectObject));
    return filter.status ? reconciled.filter((p) => p.status === filter.status) : reconciled;
  },

  async getById(id: number) {
    const project = await apiRequest<ProjectReadDTO>(`/api/projects/${id}`, {
      fallbackError: 'No se pudo cargar el proyecto.',
    });
    return reconcileProjectObject(project);
  },

  // Recalcula y sincroniza el estado automático de un proyecto tras cambios en sus tareas
  async reconcileById(id: number) {
    try {
      await this.getById(id);
    } catch {
      // Silencioso para no bloquear acciones de tareas si falla el refresco
    }
  },

  // Desarchiva restaurando el estado automático que le corresponde actualmente
  async unarchive(project: ProjectReadDTO) {
    const targetStatus = computeAutoProjectStatus(project, { ignoreArchived: true });
    await this.updateStatus(project.id, targetStatus);
    return targetStatus;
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
