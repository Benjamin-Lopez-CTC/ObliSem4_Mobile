import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    RefreshControl,
    ScrollView,
    Text,
    View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { getCurrentForegroundLocation } from '@/services/locationService';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { CreateTaskModal } from '@/components/CreateTaskModal';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type {
    AccentColor,
    DashboardDto,
    ProjectReadDTO,
    SubtaskReadDto,
    TaskPriority,
    TaskReadDto,
} from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateRange, formatShortDate, formatTodayPill } from '@/utils/format';

type BucketKey = 'overdue' | 'today' | 'upcoming';
const ALLOWED_ACCENTS: AccentColor[] = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
const MAX_TASKS_VISIBLE = 3;

export default function DashboardScreen() {
    const router = useRouter();
    const { user, isAuthenticated, projectsVersion } = useAuth();
    const { isDark } = useAppTheme();
    const toast = useToast();

    const [dashboard, setDashboard] = useState<DashboardDto | null>(null);
    const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    // Tareas
    const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);

    // Filtros locales del tablero
    const [activeBucket, setActiveBucket] = useState<BucketKey>('today');
    const [priorityFilter, setPriorityFilter] = useState<TaskPriority | null>(null);
    const [accentFilter, setAccentFilter] = useState<AccentColor | null>(null);
    const [onlyLocation, setOnlyLocation] = useState(false);
    const [onlyAttachment, setOnlyAttachment] = useState(false);
    const [onlySubtasks, setOnlySubtasks] = useState(false);

    // Subtareas expandidas y acciones en curso
    const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
    const [busyTaskIds, setBusyTaskIds] = useState<Record<number, boolean>>({});

    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    const projectsById = useMemo(() => {
        const map: Record<number, ProjectReadDTO> = {};
        for (const p of projects) map[p.id] = p;
        return map;
    }, [projects]);

    const loadData = useCallback(
        async (refresh = false) => {
            if (!isAuthenticated) return;
            if (refresh) setIsRefreshing(true);
            else setIsLoading(true);
            setErrorMessage(null);

            try {
                const [dashData, projData] = await Promise.all([
                    tasksService.getDashboard(),
                    projectsService.getAll({ isDeleted: false }),
                ]);
                setDashboard(dashData);
                setProjects(projData);
            } catch (err) {
                if (err instanceof ApiError && err.status === 401) return;
                setErrorMessage(
                    err instanceof ApiError ? err.message : 'No se pudo cargar el panel.'
                );
            } finally {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        },
        [isAuthenticated]
    );

    useEffect(() => {
        void loadData(false);
    }, [loadData, projectsVersion]);

    const getEffectiveColor = useCallback(
        (task: TaskReadDto): AccentColor | null => {
            if (task.idProject && projectsById[task.idProject]) {
                return projectsById[task.idProject].accentColor;
            }
            return task.accentColor;
        },
        [projectsById]
    );

    const matchesFilters = useCallback(
        (task: TaskReadDto) => {
            if (priorityFilter && task.priority !== priorityFilter) return false;
            if (accentFilter && getEffectiveColor(task) !== accentFilter) return false;
            if (onlyLocation && !(task.zoneLatitude !== null && task.zoneLongitude !== null)) return false;
            if (onlyAttachment && !task.attachmentName) return false;
            if (onlySubtasks && task.subtasksCount === 0) return false;
            return true;
        }, [priorityFilter, accentFilter, onlyLocation, onlyAttachment, onlySubtasks, getEffectiveColor]
    );

    const filteredProjects = useMemo(
        () => (accentFilter ? projects.filter((p) => p.accentColor === accentFilter) : projects),
        [projects, accentFilter]
    );

    const buckets = useMemo(
        () => ({
            overdue: (dashboard?.overdue ?? []).filter(matchesFilters),
            today: (dashboard?.today ?? []).filter(matchesFilters),
            upcoming: (dashboard?.upcoming ?? []).filter(matchesFilters),
        }),
        [dashboard, matchesFilters]
    );

    async function handleCompleteTask(task: TaskReadDto) {
        if (task.completedAt || busyTaskIds[task.id]) return;

        setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
        try {
            const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;

            if (hasZone) {
                toast.showInfo('Obteniendo ubicación GPS...');
                const coords = await getCurrentForegroundLocation();
                await tasksService.complete(task.id, {
                    zoneLatitude: coords.latitude,
                    zoneLongitude: coords.longitude,
                });
            } else {
                await tasksService.complete(task.id);
            }

            toast.showSuccess('Tarea completada.');
            await loadData(true);
        } catch (err) {
            if (err instanceof ApiError) {
                toast.showError(err.message);
            } else if (err instanceof Error) {
                toast.showError(err.message);
            } else {
                toast.showError('No se pudo completar la tarea.');
            }
        } finally {
            setBusyTaskIds((prev) => {
                const next = { ...prev };
                delete next[task.id];
                return next;
            });
        }
    }

    async function handleToggleSubtask(task: TaskReadDto, subtask: SubtaskReadDto) {
        const previous = subtask.isCompleted;
        subtask.isCompleted = !previous;
        setDashboard((prev) => (prev ? { ...prev } : prev));

        try {
            await tasksService.toggleSubtask(task.id, subtask.id);
        } catch (err) {
            subtask.isCompleted = previous;
            setDashboard((prev) => (prev ? { ...prev } : prev));
            toast.showError(err instanceof ApiError ? err.message : 'No se pudo actualizar la subtarea.');
        }
    }

    const activeList = buckets[activeBucket];
    const visibleTasks = activeList.slice(0, MAX_TASKS_VISIBLE);
    const hiddenCount = Math.max(0, activeList.length - visibleTasks.length);

    return (
        <View className="flex-1 bg-canvas dark:bg-canvas-dark">
            <ScrollView
                contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16 }}
                refreshControl={
                <RefreshControl
                    refreshing={isRefreshing}
                    onRefresh={() => void loadData(true)}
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
                        Panel
                    </Text>
                    <View className="rounded-full border border-hairline bg-surface px-2.5 py-0.5 dark:border-hairline-dark dark:bg-surface-dark">
                        <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                        {formatTodayPill()}
                        </Text>
                    </View>
                    </View>
                    <Text className="mt-1 text-xs text-subtext dark:text-subtext-dark">
                    Vencidas, hoy y próximos 7 días.
                    </Text>
                </View>

                <Pressable
                    onPress={() => setIsCreateTaskOpen(true)}
                    className="min-h-[44px] flex-row items-center justify-center rounded-md bg-primary-bg px-3.5 active:opacity-80 dark:bg-primary-bg-dark">
                    <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
                    + Nueva tarea
                    </Text>
                </Pressable>
                </View>

                {errorMessage && (
                <View className="flex-row items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
                    <Text className="flex-1 text-xs text-danger dark:text-danger-dark">{errorMessage}</Text>
                    <Pressable onPress={() => void loadData(false)}>
                    <Text className="font-mono text-xs font-medium text-danger underline dark:text-danger-dark">
                        Reintentar
                    </Text>
                    </Pressable>
                </View>
                )}

                {isLoading && !dashboard ? (
                <View className="items-center py-12">
                    <ActivityIndicator size="small" color={palette.ink} />
                </View>
                ) : (
                <>
                    {/* Franja de estadisticas (2x2) */}
                    {dashboard?.stats &&(
                    <View className="gap-3">
                        <View className="flex-row gap-3">
                        <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                            <View className="flex-row items-center justify-between">
                            <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                                Completadas
                            </Text>
                            <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                HECHAS
                            </Text>
                            </View>
                            <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                            {dashboard.stats.completed}
                            </Text>
                        </View>

                        <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                            <View className="flex-row items-center justify-between">
                            <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                                Pendientes
                            </Text>
                            <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                ACTIVAS
                            </Text>
                            </View>
                            <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                            {dashboard.stats.pending}
                            </Text>
                        </View>
                        </View>

                        <View className="flex-row gap-3">
                        <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                            <View className="flex-row items-center justify-between gap-1">
                            <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                                Vencidas
                            </Text>
                            {(() => {
                                const isAlert = dashboard.stats.overdue > 0;
                                const badgeAccent = isAlert ? tokens.accents.red : tokens.accents.green;
                                return (
                                <View
                                    className="flex-row items-center gap-1 rounded px-1.5 py-0.5"
                                    style={{
                                    backgroundColor: badgeAccent.soft,
                                    borderWidth: 1,
                                    borderColor: badgeAccent.border,
                                    }}>
                                    <View
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: badgeAccent.solid }}
                                    />
                                    <Text
                                    className="font-mono text-[9px]"
                                    style={{
                                        color: isDark ? badgeAccent.textDark : badgeAccent.textLight,
                                    }}>
                                    {isAlert ? 'ATENCIÓN' : 'AL DÍA'}
                                    </Text>
                                </View>
                                );
                            })()}
                            </View>
                            <Text className="mt-2 font-mono text-2xl font-semibold text-ink dark:text-ink-dark">
                            {dashboard.stats.overdue}
                            </Text>
                        </View>

                        <View className="flex-1 rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark">
                            <View className="flex-row items-center justify-between">
                            <Text className="text-[11px] font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                                A tiempo
                            </Text>
                            <Text className="font-mono text-xs font-semibold text-ink dark:text-ink-dark">
                                {dashboard.stats.onTimePercent}%
                            </Text>
                            </View>
                            <View className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
                            <View
                                className="h-full rounded-full bg-ink dark:bg-ink-dark"
                                style={{
                                width: `${Math.min(100, Math.max(0, dashboard.stats.onTimePercent))}%`,
                                }}
                            />
                            </View>
                        </View>
                        </View>
                    </View>
                    )}

                    {/* Barra compacta de filtros */}
                    <View className="gap-2.5 rounded-lg border border-hairline bg-surface p-3 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="flex-row flex-wrap items-center gap-2">
                        <View className="flex-row rounded-md border border-hairline bg-elevated p-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                        {(
                            [
                            { label: 'Todas', value: null },
                            { label: 'Alta', value: 'high' },
                            { label: 'Baja', value: 'low' },
                            ] as { label: string; value: TaskPriority | null }[]
                        ).map((item) => {
                            const active = priorityFilter === item.value;
                            return (
                            <Pressable
                                key={item.label}
                                onPress={() => setPriorityFilter(item.value)}
                                className={`min-h-[34px] items-center justify-center rounded border px-2.5 ${
                                active
                                    ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                                    : 'border-transparent'
                                }`}>
                                <Text
                                className={`font-mono text-[11px] ${
                                    active
                                    ? 'font-medium text-ink dark:text-ink-dark'
                                    : 'text-subtext dark:text-subtext-dark'
                                }`}>
                                {item.label}
                                </Text>
                            </Pressable>
                            );
                        })}
                        </View>

                        {[
                        { label: 'Ubicación', active: onlyLocation, toggle: () => setOnlyLocation((v) => !v) },
                        { label: 'Adjunto', active: onlyAttachment, toggle: () => setOnlyAttachment((v) => !v) },
                        { label: 'Subtareas', active: onlySubtasks, toggle: () => setOnlySubtasks((v) => !v) },
                        ].map((chip) => (
                        <Pressable
                            key={chip.label}
                            onPress={chip.toggle}
                            className={`min-h-[36px] items-center justify-center rounded-md border px-2.5 ${
                            chip.active
                                ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                                : 'border-hairline dark:border-hairline-dark'
                            }`}>
                            <Text
                            className={`text-xs font-medium ${
                                chip.active
                                ? 'text-primary-text dark:text-primary-text-dark'
                                : 'text-subtext dark:text-subtext-dark'
                            }`}>
                            {chip.label}
                            </Text>
                        </Pressable>
                        ))}
                    </View>

                    {/* 6 colores de acento + Todos */}
                    <View
                        className="flex-row items-center gap-2.5 pt-2.5"
                        style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                        <Text className="text-[11px] text-subtext dark:text-subtext-dark">Color</Text>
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
                    </View>

                    {/* Franja horizontal de proyectos */}
                    <View className="gap-2.5">
                    <View className="flex-row items-center justify-between px-0.5">
                        <View className="flex-row items-center gap-2">
                        <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
                            Proyectos
                        </Text>
                        <View className="rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                            <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                            {filteredProjects.length}
                            </Text>
                        </View>
                        </View>
                        <Pressable onPress={() => router.push('/(drawer)/projects' as never)}>
                        <Text className="text-xs font-medium text-subtext dark:text-subtext-dark">
                            Ver todos →
                        </Text>
                        </Pressable>
                    </View>

                    {filteredProjects.length === 0 ? (
                        <View className="rounded-lg border border-dashed border-hairline-strong p-5 dark:border-hairline-strong-dark">
                        <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
                            Sin proyectos que coincidan
                        </Text>
                        </View>
                    ) : (
                        <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 12 }}>
                        {filteredProjects.map((project) => {
                            const accent = getAccentPalette(project.accentColor);
                            const isArchived = project.status === 'Archivado';
                            return (
                            <Pressable
                                key={project.id}
                                onPress={() => router.push(`/(drawer)/projects/${project.id}` as never)}
                                className={`w-64 justify-between rounded-lg border bg-surface p-3.5 active:opacity-80 dark:bg-surface-dark ${
                                isArchived
                                    ? 'border-dashed border-hairline-strong opacity-75 dark:border-hairline-strong-dark'
                                    : 'border-hairline dark:border-hairline-dark'
                                }`}>
                                <View className="gap-1.5">
                                <View className="flex-row items-center justify-between gap-2">
                                    <View className="flex-1 flex-row items-center gap-2">
                                    <View
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: accent.solid }}
                                    />
                                    <Text
                                        numberOfLines={1}
                                        className="flex-1 text-sm font-semibold text-ink dark:text-ink-dark">
                                        {project.name}
                                    </Text>
                                    </View>
                                    <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                    {project.status}
                                    </Text>
                                </View>

                                {project.description ? (
                                    <Text
                                    numberOfLines={2}
                                    className="text-xs text-subtext dark:text-subtext-dark">
                                    {project.description}
                                    </Text>
                                ) : null}
                                </View>

                                <View
                                    className="mt-3 gap-1.5 pt-2.5"
                                    style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                                <View className="flex-row items-center justify-between">
                                    <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                    {formatDateRange(project.startDate, project.endDate)}
                                    </Text>
                                    <Text className="font-mono text-[10px] font-medium text-ink dark:text-ink-dark">
                                    {project.completeTasks}/{project.tasksCount} · {project.progressPercent}%
                                    </Text>
                                </View>
                                <View className="h-1 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
                                    <View
                                    className="h-full rounded-full"
                                    style={{
                                        width: `${project.progressPercent}%`,
                                        backgroundColor: accent.solid,
                                    }}
                                    />
                                </View>
                                </View>
                            </Pressable>
                            );
                        })}
                        </ScrollView>
                    )}
                    </View>

                    {/* Pestañas segmentadas: Vencidas / Hoy / Proximas */}
                    <View className="gap-3">
                    <View className="flex-row rounded-lg border border-hairline bg-elevated p-1 dark:border-hairline-dark dark:bg-elevated-dark">
                        {(
                        [
                            { key: 'overdue', label: 'Vencidas', count: buckets.overdue.length },
                            { key: 'today', label: 'Hoy', count: buckets.today.length },
                            { key: 'upcoming', label: 'Próximas', count: buckets.upcoming.length },
                        ] as { key: BucketKey; label: string; count: number }[]
                        ).map((tab) => {
                        const active = activeBucket === tab.key;
                        return (
                            <Pressable
                            key={tab.key}
                            onPress={() => setActiveBucket(tab.key)}
                            className={`min-h-[40px] flex-1 flex-row items-center justify-center gap-1.5 rounded-md border ${
                                active
                                ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                                : 'border-transparent'
                            }`}>
                            <Text
                                className={`text-xs font-medium ${
                                active
                                    ? 'text-ink dark:text-ink-dark'
                                    : 'text-subtext dark:text-subtext-dark'
                                }`}>
                                {tab.label}
                            </Text>
                            <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                                {tab.count}
                            </Text>
                            </Pressable>
                        );
                        })}
                    </View>

                    {visibleTasks.length === 0 ? (
                        <View className="rounded-lg border border-dashed border-hairline-strong p-6 dark:border-hairline-strong-dark">
                        <Text className="text-center font-mono text-xs text-subtext dark:text-subtext-dark">
                            Sin tareas que coincidan
                        </Text>
                        </View>
                    ) : (
                        <View className="gap-2.5">
                        {visibleTasks.map((task) => {
                            const effectiveColor = getEffectiveColor(task);
                            const accent = getAccentPalette(effectiveColor);
                            const project = task.idProject ? projectsById[task.idProject] : null;
                            const isDone = Boolean(task.completedAt);
                            const hasZone = task.zoneLatitude !== null && task.zoneLongitude !== null;
                            const isExpanded = Boolean(expandedIds[task.id]);
                            const isBusy = Boolean(busyTaskIds[task.id]);
                            const isHigh = task.priority === 'high';

                            return (
                            <View
                                key={task.id}
                                className={`rounded-lg border border-hairline bg-surface p-3.5 dark:border-hairline-dark dark:bg-surface-dark ${
                                isDone ? 'opacity-60' : ''
                                }`}>
                                {/* Encabezado de tarea */}
                                <View className="flex-row items-start gap-3">
                                <Pressable
                                    disabled={isDone || isBusy}
                                    onPress={() => void handleCompleteTask(task)}
                                    className={`mt-0.5 h-5 w-5 items-center justify-center rounded border ${
                                    isDone
                                        ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                                        : 'border-hairline-strong dark:border-hairline-strong-dark'
                                    }`}>
                                    {isBusy ? (
                                    <ActivityIndicator size="small" color={palette.ink} />
                                    ) : isDone ? (
                                    <Ionicons name="checkmark" size={13} color={palette.primaryText} />
                                    ) : null}
                                </Pressable>

                                <View className="flex-1 gap-1">
                                    <View className="flex-row items-start justify-between gap-2">
                                    <View className="flex-1 flex-row items-center gap-2">
                                        <View
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: accent.solid }}
                                        />
                                        <Text
                                        numberOfLines={2}
                                        className={`flex-1 text-sm font-medium text-ink dark:text-ink-dark ${
                                            isDone ? 'line-through text-subtext dark:text-subtext-dark' : ''
                                        }`}>
                                        {task.title}
                                        </Text>
                                    </View>

                                    {isHigh ? (
                                        <View
                                        className="flex-row items-center gap-1 rounded px-1.5 py-0.5"
                                        style={{
                                            backgroundColor: tokens.accents.red.soft,
                                            borderWidth: 1,
                                            borderColor: tokens.accents.red.border,
                                        }}>
                                        <View
                                            className="h-1.5 w-1.5 rounded-full"
                                            style={{ backgroundColor: tokens.accents.red.solid }}
                                        />
                                        <Text
                                            className="font-mono text-[10px]"
                                            style={{
                                            color: isDark
                                                ? tokens.accents.red.textDark
                                                : tokens.accents.red.textLight,
                                            }}>
                                            Alta
                                        </Text>
                                        </View>
                                    ) : (
                                        <View className="rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                                        <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                            Baja
                                        </Text>
                                        </View>
                                    )}
                                    </View>

                                    {task.description ? (
                                    <Text
                                        numberOfLines={2}
                                        className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                                        {task.description}
                                    </Text>
                                    ) : null}
                                </View>
                                </View>

                                {/* Chips de metadatos */}
                                <View className="mt-3 flex-row flex-wrap items-center gap-1.5 pl-8">
                                <View className="rounded border border-hairline px-1.5 py-0.5 dark:border-hairline-dark">
                                    <Text
                                    className={`font-mono text-[11px] ${
                                        activeBucket === 'overdue' && !isDone
                                        ? 'text-danger dark:text-danger-dark'
                                        : 'text-subtext dark:text-subtext-dark'
                                    }`}>
                                    {formatShortDate(task.dueDate)}
                                    </Text>
                                </View>

                                {project ? (
                                    <View
                                    className="rounded px-2 py-0.5"
                                    style={{
                                        backgroundColor: accent.soft,
                                        borderWidth: 1,
                                        borderColor: accent.border,
                                    }}>
                                    <Text
                                        className="text-[11px] font-medium"
                                        style={{ color: isDark ? accent.textDark : accent.textLight }}>
                                        {project.name}
                                    </Text>
                                    </View>
                                ) : (
                                    <View className="rounded border border-dashed border-hairline-strong px-1.5 py-0.5 dark:border-hairline-strong-dark">
                                    <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                        Sin proyecto
                                    </Text>
                                    </View>
                                )}

                                {hasZone && (
                                    <View className="max-w-full rounded border border-hairline bg-elevated px-2 py-1 dark:border-hairline-dark dark:bg-elevated-dark">
                                        <View className="flex-row items-center gap-1">
                                            <Ionicons name="location-outline" size={12} color={palette.subtext} />
                                            <Text className="font-mono text-[10px] font-medium text-subtext dark:text-subtext-dark">
                                                Zona ({task.zoneRadiusMeters}m)
                                            </Text>
                                        </View>
                                        {task.zoneAddress ? (
                                            <Text className="mt-0.5 font-mono text-[10px] leading-4 text-subtext dark:text-subtext-dark">
                                                {task.zoneAddress}
                                            </Text>
                                        ) : null}
                                    </View>
                                )}

                                {task.attachmentName && (
                                    <View className="flex-row items-center gap-1 rounded border border-hairline bg-elevated px-1.5 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                                    <Ionicons name="attach-outline" size={12} color={palette.subtext} />
                                    <Text
                                        numberOfLines={1}
                                        className="max-w-[130px] font-mono text-[10px] text-subtext dark:text-subtext-dark">
                                        {task.attachmentName}
                                    </Text>
                                    </View>
                                )}
                                </View>

                                {/* Subtareas colapsables */}
                                {task.subtasksCount > 0 && (
                                <View
                                    className="mt-3 pl-8 pt-2.5"
                                    style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                                    <Pressable
                                    onPress={() =>
                                        setExpandedIds((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                                    }
                                    className="flex-row items-center justify-between py-1">
                                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                                        {isExpanded ? '▼' : '▶'} Subtareas {task.completedSubtasks}/
                                        {task.subtasksCount}
                                    </Text>
                                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                                        {task.progressPercent}%
                                    </Text>
                                    </Pressable>

                                    <View className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
                                    <View
                                        className="h-full rounded-full"
                                        style={{
                                        width: `${task.progressPercent}%`,
                                        backgroundColor: accent.solid,
                                        }}
                                    />
                                    </View>

                                    {isExpanded && (
                                    <View className="mt-2.5 gap-2">
                                        {task.subtasks.map((st) => (
                                        <Pressable
                                            key={st.id}
                                            onPress={() => void handleToggleSubtask(task, st)}
                                            className="flex-row items-center gap-2.5 py-0.5">
                                            <View
                                            className={`h-4 w-4 items-center justify-center rounded border ${
                                                st.isCompleted
                                                ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                                                : 'border-hairline-strong dark:border-hairline-strong-dark'
                                            }`}>
                                            {st.isCompleted && (
                                                <Ionicons
                                                name="checkmark"
                                                size={11}
                                                color={palette.primaryText}
                                                />
                                            )}
                                            </View>
                                            <Text
                                            className={`flex-1 text-xs ${
                                                st.isCompleted
                                                ? 'line-through text-subtext dark:text-subtext-dark'
                                                : 'text-ink dark:text-ink-dark'
                                            }`}>
                                            {st.description}
                                            </Text>
                                        </Pressable>
                                        ))}
                                    </View>
                                    )}
                                </View>
                                )}
                            </View>
                            );
                        })}

                        {hiddenCount > 0 && (
                            <Pressable
                            onPress={() => router.push('/(drawer)/tasks' as never)}
                            className="items-center py-2">
                            <Text className="text-xs font-medium text-subtext dark:text-subtext-dark">
                                +{hiddenCount} más — Ir a Tareas para ver todas →
                            </Text>
                            </Pressable>
                        )}
                        </View>
                    )}
                    </View>
                </>
                )}
            </ScrollView>

            {/* Boton flotante solo icono para Admin en la esquina inferior derecha */}
            {user?.role === 'Admin' && (
                <Pressable
                onPress={() => router.push('/(drawer)/admin' as never)}
                accessibilityLabel="Panel de administración"
                className="absolute bottom-6 right-5 h-12 w-12 items-center justify-center rounded-full border border-hairline-strong bg-surface active:opacity-80 dark:border-hairline-strong-dark dark:bg-surface-dark">
                <Ionicons name="shield-checkmark-outline" size={20} color={palette.ink} />
                </Pressable>
            )}

            {/* Modal de creacion de tarea */}
            <CreateTaskModal
                visible={isCreateTaskOpen}
                projects={projects}
                onClose={() => setIsCreateTaskOpen(false)}
                onCreated={() => void loadData(true)}
            />
        </View>
    );
}