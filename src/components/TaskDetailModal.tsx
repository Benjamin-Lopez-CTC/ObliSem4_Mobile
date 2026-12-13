import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AttachmentPreview } from '@/components/AttachmentPreview';
import { ConfirmModal } from '@/components/ConfirmModal';
import { AnimatedProgressBar } from '@/components/MotionPrimitives';
import { ZoneMapPreview } from '@/components/ZoneMapPreview';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { getCurrentForegroundLocation } from '@/services/locationService';
import { cancelTaskNotification, scheduleTaskReminder } from '@/services/notificationsService';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { ProjectReadDTO, SubtaskReadDto, TaskReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateTime } from '@/utils/format';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

interface TaskDetailModalProps {
  visible: boolean;
  task: TaskReadDto | null;
  project?: ProjectReadDTO | null;
  creatorEmail?: string | null;
  readOnly?: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export function TaskDetailModal({
  visible,
  task,
  project = null,
  creatorEmail = null,
  readOnly = false,
  onClose,
  onChanged,
}: TaskDetailModalProps) {
  const { notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [currentTask, setCurrentTask] = useState<TaskReadDto | null>(task);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [busySubtaskId, setBusySubtaskId] = useState<number | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Animación separada: fade para el fondo y slide + fade suave para el sheet (entrada y salida)
  const [rendered, setRendered] = useState(visible && Boolean(task));
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(460)).current;

  useEffect(() => {
    if (visible && task) {
      setRendered(true);
      setCurrentTask(task);
      setErrorMessage(null);
      setConfirmDeleteOpen(false);

      backdropOpacity.stopAnimation();
      sheetOpacity.stopAnimation();
      sheetTranslateY.stopAnimation();
      backdropOpacity.setValue(0);
      sheetOpacity.setValue(0.65);
      sheetTranslateY.setValue(380);

      const frameId = requestAnimationFrame(() => {
        Animated.parallel([
          Animated.timing(backdropOpacity, {
            toValue: 1,
            duration: 240,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(sheetOpacity, {
            toValue: 1,
            duration: 200,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(sheetTranslateY, {
            toValue: 0,
            duration: 280,
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            useNativeDriver: true,
          }),
        ]).start();
      });

      // Refresca los datos desde la API (ej. URL de adjunto y subtareas actuales) si es editable
      let cancelled = false;
      if (!readOnly && !task.isDeleted) {
        void tasksService
          .getById(task.id)
          .then((fresh) => {
            if (!cancelled) setCurrentTask(fresh);
          })
          .catch(() => {
            // Mantener los datos ya recibidos si falla el refresco silencioso
          });
      }

      return () => {
        cancelled = true;
        cancelAnimationFrame(frameId);
      };
    } else if (renderedRef.current) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetOpacity, {
          toValue: 0.7,
          duration: 190,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 460,
          duration: 210,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [visible, task, readOnly, backdropOpacity, sheetOpacity, sheetTranslateY]);

  if (!rendered || !currentTask) {
    return null;
  }

  const effectiveColor = project ? project.accentColor : currentTask.accentColor;
  const accent = getAccentPalette(effectiveColor);
  const isDone = Boolean(currentTask.completedAt);
  const isHigh = currentTask.priority === 'high';
  const hasZone = currentTask.zoneLatitude !== null && currentTask.zoneLongitude !== null;
  const hasAttachment = Boolean(currentTask.attachmentName || currentTask.attachmentUrl);
  const isOverdue =
    !isDone &&
    Boolean(currentTask.dueDate) &&
    new Date(currentTask.dueDate as string).getTime() < Date.now();
  const clampedProgress = Math.min(100, Math.max(0, currentTask.progressPercent || 0));
  const isAnyBusy = isCompleting || isUploading || isDeleting;

  const handleComplete = async () => {
    if (isAnyBusy) return;
    const wasDone = isDone;
    setErrorMessage(null);
    setIsCompleting(true);

    try {
      if (!wasDone && hasZone) {
        toast.showInfo('Verificando tu ubicación actual...');
        const coords = await getCurrentForegroundLocation();
        await tasksService.complete(currentTask.id, {
          zoneLatitude: coords.latitude,
          zoneLongitude: coords.longitude,
        });
      } else {
        await tasksService.complete(currentTask.id);
      }

      if (!wasDone) {
        void cancelTaskNotification(currentTask.id);
      } else if (currentTask.dueDate) {
        void scheduleTaskReminder(
          currentTask.id,
          currentTask.title,
          currentTask.dueDate,
          currentTask.priority
        );
      }

      if (currentTask.idProject) {
        await projectsService.reconcileById(currentTask.idProject);
        notifyProjectsChanged();
      }

      setCurrentTask((prev) =>
        prev ? { ...prev, completedAt: wasDone ? null : new Date().toISOString() } : prev
      );
      toast.showSuccess(wasDone ? 'Tarea marcada como pendiente.' : 'Tarea completada.');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onClose();
        return;
      }
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : wasDone
              ? 'No se pudo desmarcar la tarea.'
              : 'No se pudo completar la tarea.';
      setErrorMessage(msg);
      toast.showError(msg);
    } finally {
      setIsCompleting(false);
    }
  };

  const handleToggleSubtask = async (subtask: SubtaskReadDto) => {
    if (readOnly || busySubtaskId !== null) return;
    setErrorMessage(null);
    setBusySubtaskId(subtask.id);

    const prevSnapshot = currentTask;
    const updatedSubtasks = currentTask.subtasks.map((st) =>
      st.id === subtask.id ? { ...st, isCompleted: !st.isCompleted } : st
    );
    const completedCount = updatedSubtasks.filter((st) => st.isCompleted).length;
    const progressPercent =
      updatedSubtasks.length > 0 ? Math.round((completedCount / updatedSubtasks.length) * 100) : 0;

    // Actualización optimista para respuesta instantánea
    setCurrentTask({
      ...currentTask,
      subtasks: updatedSubtasks,
      completedSubtasks: completedCount,
      progressPercent,
    });

    try {
      await tasksService.toggleSubtask(currentTask.id, subtask.id);
      onChanged();
    } catch (err) {
      setCurrentTask(prevSnapshot);
      if (err instanceof ApiError && err.status === 401) {
        onClose();
        return;
      }
      const msg = err instanceof ApiError ? err.message : 'No se pudo actualizar la subtarea.';
      setErrorMessage(msg);
      toast.showError(msg);
    } finally {
      setBusySubtaskId(null);
    }
  };

  const handleUploadAttachment = async () => {
    if (readOnly || hasAttachment || isAnyBusy) return;
    setErrorMessage(null);

    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      if (asset.size && asset.size > MAX_ATTACHMENT_BYTES) {
        const msg = 'El archivo supera el límite máximo permitido de 10 MB.';
        setErrorMessage(msg);
        toast.showError(msg);
        return;
      }

      setIsUploading(true);
      const updated = await tasksService.uploadAttachment(currentTask.id, {
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
      });

      setCurrentTask(updated);
      toast.showSuccess('Archivo adjunto subido correctamente.');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onClose();
        return;
      }
      const msg = err instanceof ApiError ? err.message : 'No se pudo subir el archivo adjunto.';
      setErrorMessage(msg);
      toast.showError(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSoftDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setErrorMessage(null);

    try {
      await tasksService.softDelete(currentTask.id);
      void cancelTaskNotification(currentTask.id);
      if (currentTask.idProject) {
        await projectsService.reconcileById(currentTask.idProject);
        notifyProjectsChanged();
      }
      setConfirmDeleteOpen(false);
      toast.showSuccess('Tarea movida a la papelera.');
      onChanged();
      onClose();
    } catch (err) {
      setConfirmDeleteOpen(false);
      if (err instanceof ApiError && err.status === 401) {
        onClose();
        return;
      }
      const msg =
        err instanceof ApiError ? err.message : 'No se pudo mover la tarea a la papelera.';
      setErrorMessage(msg);
      toast.showError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!isAnyBusy) onClose();
      }}>
      <View className="flex-1 justify-end">
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.scrim, opacity: backdropOpacity },
          ]}>
          <Pressable disabled={isAnyBusy} onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>

        <Animated.View
          renderToHardwareTextureAndroid
          style={{
            maxHeight: '90%',
            width: '100%',
            opacity: sheetOpacity,
            transform: [{ translateY: sheetTranslateY }],
          }}>
        <View className="max-h-full w-full overflow-hidden rounded-t-2xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
          {/* Barra superior del color efectivo */}
          <View className="h-1.5 w-full" style={{ backgroundColor: accent.solid }} />

          {/* Encabezado */}
          <View
            className="flex-row items-start justify-between gap-3 px-5 py-4"
            style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
            <View className="flex-1 gap-2">
              <View className="flex-row flex-wrap items-center gap-1.5">
                {/* Estado */}
                <View
                  className="rounded px-2 py-0.5"
                  style={{
                    backgroundColor: isDone
                      ? tokens.accents.green.soft
                      : isOverdue
                        ? palette.dangerSoft
                        : tokens.accents.neutral.soft,
                    borderWidth: 1,
                    borderColor: isDone
                      ? tokens.accents.green.border
                      : isOverdue
                        ? palette.dangerBorder
                        : tokens.accents.neutral.border,
                  }}>
                  <Text
                    className="font-mono text-[11px] font-medium"
                    style={{
                      color: isDone
                        ? isDark
                          ? tokens.accents.green.textDark
                          : tokens.accents.green.textLight
                        : isOverdue
                          ? palette.danger
                          : isDark
                            ? tokens.accents.neutral.textDark
                            : tokens.accents.neutral.textLight,
                    }}>
                    {isDone ? 'Completada' : isOverdue ? 'Vencida' : 'Pendiente'}
                  </Text>
                </View>

                {/* Prioridad */}
                {isHigh ? (
                  <View
                    className="flex-row items-center gap-1 rounded px-2 py-0.5"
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
                      className="font-mono text-[11px] font-medium"
                      style={{
                        color: isDark ? tokens.accents.red.textDark : tokens.accents.red.textLight,
                      }}>
                      Prioridad alta
                    </Text>
                  </View>
                ) : (
                  <View className="rounded border border-hairline bg-elevated px-2 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                      Prioridad baja
                    </Text>
                  </View>
                )}
              </View>

              <Text
                className={`text-lg font-semibold leading-6 text-ink dark:text-ink-dark ${
                  isDone ? 'text-subtext line-through dark:text-subtext-dark' : ''
                }`}>
                {currentTask.title}
              </Text>
            </View>

            <Pressable
              disabled={isAnyBusy}
              onPress={onClose}
              className="h-10 w-10 items-center justify-center rounded-md border border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark">
              <Ionicons name="close" size={20} color={palette.ink} />
            </Pressable>
          </View>

          {/* Contenido desplazable */}
          <ScrollView className="px-5" contentContainerStyle={{ paddingVertical: 16, gap: 16 }}>
            {errorMessage ? (
              <View
                className="rounded-md p-3"
                style={{
                  backgroundColor: palette.dangerSoft,
                  borderWidth: 1,
                  borderColor: palette.dangerBorder,
                }}>
                <Text className="text-sm leading-5 text-danger dark:text-danger-dark">
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* Descripción */}
            {currentTask.description ? (
              <View className="gap-1.5">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Descripción
                </Text>
                <Text className="text-sm leading-6 text-ink dark:text-ink-dark">
                  {currentTask.description}
                </Text>
              </View>
            ) : null}

            {/* Ficha de metadatos */}
            <View className="gap-2.5 rounded-lg border border-hairline bg-elevated p-3.5 dark:border-hairline-dark dark:bg-elevated-dark">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-xs text-subtext dark:text-subtext-dark">Proyecto</Text>
                {project ? (
                  <View
                    className="rounded px-2 py-0.5"
                    style={{
                      backgroundColor: accent.soft,
                      borderWidth: 1,
                      borderColor: accent.border,
                    }}>
                    <Text
                      className="text-xs font-medium"
                      style={{ color: isDark ? accent.textDark : accent.textLight }}>
                      {project.name}
                    </Text>
                  </View>
                ) : (
                  <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    Sin proyecto
                  </Text>
                )}
              </View>

              <View
                className="flex-row items-center justify-between gap-2 pt-2.5"
                style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                <Text className="text-xs text-subtext dark:text-subtext-dark">Fecha límite</Text>
                <Text
                  className={`font-mono text-xs font-medium ${
                    isOverdue ? 'text-danger dark:text-danger-dark' : 'text-ink dark:text-ink-dark'
                  }`}>
                  {formatDateTime(currentTask.dueDate)}
                </Text>
              </View>

              <View
                className="flex-row items-center justify-between gap-2 pt-2.5"
                style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                <Text className="text-xs text-subtext dark:text-subtext-dark">Creada</Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {formatDateTime(currentTask.createdAt)}
                </Text>
              </View>

              {currentTask.completedAt ? (
                <View
                  className="flex-row items-center justify-between gap-2 pt-2.5"
                  style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <Text className="text-xs text-subtext dark:text-subtext-dark">Completada</Text>
                  <Text
                    className="font-mono text-xs font-medium"
                    style={{
                      color: isDark
                        ? tokens.accents.green.textDark
                        : tokens.accents.green.textLight,
                    }}>
                    {formatDateTime(currentTask.completedAt)}
                  </Text>
                </View>
              ) : null}

              {creatorEmail ? (
                <View
                  className="flex-row items-center justify-between gap-2 pt-2.5"
                  style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                  <Text className="text-xs text-subtext dark:text-subtext-dark">Creador</Text>
                  <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                    {creatorEmail}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Zona geográfica */}
            {hasZone ? (
              <View className="gap-2.5 rounded-lg border border-hairline bg-elevated p-3.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2">
                    <Ionicons name="location-outline" size={16} color={palette.ink} />
                    <Text className="text-xs font-semibold uppercase tracking-wider text-ink dark:text-ink-dark">
                      Zona geográfica ({currentTask.zoneRadiusMeters}m)
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => {
                      const url = `https://www.google.com/maps/search/?api=1&query=${currentTask.zoneLatitude},${currentTask.zoneLongitude}`;
                      void Linking.openURL(url).catch(() => {
                        toast.showError('No se pudo abrir el mapa externo.');
                      });
                    }}
                    className="flex-row items-center gap-1 rounded border border-hairline bg-surface px-2 py-1 active:opacity-75 dark:border-hairline-dark dark:bg-surface-dark">
                    <Ionicons name="open-outline" size={12} color={palette.subtext} />
                    <Text className="text-[11px] font-medium text-subtext dark:text-subtext-dark">
                      Abrir mapa
                    </Text>
                  </Pressable>
                </View>

                <ZoneMapPreview
                  latitude={currentTask.zoneLatitude as number}
                  longitude={currentTask.zoneLongitude as number}
                  radiusMeters={currentTask.zoneRadiusMeters ?? 100}
                  accentColor={accent.solid}
                />

                {currentTask.zoneAddress?.trim() ? (
                  <Text className="text-sm leading-5 text-ink dark:text-ink-dark">
                    {currentTask.zoneAddress}
                  </Text>
                ) : (
                  <Text className="text-xs italic text-subtext dark:text-subtext-dark">
                    Sin dirección registrada
                  </Text>
                )}

                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {currentTask.zoneLatitude?.toFixed(5)}, {currentTask.zoneLongitude?.toFixed(5)}
                </Text>

                {!isDone && !readOnly ? (
                  <Text className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                    Al completar esta tarea se verificará tu ubicación GPS actual dentro del radio
                    definido.
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Subtareas */}
            {currentTask.subtasksCount > 0 ? (
              <View className="gap-2.5">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                    Subtareas ({currentTask.completedSubtasks}/{currentTask.subtasksCount})
                  </Text>
                  <Text className="font-mono text-xs font-medium text-ink dark:text-ink-dark">
                    {clampedProgress}%
                  </Text>
                </View>

                <AnimatedProgressBar
                  progress={clampedProgress}
                  color={accent.solid}
                  trackColor={palette.elevated}
                  height={6}
                />

                <View className="gap-2">
                  {currentTask.subtasks.map((st) => {
                    const isStBusy = busySubtaskId === st.id;
                    return (
                      <Pressable
                        key={st.id}
                        disabled={readOnly || busySubtaskId !== null}
                        onPress={() => void handleToggleSubtask(st)}
                        className="min-h-[44px] flex-row items-center gap-3 rounded-lg border border-hairline bg-elevated px-3.5 py-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
                        <View
                          className={`h-5 w-5 items-center justify-center rounded border ${
                            st.isCompleted
                              ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                              : 'border-hairline-strong dark:border-hairline-strong-dark'
                          }`}>
                          {isStBusy ? (
                            <ActivityIndicator size="small" color={palette.ink} />
                          ) : st.isCompleted ? (
                            <Ionicons name="checkmark" size={13} color={palette.primaryText} />
                          ) : null}
                        </View>
                        <Text
                          className={`flex-1 text-sm ${
                            st.isCompleted
                              ? 'text-muted-text line-through dark:text-muted-text-dark'
                              : 'text-ink dark:text-ink-dark'
                          }`}>
                          {st.description}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Archivo adjunto (o subida única si aún no tiene) */}
            <View className="gap-2">
              <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                Archivo adjunto
              </Text>

              {hasAttachment ? (
                <AttachmentPreview
                  attachmentUrl={currentTask.attachmentUrl}
                  attachmentName={currentTask.attachmentName}
                  attachmentType={currentTask.attachmentType}
                />
              ) : !readOnly && !currentTask.isDeleted ? (
                <Pressable
                  disabled={isAnyBusy}
                  onPress={() => void handleUploadAttachment()}
                  className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-lg border border-dashed border-hairline-strong bg-elevated px-4 py-3 dark:border-hairline-strong-dark dark:bg-elevated-dark">
                  {isUploading ? (
                    <ActivityIndicator size="small" color={palette.ink} />
                  ) : (
                    <Ionicons name="cloud-upload-outline" size={18} color={palette.ink} />
                  )}
                  <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                    {isUploading ? 'Subiendo archivo...' : 'Adjuntar archivo (máx. 10 MB)'}
                  </Text>
                </Pressable>
              ) : (
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Sin archivo adjunto
                </Text>
              )}
            </View>
          </ScrollView>

          {/* Pie de acciones */}
          {!readOnly ? (
            <View
              className="flex-row items-center justify-between gap-3 bg-surface px-5 pt-4 dark:bg-surface-dark"
              style={{
                borderTopWidth: 1,
                borderTopColor: palette.hairline,
                paddingBottom: Math.max(insets.bottom + 12, 16),
              }}>
              <Pressable
                disabled={isAnyBusy}
                onPress={() => setConfirmDeleteOpen(true)}
                className="min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-md px-3.5"
                style={{
                  backgroundColor: palette.dangerSoft,
                  borderWidth: 1,
                  borderColor: palette.dangerBorder,
                }}>
                <Ionicons name="trash-outline" size={16} color={palette.danger} />
                <Text className="text-sm font-medium text-danger dark:text-danger-dark">
                  Papelera
                </Text>
              </Pressable>

              {!isDone ? (
                <Pressable
                  disabled={isAnyBusy}
                  onPress={() => void handleComplete()}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-md bg-primary-bg px-4 dark:bg-primary-bg-dark"
                  style={{ opacity: isCompleting ? 0.75 : 1 }}>
                  {isCompleting ? (
                    <ActivityIndicator size="small" color={palette.primaryText} />
                  ) : (
                    <Ionicons
                      name={hasZone ? 'location-outline' : 'checkmark-circle-outline'}
                      size={18}
                      color={palette.primaryText}
                    />
                  )}
                  <Text className="text-sm font-semibold text-primary-text dark:text-primary-text-dark">
                    {hasZone ? 'Check-in y completar' : 'Completar tarea'}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  disabled={isAnyBusy}
                  onPress={() => void handleComplete()}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-md border border-hairline bg-surface px-4 dark:border-hairline-dark dark:bg-surface-dark"
                  style={{ opacity: isCompleting ? 0.75 : 1 }}>
                  {isCompleting ? (
                    <ActivityIndicator size="small" color={palette.ink} />
                  ) : (
                    <Ionicons name="arrow-undo-outline" size={18} color={palette.ink} />
                  )}
                  <Text className="text-sm font-semibold text-ink dark:text-ink-dark">
                    Marcar como pendiente
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
        </Animated.View>
      </View>

      <ConfirmModal
        visible={confirmDeleteOpen}
        title="Mover tarea a la papelera"
        message={`"${currentTask.title}" dejará de aparecer en tus listas activas, pero podrás restaurarla desde la Papelera.`}
        confirmLabel="Mover a papelera"
        variant="danger"
        isLoading={isDeleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleSoftDelete()}
      />
    </Modal>
  );
}
