// Contratos TypeScript alineados exactamente con API_CONTRACT.md

export type UserRole = 'User' | 'Admin';
export type ThemePreference = 'light' | 'dark' | null;
export type TaskPriority = 'low' | 'high';
export type AccentColor = 'red' | 'blue' | 'green' | 'yellow' | 'purple' | 'orange';
export type ProjectCreateStatus = 'Pendiente' | 'En progreso';
export type ProjectStatus = 'Pendiente' | 'En progreso' | 'Completado' | 'Archivado';

export interface UserReadDto {
  id: number;
  email: string;
  role: UserRole;
  theme: ThemePreference;
  isBlocked: boolean;
  createdAt: string;
}

export interface AuthResponseDto {
  token: string;
  expiresAt: string;
  user: UserReadDto;
}

export interface UserLoginDto {
  email: string;
  password: string;
}

export interface UserRegisterDto {
  email: string;
  password: string;
}

export interface UserThemeDto {
  theme: ThemePreference;
}

export interface UserBlockDto {
  isBlocked: boolean;
}

export interface ProjectReadDTO {
  id: number;
  name: string;
  description: string | null;
  status: ProjectStatus;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  accentColor: AccentColor | null;
  isDeleted: boolean;
  createdAt: string;
  tasksCount: number;
  completeTasks: number;
  progressPercent: number;
}

export interface ProjectCreateDTO {
  name: string;
  description?: string | null;
  status: ProjectCreateStatus;
  startDate?: string | null;
  endDate?: string | null;
  accentColor?: AccentColor | null;
}

export interface ProjectStatusDTO {
  status: ProjectStatus;
}

export interface ProjectFilterDto {
  name?: string;
  description?: string;
  status?: ProjectStatus | '';
  startDate?: string;
  endDate?: string;
  accentColor?: AccentColor | null;
  isDeleted?: boolean;
  sortBy?: 'name' | 'status' | 'startDate' | 'endDate' | 'createdAt';
  sortDesc?: boolean;
}

export interface SubtaskReadDto {
  id: number;
  description: string;
  isCompleted: boolean;
}

export interface TaskReadDto {
  id: number;
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  completedAt: string | null;
  isDeleted: boolean;
  dueEmailSent: boolean;
  accentColor: AccentColor | null;
  createdAt: string;
  idProject: number | null;
  zoneLatitude: number | null;
  zoneLongitude: number | null;
  zoneRadiusMeters: number | null;
  zoneAddress: string | null;
  attachmentKey: string | null;
  attachmentName: string | null;
  attachmentType: string | null;
  attachmentUrl: string | null;
  subtasks: SubtaskReadDto[];
  subtasksCount: number;
  completedSubtasks: number;
  progressPercent: number;
}

export interface TaskAdminReadDto extends TaskReadDto {
  creatorEmail: string;
}

export interface TaskCreateDto {
  title: string;
  description?: string | null;
  priority: TaskPriority;
  projectId?: number | null;
  dueDate?: string | null;
  accentColor?: AccentColor | null;
  zoneLatitude?: number | null;
  zoneLongitude?: number | null;
  zoneRadiusMeters?: number | null;
  zoneAddress?: string | null;
  subtasks?: string[] | null;
}

export interface TaskZoneCompleteDto {
  zoneLatitude: number;
  zoneLongitude: number;
}

export type TaskSortBy = 'name' | 'priority' | 'dueDate' | 'createdAt' | 'completedAt';

export interface TaskFilterDto {
  userId?: number;
  projectId?: number;
  title?: string;
  description?: string;
  search?: string;
  priority?: TaskPriority | '';
  accentColor?: AccentColor | null;
  dueDate?: string;
  completedAt?: string;
  createdAt?: string;
  isDeleted?: boolean;
  hasSubtasks?: boolean;
  hasLocation?: boolean;
  hasAttachment?: boolean;
  sortBy?: TaskSortBy;
  sortDesc?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PagedResult<T> {
  page: number;
  pageSize: number;
  total: number;
  items: T[];
  totalPagina: number;
}

export interface DashboardStatsDto {
  completed: number;
  pending: number;
  overdue: number;
  onTimePercent: number;
}

export interface DashboardDto {
  today: TaskReadDto[];
  todayCount: number;
  upcoming: TaskReadDto[];
  upcomingCount: number;
  overdue: TaskReadDto[];
  overdueCount: number;
  stats: DashboardStatsDto | null;
}
