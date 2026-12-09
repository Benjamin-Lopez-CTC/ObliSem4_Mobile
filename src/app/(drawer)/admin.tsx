import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ConfirmModal } from '@/components/ConfirmModal';
import { ProjectCard } from '@/components/ProjectCard';
import { TaskCard } from '@/components/TaskCard';
import { AdminStatsPanel } from '@/components/AdminStatsPanel';
import { TaskDetailModal } from '@/components/TaskDetailModal';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import {
  getApiBaseUrl,
  getDefaultApiBaseUrl,
  resetApiBaseUrl,
  setApiBaseUrl,
  testApiConnection,
} from '@/services/config';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { usersService } from '@/services/usersService';
import { tokens } from '@/theme/tokens';
import type { PagedResult, ProjectReadDTO, TaskAdminReadDto, UserReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateTime } from '@/utils/format';

type AdminTab = 'stats' | 'users' | 'tasks' | 'projects' | 'server';
type ProjectTrashScope = 'all' | 'active' | 'deleted';

const PAGE_SIZE = 10;

export default function AdminScreen() {
  const router = useRouter();
  const { user, isAuthenticated, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const isAdmin = user?.role === 'Admin';

  // Redirige inmediatamente si el usuario no es administrador
  useEffect(() => {
    if (isAuthenticated && user && user.role !== 'Admin') {
      router.replace('/(drawer)' as never);
    }
  }, [isAuthenticated, user, router]);

  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  // Estado compartido: usuarios (usado también para filtrar tareas por usuario)
  const [users, setUsers] = useState<UserReadDto[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [userToToggleBlock, setUserToToggleBlock] = useState<UserReadDto | null>(null);
  const [isUpdatingBlock, setIsUpdatingBlock] = useState(false);

  // Estado pestaña Tareas
  const [tasksPaged, setTasksPaged] = useState<PagedResult<TaskAdminReadDto> | null>(null);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [taskSearchInput, setTaskSearchInput] = useState('');
  const [debouncedTaskSearch, setDebouncedTaskSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [tasksShowDeleted, setTasksShowDeleted] = useState(false);
  const [tasksPage, setTasksPage] = useState(1);
  const [selectedTask, setSelectedTask] = useState<TaskAdminReadDto | null>(null);
  const [taskToHardDelete, setTaskToHardDelete] = useState<TaskAdminReadDto | null>(null);
  const [isHardDeletingTask, setIsHardDeletingTask] = useState(false);

  // Estado pestaña Proyectos
  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [projectScope, setProjectScope] = useState<ProjectTrashScope>('all');
  const [projectToHardDelete, setProjectToHardDelete] = useState<ProjectReadDTO | null>(null);
  const [isHardDeletingProject, setIsHardDeletingProject] = useState(false);

  // Estado pestaña Servidor API
  const [activeBaseUrl, setActiveBaseUrl] = useState(getApiBaseUrl());
  const [urlInput, setUrlInput] = useState(getApiBaseUrl());
  const [isTestingServer, setIsTestingServer] = useState(false);
  const [isSavingServer, setIsSavingServer] = useState(false);
  const [serverFeedback, setServerFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const [statsRefreshKey, setStatsRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = taskSearchInput.trim();
      setDebouncedTaskSearch((prev) => {
        if (prev !== trimmed) setTasksPage(1);
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [taskSearchInput]);

  const loadUsers = useCallback(async () => {
    if (!isAuthenticated || !isAdmin) return;
    setIsLoadingUsers(true);
    setErrorMessage(null);
    try {
      const list = await usersService.getAllAdmin();
      setUsers(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron cargar los usuarios.'
      );
    } finally {
      setIsLoadingUsers(false);
    }
  }, [isAuthenticated, isAdmin]);

  const loadAdminTasks = useCallback(async () => {
    if (!isAuthenticated || !isAdmin) return;
    setIsLoadingTasks(true);
    setErrorMessage(null);
    try {
      const res = await tasksService.getAllAdmin({
        userId: selectedUserId ?? undefined,
        search: debouncedTaskSearch || undefined,
        isDeleted: tasksShowDeleted,
        sortBy: 'createdAt',
        sortDesc: true,
        page: tasksPage,
        pageSize: PAGE_SIZE,
      });
      setTasksPaged(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(err instanceof ApiError ? err.message : 'No se pudieron cargar las tareas.');
    } finally {
      setIsLoadingTasks(false);
    }
  }, [isAuthenticated, isAdmin, selectedUserId, debouncedTaskSearch, tasksShowDeleted, tasksPage]);

  const loadAdminProjects = useCallback(async () => {
    if (!isAuthenticated || !isAdmin) return;
    setIsLoadingProjects(true);
    setErrorMessage(null);
    try {
      const list = await projectsService.getAllAdmin();
      setProjects(list);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setErrorMessage(
        err instanceof ApiError ? err.message : 'No se pudieron cargar los proyectos.'
      );
    } finally {
      setIsLoadingProjects(false);
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (activeTab === 'tasks') {
      void loadAdminTasks();
    }
  }, [activeTab, loadAdminTasks]);

  useEffect(() => {
    if (activeTab === 'projects') {
      void loadAdminProjects();
    }
  }, [activeTab, loadAdminProjects]);

  useEffect(() => {
    if (activeTab === 'server') {
      const current = getApiBaseUrl();
      setActiveBaseUrl(current);
      setUrlInput(current);
      setServerFeedback(null);
    }
  }, [activeTab]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (activeTab === 'stats') setStatsRefreshKey((k) => k + 1);
      else if (activeTab === 'users') await loadUsers();
      else if (activeTab === 'tasks') await Promise.all([loadUsers(), loadAdminTasks()]);
      else if (activeTab === 'projects') await loadAdminProjects();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleConfirmToggleBlock = async () => {
    if (!userToToggleBlock || isUpdatingBlock) return;
    const nextBlocked = !userToToggleBlock.isBlocked;
    setIsUpdatingBlock(true);

    try {
      await usersService.updateBlocked(userToToggleBlock.id, nextBlocked);
      setUsers((prev) =>
        prev.map((u) => (u.id === userToToggleBlock.id ? { ...u, isBlocked: nextBlocked } : u))
      );
      toast.showSuccess(
        nextBlocked
          ? `Se bloqueó el acceso de ${userToToggleBlock.email}.`
          : `Se desbloqueó la cuenta de ${userToToggleBlock.email}.`
      );
      setUserToToggleBlock(null);
    } catch (err) {
      setUserToToggleBlock(null);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar el bloqueo.');
    } finally {
      setIsUpdatingBlock(false);
    }
  };

  const handleConfirmHardDeleteTask = async () => {
    if (!taskToHardDelete || isHardDeletingTask) return;
    setIsHardDeletingTask(true);

    try {
      await tasksService.hardDelete(taskToHardDelete.id);
      toast.showSuccess('Tarea eliminada permanentemente.');
      setTaskToHardDelete(null);
      notifyProjectsChanged();
      await loadAdminTasks();
    } catch (err) {
      setTaskToHardDelete(null);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo eliminar la tarea.');
    } finally {
      setIsHardDeletingTask(false);
    }
  };

  const handleConfirmHardDeleteProject = async () => {
    if (!projectToHardDelete || isHardDeletingProject) return;
    setIsHardDeletingProject(true);

    try {
      await projectsService.hardDelete(projectToHardDelete.id);
      toast.showSuccess('Proyecto eliminado permanentemente.');
      setProjectToHardDelete(null);
      notifyProjectsChanged();
      await loadAdminProjects();
    } catch (err) {
      setProjectToHardDelete(null);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo eliminar el proyecto.');
    } finally {
      setIsHardDeletingProject(false);
    }
  };

  const handleTestServer = async () => {
    setIsTestingServer(true);
    setServerFeedback(null);
    try {
      const res = await testApiConnection(urlInput);
      setServerFeedback(res);
    } finally {
      setIsTestingServer(false);
    }
  };

  const handleSaveServer = async () => {
    setIsSavingServer(true);
    setServerFeedback(null);
    try {
      const saved = await setApiBaseUrl(urlInput);
      setActiveBaseUrl(saved);
      setUrlInput(saved);
      toast.showSuccess(`URL guardada: ${saved}`);
    } finally {
      setIsSavingServer(false);
    }
  };

  const handleResetServer = async () => {
    setIsSavingServer(true);
    setServerFeedback(null);
    try {
      const restored = await resetApiBaseUrl();
      setActiveBaseUrl(restored);
      setUrlInput(restored);
      toast.showInfo(`URL restablecida a ${restored}`);
    } finally {
      setIsSavingServer(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const term = userSearch.trim().toLowerCase();
    if (!term) return users;
    return users.filter((u) => u.email.toLowerCase().includes(term) || String(u.id).includes(term));
  }, [users, userSearch]);

  const filteredProjects = useMemo(() => {
    const term = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projectScope === 'active' && p.isDeleted) return false;
      if (projectScope === 'deleted' && !p.isDeleted) return false;
      if (term && !p.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [projects, projectSearch, projectScope]);

  const projectsById = useMemo(() => {
    const map: Record<number, ProjectReadDTO> = {};
    for (const p of projects) map[p.id] = p;
    return map;
  }, [projects]);

  if (!isAdmin) {
    return null;
  }

  const taskItems = tasksPaged?.items ?? [];
  const totalTaskPages = Math.max(1, tasksPaged?.totalPagina ?? 1);

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={palette.ink}
          />
        }>
        {/* Encabezado */}
        <View
          className="flex-row items-center justify-between gap-2 pb-4"
          style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                Administración
              </Text>
              <View
                className="rounded px-2 py-0.5"
                style={{
                  backgroundColor: tokens.accents.purple.soft,
                  borderWidth: 1,
                  borderColor: tokens.accents.purple.border,
                }}>
                <Text
                  className="font-mono text-[10px] font-semibold"
                  style={{
                    color: isDark
                      ? tokens.accents.purple.textDark
                      : tokens.accents.purple.textLight,
                  }}>
                  ADMIN
                </Text>
              </View>
            </View>
            <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
              Gestión global de cuentas, borrado definitivo y servidor.
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/(drawer)' as never)}
            className="min-h-[40px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="arrow-back" size={15} color={palette.ink} />
            <Text className="text-xs font-medium text-ink dark:text-ink-dark">Panel</Text>
          </Pressable>
        </View>

                {/* Pestañas segmentadas */}
        <View className="rounded-lg border border-hairline bg-elevated p-1 dark:border-hairline-dark dark:bg-elevated-dark">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 4 }}>
            {(
              [
                { key: 'stats', label: 'Estadísticas' },
                { key: 'users', label: 'Usuarios' },
                { key: 'tasks', label: 'Tareas' },
                { key: 'projects', label: 'Proyectos' },
                { key: 'server', label: 'Servidor' },
              ] as { key: AdminTab; label: string }[]
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => {
                    setErrorMessage(null);
                    setActiveTab(tab.key);
                  }}
                  className={`min-h-[40px] items-center justify-center rounded-md border px-3.5 ${
                    active
                      ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                      : 'border-transparent'
                  }`}>
                  <Text
                    className={`text-xs font-medium ${
                      active ? 'text-ink dark:text-ink-dark' : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {errorMessage ? (
          <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
            <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
            <Pressable onPress={() => void handleRefresh()}>
              <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                Reintentar
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* ==================== PESTAÑA 0: ESTADÍSTICAS ==================== */}
        {activeTab === 'stats' ? (
          <AdminStatsPanel
            refreshKey={statsRefreshKey}
            onSelectUserTasks={(uid) => {
              setSelectedUserId(uid);
              setTasksPage(1);
              setActiveTab('tasks');
            }}
          />
        ) : null}

        {/* ==================== PESTAÑA 1: USUARIOS ==================== */}
        {activeTab === 'users' ? (
          <View className="gap-3">
            <View className="min-h-[44px] flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
              <Ionicons name="search-outline" size={17} color={palette.mutedText} />
              <TextInput
                value={userSearch}
                onChangeText={setUserSearch}
                placeholder="Filtrar usuarios por email o ID..."
                placeholderTextColor={palette.mutedText}
                className="flex-1 px-2 text-sm text-ink dark:text-ink-dark"
              />
              {userSearch.length > 0 ? (
                <Pressable hitSlop={8} onPress={() => setUserSearch('')}>
                  <Ionicons name="close-circle" size={17} color={palette.mutedText} />
                </Pressable>
              ) : null}
            </View>

            {isLoadingUsers && users.length === 0 ? (
              <View className="items-center py-10">
                <ActivityIndicator size="small" color={palette.ink} />
              </View>
            ) : filteredUsers.length === 0 ? (
              <View className="items-center rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  No se encontraron usuarios.
                </Text>
              </View>
            ) : (
              <View className="gap-2.5">
                {filteredUsers.map((u) => {
                  const isSelf = u.id === user?.id;
                  const isUserAdmin = u.role === 'Admin';

                  return (
                    <View
                      key={u.id}
                      className="gap-3 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                      <View className="flex-row items-start justify-between gap-2">
                        <View className="flex-1 gap-1">
                          <Text
                            numberOfLines={1}
                            className="text-sm font-semibold text-ink dark:text-ink-dark">
                            {u.email}
                          </Text>
                          <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                            ID #{u.id} · Alta {formatDateTime(u.createdAt)}
                          </Text>
                        </View>

                        <View className="flex-row items-center gap-1.5">
                          {u.isBlocked ? (
                            <View
                              className="rounded px-2 py-0.5"
                              style={{
                                backgroundColor: palette.dangerSoft,
                                borderWidth: 1,
                                borderColor: palette.dangerBorder,
                              }}>
                              <Text className="font-mono text-[10px] font-semibold text-danger dark:text-danger-dark">
                                Bloqueado
                              </Text>
                            </View>
                          ) : null}

                          <View
                            className="rounded px-2 py-0.5"
                            style={{
                              backgroundColor: isUserAdmin
                                ? tokens.accents.purple.soft
                                : tokens.accents.neutral.soft,
                              borderWidth: 1,
                              borderColor: isUserAdmin
                                ? tokens.accents.purple.border
                                : tokens.accents.neutral.border,
                            }}>
                            <Text
                              className="font-mono text-[10px] font-medium"
                              style={{
                                color: isUserAdmin
                                  ? isDark
                                    ? tokens.accents.purple.textDark
                                    : tokens.accents.purple.textLight
                                  : isDark
                                    ? tokens.accents.neutral.textDark
                                    : tokens.accents.neutral.textLight,
                              }}>
                              {u.role}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View
                        className="flex-row items-center justify-between gap-2 pt-2.5"
                        style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                        <Pressable
                          onPress={() => {
                            setSelectedUserId(u.id);
                            setTasksPage(1);
                            setActiveTab('tasks');
                          }}
                          className="min-h-[38px] flex-row items-center gap-1.5 rounded-md border border-hairline bg-elevated px-3 dark:border-hairline-dark dark:bg-elevated-dark">
                          <Ionicons name="list-outline" size={15} color={palette.ink} />
                          <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                            Ver tareas
                          </Text>
                        </Pressable>

                        {isSelf ? (
                          <View className="rounded border border-dashed border-hairline-strong px-2.5 py-1.5 dark:border-hairline-strong-dark">
                            <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                              Tu cuenta actual
                            </Text>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => setUserToToggleBlock(u)}
                            className="min-h-[38px] flex-row items-center gap-1.5 rounded-md px-3"
                            style={{
                              backgroundColor: u.isBlocked
                                ? tokens.accents.green.soft
                                : palette.dangerSoft,
                              borderWidth: 1,
                              borderColor: u.isBlocked
                                ? tokens.accents.green.border
                                : palette.dangerBorder,
                            }}>
                            <Ionicons
                              name={u.isBlocked ? 'lock-open-outline' : 'ban-outline'}
                              size={15}
                              color={
                                u.isBlocked
                                  ? isDark
                                    ? tokens.accents.green.textDark
                                    : tokens.accents.green.textLight
                                  : palette.danger
                              }
                            />
                            <Text
                              className="text-xs font-medium"
                              style={{
                                color: u.isBlocked
                                  ? isDark
                                    ? tokens.accents.green.textDark
                                    : tokens.accents.green.textLight
                                  : palette.danger,
                              }}>
                              {u.isBlocked ? 'Desbloquear' : 'Bloquear'}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {/* ==================== PESTAÑA 2: TAREAS ==================== */}
        {activeTab === 'tasks' ? (
          <View className="gap-3">
            {/* Buscador + selector Activas / En papelera */}
            <View className="min-h-[44px] flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
              <Ionicons name="search-outline" size={17} color={palette.mutedText} />
              <TextInput
                value={taskSearchInput}
                onChangeText={setTaskSearchInput}
                placeholder="Buscar tareas de cualquier usuario..."
                placeholderTextColor={palette.mutedText}
                className="flex-1 px-2 text-sm text-ink dark:text-ink-dark"
              />
              {taskSearchInput.length > 0 ? (
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    setTaskSearchInput('');
                    setDebouncedTaskSearch('');
                    setTasksPage(1);
                  }}>
                  <Ionicons name="close-circle" size={17} color={palette.mutedText} />
                </Pressable>
              ) : null}
            </View>

            {/* Filtro por usuario */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}>
              <Pressable
                onPress={() => {
                  setSelectedUserId(null);
                  setTasksPage(1);
                }}
                className={`min-h-[34px] items-center justify-center rounded-md border px-3 ${
                  selectedUserId === null
                    ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                    : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                }`}>
                <Text
                  className={`text-xs font-medium ${
                    selectedUserId === null
                      ? 'text-primary-text dark:text-primary-text-dark'
                      : 'text-subtext dark:text-subtext-dark'
                  }`}>
                  Todos los usuarios
                </Text>
              </Pressable>

              {users.map((u) => {
                const active = selectedUserId === u.id;
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => {
                      setSelectedUserId(active ? null : u.id);
                      setTasksPage(1);
                    }}
                    className={`min-h-[34px] items-center justify-center rounded-md border px-3 ${
                      active
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                    }`}>
                    <Text
                      className={`text-xs font-medium ${
                        active
                          ? 'text-primary-text dark:text-primary-text-dark'
                          : 'text-ink dark:text-ink-dark'
                      }`}>
                      {u.email}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Activas vs Papelera */}
            <View className="flex-row gap-2">
              {[
                { label: 'Activas', deleted: false },
                { label: 'En papelera', deleted: true },
              ].map((scope) => {
                const active = tasksShowDeleted === scope.deleted;
                return (
                  <Pressable
                    key={scope.label}
                    onPress={() => {
                      setTasksShowDeleted(scope.deleted);
                      setTasksPage(1);
                    }}
                    className={`min-h-[36px] flex-1 items-center justify-center rounded-md border ${
                      active
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                    }`}>
                    <Text
                      className={`text-xs font-medium ${
                        active
                          ? 'text-primary-text dark:text-primary-text-dark'
                          : 'text-subtext dark:text-subtext-dark'
                      }`}>
                      {scope.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {isLoadingTasks && !tasksPaged ? (
              <View className="items-center py-10">
                <ActivityIndicator size="small" color={palette.ink} />
              </View>
            ) : taskItems.length === 0 ? (
              <View className="items-center rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Sin tareas para mostrar.
                </Text>
              </View>
            ) : (
              <View className="gap-2.5">
                {taskItems.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    project={task.idProject ? (projectsById[task.idProject] ?? null) : null}
                    creatorEmail={task.creatorEmail}
                    readOnly
                    onPress={() => setSelectedTask(task)}
                    footerSlot={
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                          ID #{task.id} {task.isDeleted ? '· En papelera' : ''}
                        </Text>
                        <Pressable
                          onPress={() => setTaskToHardDelete(task)}
                          className="min-h-[38px] flex-row items-center gap-1.5 rounded-md px-3"
                          style={{
                            backgroundColor: palette.dangerSoft,
                            borderWidth: 1,
                            borderColor: palette.dangerBorder,
                          }}>
                          <Ionicons name="trash-bin-outline" size={14} color={palette.danger} />
                          <Text className="text-xs font-medium text-danger dark:text-danger-dark">
                            Eliminar permanente
                          </Text>
                        </Pressable>
                      </View>
                    }
                  />
                ))}
              </View>
            )}

            {totalTaskPages > 1 ? (
              <View
                className="mt-1 flex-row items-center justify-between pt-3"
                style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                <Pressable
                  disabled={tasksPage <= 1 || isLoadingTasks}
                  onPress={() => setTasksPage((p) => Math.max(1, p - 1))}
                  className="min-h-[42px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark"
                  style={{ opacity: tasksPage <= 1 ? 0.45 : 1 }}>
                  <Ionicons name="chevron-back" size={15} color={palette.ink} />
                  <Text className="text-xs font-medium text-ink dark:text-ink-dark">Anterior</Text>
                </Pressable>

                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Página {tasksPage} de {totalTaskPages}
                </Text>

                <Pressable
                  disabled={tasksPage >= totalTaskPages || isLoadingTasks}
                  onPress={() => setTasksPage((p) => Math.min(totalTaskPages, p + 1))}
                  className="min-h-[42px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark"
                  style={{ opacity: tasksPage >= totalTaskPages ? 0.45 : 1 }}>
                  <Text className="text-xs font-medium text-ink dark:text-ink-dark">Siguiente</Text>
                  <Ionicons name="chevron-forward" size={15} color={palette.ink} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* ==================== PESTAÑA 3: PROYECTOS ==================== */}
        {activeTab === 'projects' ? (
          <View className="gap-3">
            <View className="min-h-[44px] flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
              <Ionicons name="search-outline" size={17} color={palette.mutedText} />
              <TextInput
                value={projectSearch}
                onChangeText={setProjectSearch}
                placeholder="Filtrar proyectos por nombre..."
                placeholderTextColor={palette.mutedText}
                className="flex-1 px-2 text-sm text-ink dark:text-ink-dark"
              />
              {projectSearch.length > 0 ? (
                <Pressable hitSlop={8} onPress={() => setProjectSearch('')}>
                  <Ionicons name="close-circle" size={17} color={palette.mutedText} />
                </Pressable>
              ) : null}
            </View>

            <View className="flex-row gap-2">
              {(
                [
                  { key: 'all', label: 'Todos' },
                  { key: 'active', label: 'Activos' },
                  { key: 'deleted', label: 'En papelera' },
                ] as { key: ProjectTrashScope; label: string }[]
              ).map((item) => {
                const active = projectScope === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setProjectScope(item.key)}
                    className={`min-h-[36px] flex-1 items-center justify-center rounded-md border ${
                      active
                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                        : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                    }`}>
                    <Text
                      className={`text-xs font-medium ${
                        active
                          ? 'text-primary-text dark:text-primary-text-dark'
                          : 'text-subtext dark:text-subtext-dark'
                      }`}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {isLoadingProjects && projects.length === 0 ? (
              <View className="items-center py-10">
                <ActivityIndicator size="small" color={palette.ink} />
              </View>
            ) : filteredProjects.length === 0 ? (
              <View className="items-center rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Sin proyectos para mostrar.
                </Text>
              </View>
            ) : (
              <View className="gap-3">
                {filteredProjects.map((proj) => (
                  <View key={proj.id} className="gap-2">
                    <ProjectCard project={proj} />
                    <View className="flex-row items-center justify-between px-1">
                      <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                        ID #{proj.id} {proj.isDeleted ? '· En papelera' : '· Activo'}
                      </Text>
                      <Pressable
                        onPress={() => setProjectToHardDelete(proj)}
                        className="min-h-[36px] flex-row items-center gap-1.5 rounded-md px-3"
                        style={{
                          backgroundColor: palette.dangerSoft,
                          borderWidth: 1,
                          borderColor: palette.dangerBorder,
                        }}>
                        <Ionicons name="trash-bin-outline" size={14} color={palette.danger} />
                        <Text className="text-xs font-medium text-danger dark:text-danger-dark">
                          Eliminar permanente
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {/* ==================== PESTAÑA 4: SERVIDOR API ==================== */}
        {activeTab === 'server' ? (
          <View className="gap-4 rounded-xl border border-hairline bg-surface p-4 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="gap-1">
              <Text className="text-base font-semibold text-ink dark:text-ink-dark">
                Servidor API dinámico
              </Text>
              <Text className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                Cambiá la IP o URL base del backend en tiempo real sin necesidad de recompilar la
                aplicación.
              </Text>
            </View>

            <View className="gap-2 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-xs text-subtext dark:text-subtext-dark">URL activa</Text>
                <Text className="font-mono text-xs font-medium text-ink dark:text-ink-dark">
                  {activeBaseUrl}
                </Text>
              </View>
              <View
                className="flex-row items-center justify-between gap-2 pt-2"
                style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                <Text className="text-xs text-subtext dark:text-subtext-dark">Por defecto</Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {getDefaultApiBaseUrl()}
                </Text>
              </View>
            </View>

            <View className="gap-1.5">
              <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Nueva URL del servidor
              </Text>
              <TextInput
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder="http://192.168.1.6:5026"
                placeholderTextColor={palette.mutedText}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                className="min-h-[46px] rounded-md border border-hairline bg-elevated px-3.5 font-mono text-sm text-ink dark:border-hairline-dark dark:bg-elevated-dark dark:text-ink-dark"
              />
            </View>

            {serverFeedback ? (
              <View
                className="rounded-md p-3"
                style={{
                  backgroundColor: serverFeedback.ok
                    ? tokens.accents.green.soft
                    : palette.dangerSoft,
                  borderWidth: 1,
                  borderColor: serverFeedback.ok
                    ? tokens.accents.green.border
                    : palette.dangerBorder,
                }}>
                <Text
                  className="text-xs leading-5"
                  style={{
                    color: serverFeedback.ok
                      ? isDark
                        ? tokens.accents.green.textDark
                        : tokens.accents.green.textLight
                      : palette.danger,
                  }}>
                  {serverFeedback.message}
                </Text>
              </View>
            ) : null}

            <View className="flex-row flex-wrap items-center gap-2">
              <Pressable
                disabled={isTestingServer || isSavingServer}
                onPress={() => void handleTestServer()}
                className="min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-md border border-hairline bg-elevated px-3.5 dark:border-hairline-dark dark:bg-elevated-dark">
                {isTestingServer ? (
                  <ActivityIndicator size="small" color={palette.ink} />
                ) : (
                  <Ionicons name="pulse-outline" size={16} color={palette.ink} />
                )}
                <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                  Probar conexión
                </Text>
              </Pressable>

              <Pressable
                disabled={isTestingServer || isSavingServer}
                onPress={() => void handleResetServer()}
                className="min-h-[44px] items-center justify-center rounded-md border border-hairline bg-elevated px-3.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <Text className="text-xs font-medium text-subtext dark:text-subtext-dark">
                  Restablecer
                </Text>
              </Pressable>

              <Pressable
                disabled={isTestingServer || isSavingServer}
                onPress={() => void handleSaveServer()}
                className="min-h-[44px] flex-1 flex-row items-center justify-center gap-1.5 rounded-md bg-primary-bg px-4 dark:bg-primary-bg-dark">
                <Ionicons name="save-outline" size={15} color={palette.primaryText} />
                <Text className="text-xs font-semibold text-primary-text dark:text-primary-text-dark">
                  Guardar URL
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Modal de detalle en modo solo lectura para inspección de Admin */}
      <TaskDetailModal
        visible={selectedTask !== null}
        task={selectedTask}
        project={selectedTask?.idProject ? (projectsById[selectedTask.idProject] ?? null) : null}
        creatorEmail={selectedTask?.creatorEmail ?? null}
        readOnly
        onClose={() => setSelectedTask(null)}
        onChanged={() => void loadAdminTasks()}
      />

      {/* Confirmación de bloqueo / desbloqueo de usuario */}
      <ConfirmModal
        visible={userToToggleBlock !== null}
        title={
          userToToggleBlock?.isBlocked
            ? 'Desbloquear acceso de usuario'
            : 'Bloquear acceso de usuario'
        }
        message={
          userToToggleBlock
            ? userToToggleBlock.isBlocked
              ? `"${userToToggleBlock.email}" podrá volver a iniciar sesión y utilizar la aplicación.`
              : `"${userToToggleBlock.email}" no podrá iniciar sesión y cualquier sesión activa se cerrará automáticamente.`
            : ''
        }
        confirmLabel={userToToggleBlock?.isBlocked ? 'Desbloquear' : 'Bloquear usuario'}
        variant={userToToggleBlock?.isBlocked ? 'primary' : 'danger'}
        isLoading={isUpdatingBlock}
        onCancel={() => setUserToToggleBlock(null)}
        onConfirm={() => void handleConfirmToggleBlock()}
      />

      {/* Confirmación de borrado permanente de tarea */}
      <ConfirmModal
        visible={taskToHardDelete !== null}
        title="Eliminar tarea permanentemente"
        message={
          taskToHardDelete
            ? `"${taskToHardDelete.title}" se borrará de forma irreversible de la base de datos (incluyendo su archivo adjunto en la nube, si tuviera).`
            : ''
        }
        confirmLabel="Eliminar permanente"
        variant="danger"
        isLoading={isHardDeletingTask}
        onCancel={() => setTaskToHardDelete(null)}
        onConfirm={() => void handleConfirmHardDeleteTask()}
      />

      {/* Confirmación de borrado permanente de proyecto */}
      <ConfirmModal
        visible={projectToHardDelete !== null}
        title="Eliminar proyecto permanentemente"
        message={
          projectToHardDelete
            ? `"${projectToHardDelete.name}" se borrará de forma irreversible. Sus tareas vinculadas quedarán sin proyecto asignado.`
            : ''
        }
        confirmLabel="Eliminar permanente"
        variant="danger"
        isLoading={isHardDeletingProject}
        onCancel={() => setProjectToHardDelete(null)}
        onConfirm={() => void handleConfirmHardDeleteProject()}
      />
    </View>
  );
}
