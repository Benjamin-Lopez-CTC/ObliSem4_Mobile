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
import { Ionicons } from '@expo/vector-icons';
import { AccentColorPicker } from '@/components/AccentColorPicker';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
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

const CREATE_STATUSES: ProjectCreateStatus[] = ['Pendiente', 'En progreso'];

export function CreateProjectModal({ visible, onClose, onCreated }: CreateProjectModalProps) {
  const { notifyProjectsChanged } = useAuth();
  const { isDark } = useAppTheme();
  const toast = useToast();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectCreateStatus>('Pendiente');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [accentColor, setAccentColor] = useState<AccentColor | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Animación separada: fade en el fondo y deslizamiento suave del sheet
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(480)).current;

  useEffect(() => {
    if (visible) {
      setName('');
      setDescription('');
      setStatus('Pendiente');
      setStartDate(null);
      setEndDate(null);
      setActivePicker(null);
      setAccentColor(null);
      setErrorMessage(null);

      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(480);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, backdropOpacity, sheetTranslateY]);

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
      const created = await projectsService.create({
        name: trimmedName,
        description: description.trim() || null,
        status,
        startDate: startStr,
        endDate: endStr,
        accentColor,
      });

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

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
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
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="max-h-[90%]">
          <Animated.View
            style={{ transform: [{ translateY: sheetTranslateY }] }}
            className="overflow-hidden rounded-t-2xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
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

              {/* Nombre */}
              <View className="gap-1.5">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Nombre *
                </Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Ej. Obligatorio Semestre 4"
                  placeholderTextColor={palette.mutedText}
                  maxLength={150}
                  className="min-h-[46px] rounded-md border border-hairline bg-elevated px-3.5 text-base text-ink dark:border-hairline-dark dark:bg-elevated-dark dark:text-ink-dark"
                />
              </View>

              {/* Descripción */}
              <View className="gap-1.5">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Descripción
                </Text>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Objetivo o notas generales (opcional)"
                  placeholderTextColor={palette.mutedText}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  className="min-h-[84px] rounded-md border border-hairline bg-elevated px-3.5 py-2.5 text-sm text-ink dark:border-hairline-dark dark:bg-elevated-dark dark:text-ink-dark"
                />
              </View>

              {/* Estado inicial (solo Pendiente o En progreso) */}
              <View className="gap-1.5">
                <Text className="text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                  Estado inicial
                </Text>
                <View className="flex-row gap-2">
                  {CREATE_STATUSES.map((item) => {
                    const active = status === item;
                    return (
                      <Pressable
                        key={item}
                        onPress={() => setStatus(item)}
                        className={`min-h-[44px] flex-1 items-center justify-center rounded-md border ${
                          active
                            ? 'border-ink bg-primary-bg dark:border-ink-dark dark:bg-primary-bg-dark'
                            : 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
                        }`}>
                        <Text
                          className={`text-sm font-medium ${
                            active
                              ? 'text-primary-text dark:text-primary-text-dark'
                              : 'text-ink dark:text-ink-dark'
                          }`}>
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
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
              className="flex-row items-center justify-end gap-2.5 bg-surface px-5 py-4 dark:bg-surface-dark"
              style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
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
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
