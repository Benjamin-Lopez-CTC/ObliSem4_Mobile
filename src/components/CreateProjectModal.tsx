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
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccentColorPicker } from '@/components/AccentColorPicker';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { scheduleProjectReminder } from '@/services/notificationsService';
import { projectsService } from '@/services/projectsService';
import { tokens } from '@/theme/tokens';
import type { AccentColor, ProjectCreateStatus, ProjectReadDTO } from '@/types/api';
import { ApiError } from '@/utils/errors';
import { formatDateOnly, toDateOnlyString } from '@/utils/format';

interface CreateProjectModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (project: ProjectReadDTO) => void;
}

export function CreateProjectModal({ visible, onClose, onCreated }: CreateProjectModalProps) {
  const { notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [accentColor, setAccentColor] = useState<AccentColor | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Animación separada: fade en el fondo y deslizamiento en textura GPU
  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(rendered);
  renderedRef.current = rendered;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(380)).current;

  useEffect(() => {
    if (visible) {
      setRendered(true);
      setName('');
      setDescription('');
      setStartDate(null);
      setEndDate(null);
      setActivePicker(null);
      setAccentColor(null);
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
  }, [visible, backdropOpacity, sheetOpacity, sheetTranslateY]);

  const handleDateChange = (event: DateTimePickerEvent, selected?: Date) => {
    const target = activePicker;
    if (Platform.OS === 'android') {
      setActivePicker(null);
    }
    if (event.type === 'dismissed' || !selected || !target) return;

    if (target === 'start') {
      setStartDate(selected);
    } else {
      setEndDate(selected);
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    const trimmedName = name.trim();

    if (!trimmedName) {
      setErrorMessage('El nombre del proyecto es obligatorio.');
      return;
    }

    const startStr = startDate ? toDateOnlyString(startDate) : null;
    const endStr = endDate ? toDateOnlyString(endDate) : null;

    if (startStr && endStr && endStr < startStr) {
      setErrorMessage('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }

    setIsSubmitting(true);
    try {
      const todayStr = toDateOnlyString(new Date());
      const initialStatus: ProjectCreateStatus =
        startStr && startStr <= todayStr ? 'En progreso' : 'Pendiente';

      const created = await projectsService.create({
        name: trimmedName,
        description: description.trim() || null,
        status: initialStatus,
        startDate: startStr,
        endDate: endStr,
        accentColor,
      });

      void scheduleProjectReminder(created);
      notifyProjectsChanged();
      toast.showSuccess('Proyecto creado correctamente.');
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onClose();
        return;
      }
      setErrorMessage(err instanceof ApiError ? err.message : 'No se pudo crear el proyecto.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pickerValue =
    activePicker === 'start'
      ? (startDate ?? new Date())
      : activePicker === 'end'
        ? (endDate ?? startDate ?? new Date())
        : new Date();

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
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: palette.scrim, opacity: backdropOpacity },
          ]}>
          <Pressable disabled={isSubmitting} onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="max-h-[90%]">
          <Animated.View
            renderToHardwareTextureAndroid
            style={{
              maxHeight: '100%',
              width: '100%',
              opacity: sheetOpacity,
              transform: [{ translateY: sheetTranslateY }],
            }}>
          <View className="overflow-hidden rounded-t-2xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
            {/* Encabezado */}
            <View
              className="flex-row items-center justify-between px-5 py-4"
              style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
              <View>
                <Text className="text-lg font-semibold text-ink dark:text-ink-dark">
                  Nuevo proyecto
                </Text>
                <Text className="mt-0.5 text-xs text-subtext dark:text-subtext-dark">
                  Agrupá tareas bajo un mismo color y fechas
                </Text>
              </View>

              <Pressable
                disabled={isSubmitting}
                onPress={onClose}
                className="h-10 w-10 items-center justify-center rounded-md border border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark">
                <Ionicons name="close" size={20} color={palette.ink} />
              </Pressable>
            </View>

            <ScrollView
              className="px-5"
              contentContainerStyle={{ paddingVertical: 16, gap: 16 }}
              keyboardShouldPersistTaps="handled">
              {errorMessage ? (
                <View
                  className="rounded-md p-3"
                  style={{
                    backgroundColor: palette.dangerSoft,
                    borderWidth: 1,
                    borderColor: palette.dangerBorder,
                  }}>
                  <Text className="text-sm text-danger dark:text-danger-dark">{errorMessage}</Text>
                </View>
              ) : null}

              {/* Nombre con contador */}
              <View className="gap-1.5">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                    Nombre *
                  </Text>
                  <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    {name.length} / 100
                  </Text>
                </View>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Ej. Obligatorio Semestre 4"
                  placeholderTextColor={palette.mutedText}
                  maxLength={100}
                  className="min-h-[46px] rounded-md border border-hairline bg-elevated px-3.5 text-base text-ink dark:border-hairline-dark dark:bg-elevated-dark dark:text-ink-dark"
                />
              </View>

              {/* Descripción con contador */}
              <View className="gap-1.5">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                    Descripción
                  </Text>
                  <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    {description.length} / 500
                  </Text>
                </View>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Objetivo o notas generales (opcional)"
                  placeholderTextColor={palette.mutedText}
                  maxLength={500}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  className="min-h-[84px] rounded-md border border-hairline bg-elevated px-3.5 py-2.5 text-sm text-ink dark:border-hairline-dark dark:bg-elevated-dark dark:text-ink-dark"
                />
              </View>

              {/* Estado automático */}
              <View className="rounded-lg border border-hairline bg-elevated px-3.5 py-3 dark:border-hairline-dark dark:bg-elevated-dark">
                <Text className="text-xs leading-5 text-subtext dark:text-subtext-dark">
                  El proyecto inicia en{' '}
                  <Text className="font-semibold text-ink dark:text-ink-dark">Pendiente</Text> y
                  pasa automáticamente a{' '}
                  <Text className="font-semibold text-ink dark:text-ink-dark">En progreso</Text> al
                  llegar la fecha de inicio o completar su primera tarea, y a{' '}
                  <Text className="font-semibold text-ink dark:text-ink-dark">Completado</Text>{' '}
                  cuando todas sus tareas estén hechas.
                </Text>
              </View>

              {/* Fechas (Inicio y Fin) */}
              <View className="gap-2">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Rango de fechas (opcional)
                </Text>
                <View className="flex-row gap-2.5">
                  <View className="flex-1 gap-1">
                    <Pressable
                      onPress={() => setActivePicker('start')}
                      className="min-h-[44px] flex-row items-center justify-between rounded-md border border-hairline bg-elevated px-3 dark:border-hairline-dark dark:bg-elevated-dark">
                      <View className="flex-row items-center gap-2">
                        <Ionicons name="calendar-outline" size={16} color={palette.subtext} />
                        <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                          {startDate ? formatDateOnly(toDateOnlyString(startDate)) : 'Inicio'}
                        </Text>
                      </View>
                      {startDate ? (
                        <Pressable hitSlop={8} onPress={() => setStartDate(null)}>
                          <Ionicons name="close-circle" size={16} color={palette.mutedText} />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  </View>

                  <View className="flex-1 gap-1">
                    <Pressable
                      onPress={() => setActivePicker('end')}
                      className="min-h-[44px] flex-row items-center justify-between rounded-md border border-hairline bg-elevated px-3 dark:border-hairline-dark dark:bg-elevated-dark">
                      <View className="flex-row items-center gap-2">
                        <Ionicons name="flag-outline" size={16} color={palette.subtext} />
                        <Text className="font-mono text-xs text-ink dark:text-ink-dark">
                          {endDate ? formatDateOnly(toDateOnlyString(endDate)) : 'Fin'}
                        </Text>
                      </View>
                      {endDate ? (
                        <Pressable hitSlop={8} onPress={() => setEndDate(null)}>
                          <Ionicons name="close-circle" size={16} color={palette.mutedText} />
                        </Pressable>
                      ) : null}
                    </Pressable>
                  </View>
                </View>

                {activePicker ? (
                  <View className="mt-1">
                    <DateTimePicker
                      value={pickerValue}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'inline' : 'default'}
                      onChange={handleDateChange}
                    />
                    {Platform.OS === 'ios' ? (
                      <Pressable
                        onPress={() => setActivePicker(null)}
                        className="mt-1 self-end rounded-md border border-hairline bg-elevated px-3 py-1.5 dark:border-hairline-dark dark:bg-elevated-dark">
                        <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                          Listo
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>

              {/* Color de acento */}
              <View className="gap-2">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Color de acento
                </Text>
                <AccentColorPicker value={accentColor} onChange={setAccentColor} />
                <Text className="text-xs text-subtext dark:text-subtext-dark">
                  Las tareas asociadas heredarán automáticamente este color.
                </Text>
              </View>
            </ScrollView>

            {/* Pie con botones */}
            <View
              className="flex-row items-center justify-end gap-2.5 bg-surface px-5 pt-4 dark:bg-surface-dark"
              style={{
                borderTopWidth: 1,
                borderTopColor: palette.hairline,
                paddingBottom: Math.max(insets.bottom + 12, 16),
              }}>
              <Pressable
                disabled={isSubmitting}
                onPress={onClose}
                className="min-h-[44px] items-center justify-center rounded-md border border-hairline bg-elevated px-4 dark:border-hairline-dark dark:bg-elevated-dark">
                <Text className="text-sm font-medium text-ink dark:text-ink-dark">Cancelar</Text>
              </Pressable>

              <Pressable
                disabled={isSubmitting}
                onPress={() => void handleSubmit()}
                className="min-h-[44px] flex-row items-center justify-center gap-2 rounded-md bg-primary-bg px-5 dark:bg-primary-bg-dark"
                style={{ opacity: isSubmitting ? 0.75 : 1 }}>
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={palette.primaryText} />
                ) : (
                  <Ionicons name="folder-open-outline" size={16} color={palette.primaryText} />
                )}
                <Text className="text-sm font-semibold text-primary-text dark:text-primary-text-dark">
                  Crear proyecto
                </Text>
              </Pressable>
            </View>
          </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
