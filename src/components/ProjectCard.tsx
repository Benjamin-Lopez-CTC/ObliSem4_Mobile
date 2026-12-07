import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { isProjectOverdue } from '@/services/projectsService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { ProjectReadDTO, ProjectStatus } from '@/types/api';
import { formatDateRange } from '@/utils/format';

interface ProjectCardProps {
    project: ProjectReadDTO;
    compact?: boolean;
    isBusy?: boolean;
    onPress?: () => void;
    onArchive?: () => void;
    onDelete?: () => void;
}

function getStatusAccent(status: ProjectStatus) {
    switch (status) {
        case 'En progreso':
            return tokens.accents.blue;
        case 'Completado':
            return tokens.accents.green;
        case 'Archivado':
        case 'Pendiente':
        default:
            return tokens.accents.neutral;
    }
}

export function ProjectCard({
    project,
    compact = false,
    isBusy = false,
    onPress,
    onArchive,
    onDelete,
}: ProjectCardProps) {
    const { isDark } = useAppTheme();
    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    const accent = getAccentPalette(project.accentColor);
    const statusAccent = getStatusAccent(project.status);
    const isArchived = project.status === 'Archivado';
    const isOverdue = isProjectOverdue(project);
    const clampedProgress = Math.min(100, Math.max(0, project.progressPercent || 0));

    return (
        <Pressable
            onPress={onPress}
            disabled={!onPress}
            className={`overflow-hidden rounded-lg bg-surface dark:bg-surface-dark ${
                compact ? 'w-[255px]' : 'w-full'
            } ${isArchived ? 'opacity-75' : ''}`}
            style={{
                borderWidth: 1,
                borderColor: isArchived ? palette.hairlineStrong : palette.hairline,
                borderStyle: isArchived ? 'dashed' : 'solid',
        }}>
            {/* Barra superior de acento */}
            <View className="h-1 w-full" style={{ backgroundColor: accent.solid }} />

            <View className="gap-3 p-4">
                {/* Encabezado: punto de color + nombre + estado */}
                <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1 flex-row items-center gap-2">
                        <View
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: accent.solid }}
                        />
                        <Text
                            numberOfLines={1}
                            className="flex-1 text-base font-semibold text-ink dark:text-ink-dark">
                            {project.name}
                        </Text>
                    </View>

                    <View className="flex-row items-center gap-1.5">
                        {isOverdue ? (
                            <View
                                className="flex-row items-center gap-1 rounded px-1.5 py-0.5"
                                style={{
                                    backgroundColor: palette.dangerSoft,
                                    borderWidth: 1,
                                    borderColor: palette.dangerBorder,
                                }}>
                                <Ionicons name="alert-circle-outline" size={12} color={palette.danger} />
                                <Text className="font-mono text-[10px] font-semibold text-danger dark:text-danger-dark">
                                    Vencido
                                </Text>
                            </View>
                        ) : null}

                        <View
                            className="rounded px-2 py-0.5"
                            style={{
                                backgroundColor: statusAccent.soft,
                                borderWidth: 1,
                                borderColor: statusAccent.border,
                                borderStyle: isArchived ? 'dashed' : 'solid',
                            }}>
                            <Text
                                className="font-mono text-[11px] font-medium"
                                style={{
                                    color: isDark ? statusAccent.textDark : statusAccent.textLight,
                            }}>
                                {project.status}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Descripción opcional */}
                {project.description ? (
                    <Text
                        numberOfLines={2}
                        className="text-sm leading-5 text-subtext dark:text-subtext-dark">
                        {project.description}
                    </Text>
                ) : null}

                {/* Fechas + barra de progreso */}
                <View className="gap-1.5">
                    <View className="flex-row items-center justify-between gap-2">
                        <Text
                            numberOfLines={1}
                            className={`flex-1 font-mono text-xs ${
                                isOverdue
                                    ? 'font-medium text-danger dark:text-danger-dark'
                                    : 'text-subtext dark:text-subtext-dark'
                            }`}>
                            {formatDateRange(project.startDate, project.endDate)}
                        </Text>
                        <Text className="font-mono text-xs font-medium text-ink dark:text-ink-dark">
                            {project.completeTasks}/{project.tasksCount} · {clampedProgress}%
                        </Text>
                    </View>

                    <View className="h-1.5 w-full overflow-hidden rounded-full bg-elevated dark:bg-elevated-dark">
                        <View
                            className="h-full rounded-full"
                            style={{
                                width: `${clampedProgress}%`,
                                backgroundColor: accent.solid,
                            }}
                        />
                    </View>
                </View>

                {/* Acciones rápidas (Archivar junto a Papelera) */}
                {onArchive || onDelete ? (
                    <View
                        className="flex-row items-center justify-end gap-2 pt-3"
                        style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                        {onArchive ? (
                            <Pressable
                                disabled={isBusy}
                                onPress={onArchive}
                                className="min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-md border border-hairline bg-elevated px-3 dark:border-hairline-dark dark:bg-elevated-dark">
                                {isBusy ? (
                                    <ActivityIndicator size="small" color={palette.ink} />
                                ) : (
                                    <Ionicons
                                        name={isArchived ? 'refresh-outline' : 'archive-outline'}
                                        size={15}
                                        color={palette.ink}
                                    />
                                )}
                                <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                                    {isArchived ? 'Desarchivar' : 'Archivar'}
                                </Text>
                            </Pressable>
                        ) : null}

                        {onDelete ? (
                            <Pressable
                                disabled={isBusy}
                                onPress={onDelete}
                                accessibilityLabel="Enviar proyecto a papelera"
                                className="min-h-[40px] min-w-[40px] items-center justify-center rounded-md px-3"
                                style={{
                                    backgroundColor: palette.dangerSoft,
                                    borderWidth: 1,
                                    borderColor: palette.dangerBorder,
                            }}>
                                <Ionicons name="trash-outline" size={16} color={palette.danger} />
                            </Pressable>
                        ) : null}
                    </View>
                ) : null}
            </View>
        </Pressable>
    );
}