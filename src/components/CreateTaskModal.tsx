import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccentColorPicker } from '@/components/AccentColorPicker';
import { ZoneMapPicker, type ZoneValue } from '@/components/ZoneMapPicker';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { scheduleTaskReminder } from '@/services/notificationsService';
import { projectsService } from '@/services/projectsService';
import { tasksService } from '@/services/tasksService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { AccentColor, ProjectReadDTO, TaskPriority, TaskReadDto } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateTime, formatFileSize } from '@/utils/format';
import { parseSubtasksInput } from '@/utils/subtasks';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

interface SelectedFile {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
}

interface CreateTaskModalProps {
  visible: boolean;
  projects: ProjectReadDTO[];
  defaultProjectId?: number | null;
  defaultDueDate?: Date | null;
  onClose: () => void;
  onCreated: (task: TaskReadDto) => void;
}

export function CreateTaskModal({
  visible,
  projects,
  defaultProjectId = null,
  defaultDueDate = null,
  onClose,
  onCreated,
}: CreateTaskModalProps) {
  const { user, notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('low');
  const [projectId, setProjectId] = useState<number | null>(defaultProjectId);
  const [accentColor, setAccentColor] = useState<AccentColor | null>(null);
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [pickerMode, setPickerMode] = useState<'date' | 'time' | null>(null);

  const [enableSubtasks, setEnableSubtasks] = useState(false);
  const [subtasksRaw, setSubtasksRaw] = useState('');

  const [enableZone, setEnableZone] = useState(false);
  const [zone, setZone] = useState<ZoneValue | null>(null);

  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Animación separada: el fondo se oscurece con fade y el sheet desliza en textura GPU
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(380)).current;

  // Reinicia el formulario y dispara la animación de entrada tras el primer frame nativo
  useEffect(() => {
    if (visible) {
      setRendered(true);
      setTitle('');
      setDescription('');
      setPriority('low');
      setProjectId(defaultProjectId ?? null);
      setAccentColor(null);
      setDueDate(defaultDueDate ?? null);
      setPickerMode(null);
      setEnableSubtasks(false);
      setSubtasksRaw('');
      setEnableZone(false);
      setZone(null);
      setSelectedFile(null);
      setErrorMessage(null);

      backdropOpacity.stopAnimation();
      sheetOpacity.stopAnimation();
      sheetTranslateY.stopAnimation();
      backdropOpacity.setValue(0);
      sheetOpacity.setValue(0.7);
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

      return () => cancelAnimationFrame(frameId);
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
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 380,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setRendered(false);
      });
    }
  }, [visible, defaultProjectId, defaultDueDate, backdropOpacity, sheetOpacity, sheetTranslateY]);

  const parsedSubtasks = enableSubtasks ? parseSubtasksInput(subtasksRaw) : [];

  function handleDatePickerChange(event: DateTimePickerEvent, chosenDate?: Date) {
    const mode = pickerMode;
    if (Platform.OS === 'android') {
      setPickerMode(null);
    }

    if (event.type !== 'set' || !chosenDate) {
      return;
    }

    setDueDate((prev) => {
      const base = prev ? new Date(prev) : new Date();
      if (mode === 'date') {
        base.setFullYear(chosenDate.getFullYear(), chosenDate.getMonth(), chosenDate.getDate());
      } else if (mode === 'time') {
        base.setHours(chosenDate.getHours(), chosenDate.getMinutes(), 0, 0);
      }
      return base;
    });
  }

  async function handlePickFile() {
    setErrorMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      if (asset.size && asset.size > MAX_ATTACHMENT_BYTES) {
        setErrorMessage('El archivo supera el tamaño máximo permitido de 10 MB.');
        return;
      }

      setSelectedFile({
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        mimeType: asset.mimeType,
      });
    } catch {
      setErrorMessage('No se pudo seleccionar el archivo.');
    }
  }

  async function handleSubmit() {
    setErrorMessage(null);
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setErrorMessage('El título es obligatorio.');
      return;
    }

    if (enableZone && (!zone || zone.zoneRadiusMeters <= 0)) {
      setErrorMessage('Seleccioná un punto en el mapa y un radio válido para la zona.');
      return;
    }

    setIsSubmitting(true);
    try {
      let created = await tasksService.create({
        title: trimmedTitle,
        description: description.trim() ? description.trim() : null,
        priority,
        projectId,
        dueDate: dueDate ? dueDate.toISOString() : null,
        // Si pertenece a un proyecto, el color se envía nulo y se hereda del proyecto
        accentColor: projectId !== null ? null : accentColor,
        zoneLatitude: enableZone && zone ? zone.zoneLatitude : null,
        zoneLongitude: enableZone && zone ? zone.zoneLongitude : null,
        zoneRadiusMeters: enableZone && zone ? zone.zoneRadiusMeters : null,
        zoneAddress: enableZone && zone && zone.zoneAddress.trim() ? zone.zoneAddress.trim() : null,
        subtasks: parsedSubtasks.length > 0 ? parsedSubtasks : null,
      });

      // Si el usuario adjuntó un archivo, se sube inmediatamente tras crear la tarea
      let attachmentFailed = false;
      if (selectedFile) {
        try {
          created = await tasksService.uploadAttachment(created.id, selectedFile);
        } catch (err) {
          attachmentFailed = true;
          toast.showError(
            err instanceof ApiError
              ? `Tarea creada, pero falló el adjunto: ${err.message}`
              : 'Tarea creada, pero no se pudo subir el adjunto.'
          );
        }
      }

      // Programa recordatorio local si la tarea tiene fecha límite
      if (created.dueDate) {
        void scheduleTaskReminder(created.id, created.title, created.dueDate, created.priority);
      }

      if (created.idProject) {
        await projectsService.reconcileById(created.idProject);
        notifyProjectsChanged();
      }

      if (!attachmentFailed) {
        toast.showSuccess(selectedFile ? 'Tarea y adjunto creados.' : 'Tarea creada.');
      }
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) return;
        setErrorMessage(err.message);
      } else {
        setErrorMessage('No se pudo crear la tarea.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!rendered) {
    return null;
  }

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!isSubmitting) onClose();
      }}>
      <View className="flex-1 justify-end">
        {/* Fondo oscurecido independiente con fade suave */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.scrim, opacity: backdropOpacity },
          ]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!isSubmitting) onClose();
            }}
          />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="max-h-[92%] w-full">
          <Animated.View
            renderToHardwareTextureAndroid
            style={{
              maxHeight: '100%',
              width: '100%',
              opacity: sheetOpacity,
              transform: [{ translateY: sheetTranslateY }],
            }}>
          <View className="max-h-full w-full overflow-hidden rounded-t-2xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
          {/* Encabezado */}
          <View
            className="flex-row items-center justify-between px-5 py-4"
            style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
            <View className="flex-1 pr-3">
              <Text className="text-lg font-semibold tracking-tight text-ink dark:text-ink-dark">
                Nueva tarea
              </Text>
              <Text className="mt-0.5 text-xs text-subtext dark:text-subtext-dark">
                Las tareas no se pueden editar luego de crearse.
              </Text>
            </View>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              accessibilityLabel="Cerrar modal"
              className="h-10 w-10 items-center justify-center rounded-md active:bg-elevated dark:active:bg-elevated-dark">
              <Ionicons name="close" size={20} color={palette.subtext} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 20, gap: 16 }}
            keyboardShouldPersistTaps="handled">
            {errorMessage && (
              <View className="rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
                <Text className="text-xs leading-5 text-danger dark:text-danger-dark">
                  {errorMessage}
                </Text>
              </View>
            )}

            {/* Título con contador */}
            <View className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">Título *</Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {title.length} / 100
                </Text>
              </View>
              <TextInput
                value={title}
                onChangeText={setTitle}
                maxLength={100}
                placeholder="Ej: Entregar documentación"
                placeholderTextColor={palette.mutedText}
                className="min-h-[46px] rounded-md border border-hairline bg-canvas px-3.5 text-sm text-ink dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark"
              />
            </View>

            {/* Descripción con contador */}
            <View className="gap-1.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">Descripción</Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {description.length} / 500
                </Text>
              </View>
              <TextInput
                value={description}
                onChangeText={setDescription}
                maxLength={500}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                placeholder="Detalles opcionales..."
                placeholderTextColor={palette.mutedText}
                className="min-h-[84px] rounded-md border border-hairline bg-canvas p-3 text-sm text-ink dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark"
              />
            </View>

            {/* Prioridad (low | high) */}
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink dark:text-ink-dark">Prioridad *</Text>
              <View className="flex-row rounded-md border border-hairline bg-elevated p-1 dark:border-hairline-dark dark:bg-elevated-dark">
                {(
                  [
                    { label: 'Baja', value: 'low' },
                    { label: 'Alta', value: 'high' },
                  ] as { label: string; value: TaskPriority }[]
                ).map((item) => {
                  const active = priority === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => setPriority(item.value)}
                      className={`min-h-[40px] flex-1 items-center justify-center rounded border ${
                        active
                          ? 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                          : 'border-transparent'
                      }`}>
                      <Text
                        className={`text-sm font-medium ${
                          active
                            ? 'text-ink dark:text-ink-dark'
                            : 'text-subtext dark:text-subtext-dark'
                        }`}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {priority === 'high' && (
                <View
                  className="mt-1 flex-row items-start gap-2 rounded-md px-2.5 py-2"
                  style={{
                    backgroundColor: tokens.accents.orange.soft,
                    borderWidth: 1,
                    borderColor: tokens.accents.orange.border,
                  }}>
                  <Ionicons
                    name="mail-outline"
                    size={14}
                    color={isDark ? tokens.accents.orange.textDark : tokens.accents.orange.textLight}
                    style={{ marginTop: 1 }}
                  />
                  <Text
                    className="flex-1 font-mono text-[11px] leading-4"
                    style={{
                      color: isDark ? tokens.accents.orange.textDark : tokens.accents.orange.textLight,
                    }}>
                    Se enviará un recordatorio por email a{' '}
                    {user?.email ?? 'tu correo'} 48 h antes del vencimiento.
                  </Text>
                </View>
              )}
            </View>

            {/* Selector de proyecto */}
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink dark:text-ink-dark">Proyecto</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}>
                <Pressable
                  onPress={() => setProjectId(null)}
                  className={`min-h-[40px] flex-row items-center rounded-md border px-3 ${
                    projectId === null
                      ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                      : 'border-hairline bg-canvas dark:border-hairline-dark dark:bg-canvas-dark'
                  }`}>
                  <Text
                    className={`text-xs font-medium ${
                      projectId === null
                        ? 'text-primary-text dark:text-primary-text-dark'
                        : 'text-subtext dark:text-subtext-dark'
                    }`}>
                    Sin proyecto
                  </Text>
                </Pressable>

                {projects.map((p) => {
                  const selected = projectId === p.id;
                  const accent = getAccentPalette(p.accentColor);
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setProjectId(p.id)}
                      className={`min-h-[40px] flex-row items-center gap-2 rounded-md border px-3 ${
                        selected
                          ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                          : 'border-hairline bg-canvas dark:border-hairline-dark dark:bg-canvas-dark'
                      }`}>
                      <View
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: accent.solid }}
                      />
                      <Text
                        className={`text-xs font-medium ${
                          selected
                            ? 'text-primary-text dark:text-primary-text-dark'
                            : 'text-ink dark:text-ink-dark'
                        }`}>
                        {p.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Color de acento (oculto si la tarea pertenece a un proyecto) */}
            {projectId === null ? (
              <View className="gap-1">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                  Color de acento
                </Text>
                <AccentColorPicker value={accentColor} onChange={setAccentColor} />
              </View>
            ) : (
              <View className="rounded-md border border-hairline bg-elevated px-3 py-2.5 dark:border-hairline-dark dark:bg-elevated-dark">
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  Heredará el color de acento del proyecto seleccionado.
                </Text>
              </View>
            )}

            {/* Fecha límite opcional */}
            <View className="gap-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                  Fecha límite (opcional)
                </Text>
                {dueDate && (
                  <Pressable onPress={() => setDueDate(null)}>
                    <Text className="font-mono text-xs text-danger dark:text-danger-dark">
                      Quitar
                    </Text>
                  </Pressable>
                )}
              </View>

              <View className="flex-row gap-2">
                <Pressable
                  onPress={() => setPickerMode('date')}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-md border border-hairline bg-canvas px-3 active:opacity-80 dark:border-hairline-dark dark:bg-canvas-dark">
                  <Ionicons name="calendar-outline" size={16} color={palette.subtext} />
                  <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                    {dueDate ? formatDateTime(dueDate.toISOString()) : 'Elegir fecha'}
                  </Text>
                </Pressable>

                {dueDate && (
                  <Pressable
                    onPress={() => setPickerMode('time')}
                    className="min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-md border border-hairline bg-canvas px-3 active:opacity-80 dark:border-hairline-dark dark:bg-canvas-dark">
                    <Ionicons name="time-outline" size={16} color={palette.subtext} />
                    <Text className="font-mono text-xs text-ink dark:text-ink-dark">Hora</Text>
                  </Pressable>
                )}
              </View>

              {pickerMode && (
                <DateTimePicker
                  value={dueDate ?? new Date()}
                  mode={pickerMode}
                  is24Hour
                  onChange={handleDatePickerChange}
                />
              )}
            </View>

            {/* Toggle para subtareas con sintaxis -T */}
            <View className="gap-2.5 rounded-lg border border-hairline bg-canvas p-3.5 dark:border-hairline-dark dark:bg-canvas-dark">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                  Agregar subtareas
                </Text>
                <Switch
                  value={enableSubtasks}
                  onValueChange={setEnableSubtasks}
                  trackColor={{ false: palette.hairlineStrong, true: palette.ink }}
                  thumbColor={palette.surface}
                />
              </View>

              {enableSubtasks && (
                <View className="gap-2">
                  <TextInput
                    value={subtasksRaw}
                    onChangeText={setSubtasksRaw}
                    multiline
                    placeholder="-T Primera subtarea -T Segunda subtarea"
                    placeholderTextColor={palette.mutedText}
                    className="min-h-[68px] rounded-md border border-hairline bg-surface p-3 font-mono text-xs text-ink dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark"
                  />

                  {parsedSubtasks.length > 0 ? (
                    <View className="flex-row flex-wrap gap-1.5">
                      {parsedSubtasks.map((item, idx) => (
                        <View
                          key={`${item}-${idx}`}
                          className="rounded border border-hairline bg-surface px-2 py-1 dark:border-hairline-dark dark:bg-surface-dark">
                          <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                            {item}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                      Usá -T antes de cada subtarea para ver la vista previa.
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* Toggle de zona geográfica (Leaflet + OpenStreetMap) */}
            <View className="gap-3 rounded-lg border border-hairline bg-canvas p-3.5 dark:border-hairline-dark dark:bg-canvas-dark">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-3">
                  <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                    Agregar zona geográfica
                  </Text>
                  <Text className="mt-0.5 text-xs text-subtext dark:text-subtext-dark">
                    Solo podrá completarse dentro del radio elegido.
                  </Text>
                </View>
                <Switch
                  value={enableZone}
                  onValueChange={(next) => {
                    setEnableZone(next);
                    if (!next) setZone(null);
                  }}
                  trackColor={{ false: palette.hairlineStrong, true: palette.ink }}
                  thumbColor={palette.surface}
                />
              </View>

              {enableZone && <ZoneMapPicker value={zone} onChange={setZone} />}
            </View>

            {/* Archivo adjunto único (máx. 10 MB) */}
            <View className="gap-2 rounded-lg border border-hairline bg-canvas p-3.5 dark:border-hairline-dark dark:bg-canvas-dark">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                  Adjunto (opcional, máx. 10 MB)
                </Text>
                {selectedFile && (
                  <Pressable onPress={() => setSelectedFile(null)}>
                    <Text className="font-mono text-xs text-danger dark:text-danger-dark">
                      Quitar
                    </Text>
                  </Pressable>
                )}
              </View>

              <Pressable
                onPress={() => void handlePickFile()}
                className="min-h-[44px] flex-row items-center justify-center gap-2 rounded-md border border-hairline-strong bg-surface px-3 active:opacity-80 dark:border-hairline-strong-dark dark:bg-surface-dark">
                <Ionicons name="attach-outline" size={18} color={palette.ink} />
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                  {selectedFile ? 'Cambiar archivo' : 'Seleccionar archivo'}
                </Text>
              </Pressable>

              {selectedFile && (
                <Text
                  numberOfLines={1}
                  className="font-mono text-xs text-subtext dark:text-subtext-dark">
                  {selectedFile.name} ({formatFileSize(selectedFile.size)})
                </Text>
              )}
            </View>
          </ScrollView>

          {/* Pie de acciones */}
          <View
            className="flex-row items-center justify-end gap-2.5 px-5 pt-3.5"
            style={{
              borderTopWidth: 1,
              borderTopColor: palette.hairline,
              paddingBottom: Math.max(insets.bottom + 10, 14),
            }}>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              className="min-h-[44px] items-center justify-center rounded-md border border-hairline px-4 active:opacity-80 disabled:opacity-50 dark:border-hairline-dark">
              <Text className="text-sm font-medium text-subtext dark:text-subtext-dark">
                Cancelar
              </Text>
            </Pressable>

            <Pressable
              disabled={isSubmitting}
              onPress={() => void handleSubmit()}
              className="min-h-[44px] min-w-[120px] flex-row items-center justify-center rounded-md bg-primary-bg px-4 active:opacity-80 disabled:opacity-50 dark:bg-primary-bg-dark">
              {isSubmitting ? (
                <ActivityIndicator size="small" color={palette.primaryText} />
              ) : (
                <Text className="text-sm font-medium text-primary-text dark:text-primary-text-dark">
                  Crear tarea
                </Text>
              )}
            </Pressable>
          </View>
          </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
