import React, { useEffect, useRef } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { tokens } from '@/theme/tokens';

interface ConfirmModalProps {
    visible: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'primary';
    isLoading?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

export function ConfirmModal({
    visible,
    title,
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    variant = 'danger',
    isLoading = false,
    onConfirm,
    onCancel,
}: ConfirmModalProps) {
    const { isDark } = useAppTheme();
    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    const backdropOpacity = useRef(new Animated.Value(0)).current;
    const cardScale = useRef(new Animated.Value(0.94)).current;


    useEffect(() => {
        if (visible) {
            backdropOpacity.setValue(0);
            cardScale.setValue(0.94);

            Animated.parallel([
                Animated.timing(backdropOpacity, {
                    toValue: 1,
                    duration: 180,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.timing(cardScale, {
                    toValue: 1,
                    duration: 220,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: true,
                }),
            ]).start();
        }
    }, [visible, backdropOpacity, cardScale]);

    const isDanger = variant === 'danger';

    return (
        <Modal
            visible={visible}
            transparent
            animationType="none"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={() => {
                if (!isLoading) onCancel();
            }}>
            <View className="flex-1 items-center justify-center px-6">
                {/* Fondo oscurecido independiente de la tarjeta */}
                <Animated.View
                    style={[
                        StyleSheet.absoluteFill,
                        { backgroundColor: palette.scrim, opacity: backdropOpacity },
                ]}>
                    <Pressable
                        disabled={isLoading}
                        onPress={onCancel}
                        style={StyleSheet.absoluteFill}
                    />
                </Animated.View>

                <Animated.View
                    style={{
                        opacity: backdropOpacity,
                        transform: [{ scale: cardScale }],
                    }}
                    className="w-full max-w-[380px] overflow-hidden rounded-xl border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="gap-3 p-5">
                        <View className="flex-row items-center gap-3">
                            <View
                                className="h-10 w-10 items-center justify-center rounded-lg"
                                style={{
                                backgroundColor: isDanger ? palette.dangerSoft : palette.elevated,
                                borderWidth: 1,
                                borderColor: isDanger ? palette.dangerBorder : palette.hairline,
                            }}>
                                <Ionicons
                                name={isDanger ? 'warning-outline' : 'help-circle-outline'}
                                size={20}
                                color={isDanger ? palette.danger : palette.ink}
                                />
                            </View>
                            <Text className="flex-1 text-base font-semibold text-ink dark:text-ink-dark">
                                {title}
                            </Text>
                        </View>

                        <Text className="text-sm leading-5 text-subtext dark:text-subtext-dark">
                            {message}
                        </Text>
                    </View>

                    <View
                        className="flex-row items-center justify-end gap-2.5 bg-elevated px-5 py-3.5 dark:bg-elevated-dark"
                        style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                        <Pressable
                            disabled={isLoading}
                            onPress={onCancel}
                            className="min-h-[44px] items-center justify-center rounded-md border border-hairline bg-surface px-4 dark:border-hairline-dark dark:bg-surface-dark">
                            <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                                {cancelLabel}
                            </Text>
                        </Pressable>

                        <Pressable
                            disabled={isLoading}
                            onPress={onConfirm}
                            className="min-h-[44px] flex-row items-center justify-center gap-2 rounded-md px-4"
                            style={{
                                backgroundColor: isDanger ? palette.danger : palette.primaryBg,
                                opacity: isLoading ? 0.75 : 1,
                        }}>
                            {isLoading ? (
                                <ActivityIndicator
                                    size="small"
                                    color={isDanger ? tokens.themes.light.primaryText : palette.primaryText}
                                />
                            ) : null}
                            <Text
                                className="text-sm font-semibold"
                                style={{
                                color: isDanger ? tokens.themes.light.primaryText : palette.primaryText,
                            }}>
                                {confirmLabel}
                            </Text>
                        </Pressable>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    )
}