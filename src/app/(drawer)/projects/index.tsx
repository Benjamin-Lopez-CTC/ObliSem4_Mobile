import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
import { CreateProjectModal } from '@/components/CreateProjectModal';
import { triggerCollapsibleLayout } from '@/components/MotionPrimitives';
import { ProjectCard } from '@/components/ProjectCard';
import { ListSkeleton } from '@/components/SkeletonLoader';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import {
  cancelProjectNotifications,
  scheduleProjectReminder,
} from '@/services/notificationsService';
import { projectsService } from '@/services/projectsService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { AccentColor, ProjectFilterDto, ProjectReadDTO, ProjectStatus } from '@/types/api';
import { ApiError } from '@/utils/errors';

type ProjectSortBy = NonNullable<ProjectFilterDto['sortBy']>;

const ALLOWED_ACCENTS: AccentColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
const STATUS_CYCLE: ProjectStatus[] = ['Pendiente', 'En progreso', 'Completado', 'Archivado'];
const SORT_OPTIONS: { key: ProjectSortBy; label: string }[] = [
  { key: 'createdAt', label: 'Creación' },
  { key: 'name', label: 'Nombre' },
  { key: 'status', label: 'Estado' },
  { key: 'startDate', label: 'Inicio' },
  { key: 'endDate', label: 'Fin' },
];

export default function ProjectsScreen() {
  const router = useRouter();
  const { isAuthenticated, projectsVersion, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Búsqueda y filtros
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | ''>('');
  const [accentFilter, setAccentFilter] = useState<AccentColor | null>(null);

  // Ordenamiento
  const [sortBy, setSortBy] = useState<ProjectSortBy>('createdAt');
  const [sortDesc, setSortDesc] = useState(true);

  // Acciones y modales
  const [busyProjectIds, setBusyProjectIds] = useState<Record<number, boolean>>({});
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<ProjectReadDTO | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadProjects = useCallback(
    async (refresh = false) => {
      if (!isAuthenticated) return;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMessage(null);

      try {
        const list = await projectsService.getAll({
          name: debouncedSearch || undefined,
          status: statusFilter || undefined,
          accentColor: accentFilter ?? undefined,
          isDeleted: false,
          sortBy,
          sortDesc,
        });
        setProjects(list);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return;
        setErrorMessage(
          err instanceof ApiError ? err.message : 'No se pudieron cargar los proyectos.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthenticated, debouncedSearch, statusFilter, accentFilter, sortBy, sortDesc]
  );

  useEffect(() => {
    void loadProjects(false);
  }, [loadProjects, projectsVersion]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (statusFilter) count++;
    if (accentFilter) count++;
    return count;
  }, [statusFilter, accentFilter]);

  const handleToggleArchive = async (project: ProjectReadDTO) => {
    if (busyProjectIds[project.id]) return;

    setBusyProjectIds((prev) => ({ ...prev, [project.id]: true }));
    try {
      if (project.status === 'Archivado') {
        const restored = await projectsService.unarchive(project);
        void scheduleProjectReminder({ ...project, status: restored });
        toast.showSuccess(`Proyecto desarchivado (${restored}).`);
      } else {
        await projectsService.updateStatus(project.id, 'Archivado');
        void cancelProjectNotifications(project.id);
        toast.showSuccess('Proyecto archivado.');
      }
      notifyProjectsChanged();
      await loadProjects(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setBusyProjectIds((prev) => {
        const next = { ...prev };
        delete next[project.id];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete || isDeleting) return;
    setIsDeleting(true);

    try {
      await projectsService.softDelete(projectToDelete.id);
      void cancelProjectNotifications(projectToDelete.id);
      toast.showSuccess('Proyecto movido a la papelera.');
      setProjectToDelete(null);
      notifyProjectsChanged();
      await loadProjects(true);
    } catch (err) {
      setProjectToDelete(null);
      if (err instanceof ApiError && err.status === 401) return;
      toast.showError(
        err instanceof ApiError ? err.message : 'No se pudo mover el proyecto a la papelera.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadProjects(true)}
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
                Proyectos
              </Text>
              <View className="rounded border border-hairline bg-surface px-2 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {projects.length}
                </Text>
              </View>
            </View>
            <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
              Organizá tus tareas por objetivo, color y fechas.
            </Text>
          </View>

          <Pressable
            onPress={() => setIsCreateOpen(true)}
            className="min-h-[44px] flex-row items-center justify-center rounded-md bg-primary-bg px-3.5 active:opacity-80 dark:bg-primary-bg-dark">
            <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
              + Nuevo proyecto
            </Text>
          </Pressable>
        </View>

        {/* Búsqueda + botón de filtros */}
        <View className="flex-row items-center gap-2">
          <View className="min-h-[46px] flex-1 flex-row items-center rounded-lg border border-hairline bg-surface px-3 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="search-outline" size={18} color={palette.mutedText} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Buscar proyecto por nombre..."
              placeholderTextColor={palette.mutedText}
              returnKeyType="search"
              className="flex-1 px-2.5 text-sm text-ink dark:text-ink-dark"
            />
            {searchInput.length > 0 ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}>
                <Ionicons name="close-circle" size={18} color={palette.mutedText} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              triggerCollapsibleLayout();
              setFiltersOpen((v) => !v);
            }}
            className={`min-h-[46px] flex-row items-center justify-center gap-1.5 rounded-lg border px-3.5 ${
              filtersOpen || activeFiltersCount > 0
                ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
            }`}>
            <Ionicons
              name="options-outline"
              size={18}
              color={filtersOpen || activeFiltersCount > 0 ? palette.primaryText : palette.ink}
            />
            {activeFiltersCount > 0 ? (
              <Text className="font-mono text-xs font-semibold text-primary-text dark:text-primary-text-dark">
                {activeFiltersCount}
              </Text>
            ) : null}
          </Pressable>
        </View>

        {/* Barra de ordenamiento */}
        <View className="flex-row items-center gap-2">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="flex-1"
            contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
            {SORT_OPTIONS.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    if (active) {
                      setSortDesc((prev) => !prev);
                    } else {
                      setSortBy(opt.key);
                      setSortDesc(opt.key === 'createdAt');
                    }
                  }}
                  className={`min-h-[36px] items-center justify-center rounded-md border px-2.5 active:opacity-80 ${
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
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={() => setSortDesc((prev) => !prev)}
            className="min-h-[36px] flex-row items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons
              name={sortDesc ? 'arrow-down-outline' : 'arrow-up-outline'}
              size={14}
              color={palette.ink}
            />
            <Text className="font-mono text-[11px] font-medium text-ink dark:text-ink-dark">
              {sortDesc ? 'Desc' : 'Asc'}
            </Text>
          </Pressable>
        </View>

        {/* Panel colapsable de filtros */}
        {filtersOpen ? (
          <View className="gap-3 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
            <View className="gap-1.5">
              <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Estado
              </Text>
              <View className="flex-row flex-wrap gap-1.5">
                {(['', ...STATUS_CYCLE] as (ProjectStatus | '')[]).map((st) => {
                  const active = statusFilter === st;
                  return (
                    <Pressable
                      key={st || 'all'}
                      onPress={() => setStatusFilter(st)}
                      className={`min-h-[34px] items-center justify-center rounded-md border px-2.5 active:opacity-80 ${
                        active
                          ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                          : 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
                      }`}>
                      <Text
                        className={`text-xs font-medium ${
                          active
                            ? 'text-primary-text dark:text-primary-text-dark'
                            : 'text-subtext dark:text-subtext-dark'
                        }`}>
                        {st || 'Todos'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View
              className="flex-row flex-wrap items-center justify-between gap-2 pt-2.5"
              style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => setAccentFilter(null)}
                  className={`rounded px-2 py-1 ${
                    accentFilter === null ? 'bg-primary-bg dark:bg-primary-bg-dark' : ''
                  }`}>
                  <Text
                    className={`font-mono text-[11px] ${
                      accentFilter === null
                        ? 'font-medium text-primary-text dark:text-primary-text-dark'
                        : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    Todos
                  </Text>
                </Pressable>
                {ALLOWED_ACCENTS.map((color) => {
                  const accent = getAccentPalette(color);
                  const selected = accentFilter === color;
                  return (
                    <Pressable
                      key={color}
                      onPress={() => setAccentFilter(selected ? null : color)}
                      className="h-6 w-6 items-center justify-center">
                      <View
                        className="h-4 w-4 rounded-full"
                        style={{
                          backgroundColor: accent.solid,
                          borderWidth: selected ? 2 : 0,
                          borderColor: palette.ink,
                        }}
                      />
                    </Pressable>
                  );
                })}
              </View>

              {activeFiltersCount > 0 ? (
                <Pressable
                  onPress={() => {
                    setStatusFilter('');
                    setAccentFilter(null);
                  }}>
                  <Text className="font-mono text-xs font-medium text-danger dark:text-danger-dark">
                    Limpiar
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {errorMessage ? (
          <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
            <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
            <Pressable onPress={() => void loadProjects(false)}>
              <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                Reintentar
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Listado de proyectos */}
        {isLoading && projects.length === 0 ? (
          <ListSkeleton count={3} />
        ) : projects.length === 0 ? (
          <View className="items-center gap-2 rounded-lg border border-dashed border-hairline-strong px-6 py-10 dark:border-hairline-strong-dark">
            <Ionicons name="folder-open-outline" size={26} color={palette.mutedText} />
            <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
              No se encontraron proyectos.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                isBusy={Boolean(busyProjectIds[project.id])}
                onPress={() => router.push(`/(drawer)/projects/${project.id}` as never)}
                onArchive={() => void handleToggleArchive(project)}
                onDelete={() => setProjectToDelete(project)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <CreateProjectModal
        visible={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => void loadProjects(true)}
      />

      <ConfirmModal
        visible={projectToDelete !== null}
        title="Mover proyecto a la papelera"
        message={
          projectToDelete
            ? `"${projectToDelete.name}" se moverá a la papelera. Sus tareas seguirán intactas.`
            : ''
        }
        confirmLabel="Mover a papelera"
        variant="danger"
        isLoading={isDeleting}
        onCancel={() => setProjectToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </View>
  );
}
