import React, { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    Linking,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import { getApiBaseUrl } from '@/services/config';
import { tokens } from '@/theme/tokens';

interface AttachmentPreviewProps {
    attachmentUrl?: string | null;
    attachmentName?: string | null;
    attachmentType?: string | null;
    compact?: boolean;
}

function resolveAttachmentUrl(rawUrl?: string | null): string | null {
    if (!rawUrl || !rawUrl.trim()) return null;
    const trimmed = rawUrl.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    const base = getApiBaseUrl().replace(/\/+$/, '');
    const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${base}${path}`;
}

function formatSeconds(totalSeconds: number): string {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
    const mins = Math.floor(totalSeconds / 60);
    const secs = Math.floor(totalSeconds % 60);
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

async function openExternalUrl(url: string) {
    try {
        await WebBrowser.openBrowserAsync(url);
    } catch {
        await Linking.openURL(url);
    }
}

interface AudioPlayerCardProps {
    url: string;
    name: string;
}

// Subcomponente dedicado para que useAudioPlayer solo se instancie con adjuntos de audio
function AudioAttachmentPlayer({ url, name }: AudioPlayerCardProps) {
  const { isDark } = useAppTheme();
  const palette = isDark ? tokens.themes.dark : tokens.themes.light;

  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  const duration = status.duration > 0 ? status.duration : 0;
  const currentTime = Math.min(status.currentTime || 0, duration || status.currentTime || 0);
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const handleTogglePlay = async () => {
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || (duration > 0 && currentTime >= duration - 0.15)) {
      await player.seekTo(0);
    }
    player.play();
  };

  return (
        <View className="gap-3 rounded-lg border border-hairline bg-elevated p-3.5 dark:border-hairline-dark dark:bg-elevated-dark">
            <View className="flex-row items-center gap-3">
                <Pressable
                    onPress={() => void handleTogglePlay()}
                    className="h-11 w-11 items-center justify-center rounded-full bg-primary-bg dark:bg-primary-bg-dark">
                    {status.isBuffering ? (
                        <ActivityIndicator size="small" color={palette.primaryText} />
                    ) : (
                        <Ionicons
                            name={status.playing ? 'pause' : 'play'}
                            size={18}
                            color={palette.primaryText}
                        />
                    )}
                </Pressable>

                <View className="flex-1 gap-1">
                    <Text
                        numberOfLines={1}
                        className="text-sm font-medium text-ink dark:text-ink-dark">
                        {name}
                    </Text>
                    <View className="flex-row items-center justify-between">
                        <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                            {formatSeconds(currentTime)} / {formatSeconds(duration)}
                        </Text>
                        <Text className="font-mono text-[11px] text-muted-text dark:text-muted-text-dark">
                            Audio
                        </Text>
                    </View>
                </View>

                <Pressable
                    onPress={() => void openExternalUrl(url)}
                    accessibilityLabel="Abrir audio en navegador"
                    className="h-10 w-10 items-center justify-center rounded-md border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
                    <Ionicons name="open-outline" size={16} color={palette.subtext} />
                </Pressable>
            </View>

            <View className="h-1.5 w-full overflow-hidden rounded-full bg-hairline dark:bg-hairline-dark">
                <View
                    className="h-full rounded-full"
                    style={{
                        width: `${progressPercent}%`,
                        backgroundColor: palette.ink,
                }} />
            </View>
        </View>
    );
}

function ArchiveBadgeIcon() {
    return (
        <View className="h-11 w-11 items-center justify-center overflow-hidden rounded-lg border border-hairline dark:border-hairline-dark">
            <View
                className="w-full flex-1"
                style={{ backgroundColor: tokens.accents.purple.solid }}
            />
            <View
                className="w-full flex-1"
                style={{ backgroundColor: tokens.accents.blue.solid }}
            />
            <View
                className="w-full flex-1"
                style={{ backgroundColor: tokens.accents.green.solid }}
            />
            <View
                className="absolute h-3.5 w-4 rounded-sm"
                style={{ backgroundColor: tokens.accents.yellow.solid }}
            />
        </View>
    );
}

export function AttachmentPreview({
    attachmentUrl,
    attachmentName,
    attachmentType,
    compact = false,
}: AttachmentPreviewProps) {
    const { isDark } = useAppTheme();
    const insets = useSafeAreaInsets();
    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    const [lightboxOpen, setLightboxOpen] = useState(false);
    const [imageError, setImageError] = useState(false);

    const resolvedUrl = useMemo(() => resolveAttachmentUrl(attachmentUrl), [attachmentUrl]);
    const displayName = attachmentName?.trim() || 'Archivo adjunto';
    const mime = (attachmentType || '').toLowerCase();
    const lowerName = displayName.toLowerCase();

    if (!resolvedUrl && !attachmentName) {
        return null;
    }

    const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(lowerName);
    const isAudio = mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(lowerName);
    const isPdf = mime === 'application/pdf' || lowerName.endsWith('.pdf');
    const isArchive =
        mime.includes('zip') ||
        mime.includes('rar') ||
        mime.includes('7z') ||
        mime.includes('tar') ||
        mime.includes('gzip') ||
        /\.(zip|rar|7z|tar|gz)$/i.test(lowerName);

    // 1. Audio inline
    if (isAudio && resolvedUrl) {
        return <AudioAttachmentPlayer url={resolvedUrl} name={displayName} />;
    }

    // 2. Imagen + lightbox a pantalla completa
    if (isImage && resolvedUrl && !imageError) {
        return (
        <>
            <Pressable
                onPress={() => setLightboxOpen(true)}
                className="overflow-hidden rounded-lg border border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark">
                <Image
                    source={{ uri: resolvedUrl }}
                    resizeMode="cover"
                    onError={() => setImageError(true)}
                    className={compact ? 'h-32 w-full' : 'h-48 w-full'}
                />
                <View
                    className="flex-row items-center justify-between gap-2 px-3 py-2.5"
                    style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                    <View className="flex-1 flex-row items-center gap-2">
                        <Ionicons name="image-outline" size={15} color={palette.subtext} />
                        <Text
                            numberOfLines={1}
                            className="flex-1 font-mono text-xs text-ink dark:text-ink-dark">
                            {displayName}
                        </Text>
                    </View>
                    <Text className="font-mono text-[11px] text-subtext dark:text-subtext-dark">
                        Ampliar
                    </Text>
                </View>
            </Pressable>

            <Modal
                visible={lightboxOpen}
                transparent
                animationType="fade"
                statusBarTranslucent
                navigationBarTranslucent
                onRequestClose={() => setLightboxOpen(false)}>
                <View
                    className="flex-1 justify-between px-4"
                    style={{
                        backgroundColor: palette.scrimStrong,
                        paddingTop: Math.max(insets.top + 12, 48),
                        paddingBottom: Math.max(insets.bottom + 16, 32),
                    }}>
                    <Pressable
                        onPress={() => setLightboxOpen(false)}
                        style={StyleSheet.absoluteFill}
                    />

                    <View className="z-10 flex-row items-center justify-between gap-3">
                        <Text
                            numberOfLines={1}
                            className="flex-1 font-mono text-sm"
                            style={{ color: tokens.themes.light.primaryText }}>
                            {displayName}
                        </Text>

                        <View className="flex-row items-center gap-2">
                            <Pressable
                                onPress={() => void openExternalUrl(resolvedUrl)}
                                className="h-11 w-11 items-center justify-center rounded-full border border-hairline-strong bg-surface dark:border-hairline-strong-dark dark:bg-surface-dark">
                                <Ionicons name="open-outline" size={18} color={palette.ink} />
                            </Pressable>
                            <Pressable
                                onPress={() => setLightboxOpen(false)}
                                className="h-11 w-11 items-center justify-center rounded-full border border-hairline-strong bg-surface dark:border-hairline-strong-dark dark:bg-surface-dark">
                                <Ionicons name="close" size={20} color={palette.ink} />
                            </Pressable>
                        </View>
                    </View>

                    <View className="my-4 flex-1 items-center justify-center">
                        <Image
                            source={{ uri: resolvedUrl }}
                            resizeMode="contain"
                            className="h-full w-full"
                        />
                    </View>

                    <View className="items-center">
                        <Text
                            className="font-mono text-xs"
                            style={{ color: tokens.themes.dark.subtext }}>
                            Tocá fuera o en cerrar para volver
                        </Text>
                    </View>
                </View>
            </Modal>
        </>
        );
    }

    // 3. PDF
    if (isPdf) {
        return (
            <Pressable
                disabled={!resolvedUrl}
                onPress={() => {
                    if (resolvedUrl) void openExternalUrl(resolvedUrl);
                }}
                className="flex-row items-center gap-3 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
                <View
                    className="h-11 w-11 items-center justify-center rounded-lg"
                    style={{
                        backgroundColor: tokens.accents.red.soft,
                        borderWidth: 1,
                        borderColor: tokens.accents.red.border,
                }}>
                    <Text
                        className="font-mono text-xs font-bold"
                        style={{
                            color: isDark ? tokens.accents.red.textDark : tokens.accents.red.textLight,
                        }}>
                        PDF
                    </Text>
                </View>

                <View className="flex-1 gap-0.5">
                    <Text
                        numberOfLines={1}
                        className="text-sm font-medium text-ink dark:text-ink-dark">
                        {displayName}
                    </Text>
                    <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                        Documento PDF · Tocá para abrir
                    </Text>
                </View>

                <Ionicons name="open-outline" size={18} color={palette.subtext} />
            </Pressable>
        );
    }

    // 4. Archivo comprimido (ZIP / RAR / 7Z)
    if (isArchive) {
        return (
        <Pressable
            disabled={!resolvedUrl}
            onPress={() => {
            if (resolvedUrl) void openExternalUrl(resolvedUrl);
            }}
            className="flex-row items-center gap-3 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <ArchiveBadgeIcon />

            <View className="flex-1 gap-0.5">
                <Text
                    numberOfLines={1}
                    className="text-sm font-medium text-ink dark:text-ink-dark">
                    {displayName}
                </Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    Archivo comprimido · Abrir / Descargar
                </Text>
            </View>

            <Ionicons name="download-outline" size={18} color={palette.subtext} />
        </Pressable>
        );
    }

    // 5. Genérico (o fallback si falló la carga de imagen)
    return (
        <Pressable
            disabled={!resolvedUrl}
            onPress={() => {
                if (resolvedUrl) void openExternalUrl(resolvedUrl);
            }}
            className="flex-row items-center gap-3 rounded-lg border border-hairline bg-elevated p-3 dark:border-hairline-dark dark:bg-elevated-dark">
            <View className="h-11 w-11 items-center justify-center rounded-lg border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
                <Ionicons name="document-attach-outline" size={20} color={palette.subtext} />
            </View>

            <View className="flex-1 gap-0.5">
                <Text
                    numberOfLines={1}
                    className="text-sm font-medium text-ink dark:text-ink-dark">
                    {displayName}
                </Text>
                <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    {imageError
                        ? 'No se pudo previsualizar la imagen · Abrir'
                        : attachmentType || 'Archivo adjunto · Abrir'}
                </Text>
            </View>

            {resolvedUrl ? (
                <Ionicons name="open-outline" size={18} color={palette.subtext} />
            ) : null}
        </Pressable>
    );
}