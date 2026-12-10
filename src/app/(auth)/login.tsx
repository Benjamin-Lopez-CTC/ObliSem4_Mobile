import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Easing,
    Image,
    KeyboardAvoidingView,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScalePressable } from '@/components/MotionPrimitives';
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
import { tokens } from '@/theme/tokens';
import { ApiError } from '@/utils/errors';

const logoSource = require('../../../assets/images/memoriasLogo256.png');

export default function LoginScreen() {
    const router = useRouter();
    const { signIn } = useAuth();
    const { isDark } = useAppTheme();
    const toast = useToast();

    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Modal para cambiar la URL de la API dinamicamente (con animación suave de entrada y salida)
    const [isServerModalOpen, setIsServerModalOpen] = useState(false);
    const [serverModalRendered, setServerModalRendered] = useState(false);
    const serverModalRenderedRef = useRef(false);
    serverModalRenderedRef.current = serverModalRendered;
    const serverBackdropOpacity = useRef(new Animated.Value(0)).current;
    const serverCardScale = useRef(new Animated.Value(0.94)).current;

    useEffect(() => {
        if (isServerModalOpen) {
            setServerModalRendered(true);
            serverBackdropOpacity.stopAnimation();
            serverCardScale.stopAnimation();
            serverBackdropOpacity.setValue(0);
            serverCardScale.setValue(0.94);

            Animated.parallel([
                Animated.timing(serverBackdropOpacity, {
                    toValue: 1,
                    duration: 180,
                    easing: Easing.out(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.timing(serverCardScale, {
                    toValue: 1,
                    duration: 210,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: true,
                }),
            ]).start();
        } else if (serverModalRenderedRef.current) {
            Animated.parallel([
                Animated.timing(serverBackdropOpacity, {
                    toValue: 0,
                    duration: 150,
                    easing: Easing.in(Easing.quad),
                    useNativeDriver: true,
                }),
                Animated.timing(serverCardScale, {
                    toValue: 0.95,
                    duration: 150,
                    easing: Easing.in(Easing.quad),
                    useNativeDriver: true,
                }),
            ]).start(({ finished }) => {
                if (finished) setServerModalRendered(false);
            });
        }
    }, [isServerModalOpen, serverBackdropOpacity, serverCardScale]);
    const [serverUrlInput, setServerUrlInput] = useState(getApiBaseUrl());
    const [isTestingUrl, setIsTestingUrl] = useState(false);
    const [serverStatus, setServerStatus] = useState<{ ok: boolean; message: string } | null>(null);

    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    async function handleLogin() {
        setErrorMessage(null);
        const trimmedEmail = email.trim();

        if (!trimmedEmail || !password) {
            setErrorMessage('Completá tu email y contraseña');
            return;
        }

        setIsSubmitting(true);
        try {
            await signIn({ email: trimmedEmail, password });
            router.replace('/(drawer)');
        } catch (err) {
            if (err instanceof ApiError) {
                setErrorMessage(err.status === 401 ? 'Credenciales inválidas' : err.message);
            } else {
                setErrorMessage('No se pudo iniciar sesión.');
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    function openServerModal() {
        setServerUrlInput(getApiBaseUrl());
        setServerStatus(null);
        setIsServerModalOpen(true);
    }

    async function handleTestServer() {
        setIsTestingUrl(true);
        setServerStatus(null);
        try {
            const res = await testApiConnection(serverUrlInput);
            setServerStatus(res);
        } finally {
            setIsTestingUrl(false);
        }
    }

    async function handleSaveServer() {
        const saved = await setApiBaseUrl(serverUrlInput);
        setServerUrlInput(saved);
        setIsServerModalOpen(false);
        toast.showSuccess(`Servidor actualizado: ${saved}`);
    }

    async function handleResetServer() {
        const fallback = await resetApiBaseUrl();
        setServerUrlInput(fallback);
        setServerStatus(null);
        toast.showInfo('URL restaurada al valor por defecto.');
    }

    return(
        <SafeAreaView className="flex-1 bg-canvas dark:bg-canvas-dark">
        {/* Botón discreto de configuración de servidor API arriba a la derecha */}
        <View className="flex-row justify-end px-4 pt-2">
            <Pressable
            onPress={openServerModal}
            accessibilityLabel="Configurar servidor API"
            className="h-11 w-11 items-center justify-center rounded-md border border-hairline bg-surface active:opacity-80 dark:border-hairline-dark dark:bg-surface-dark">
            <Ionicons name="server-outline" size={18} color={palette.subtext} />
            </Pressable>
        </View>

        <KeyboardAvoidingView behavior="padding" className="flex-1">
            <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }}
            keyboardShouldPersistTaps="handled">
            <View className="mx-auto w-full max-w-sm gap-6">
                {/* Marca Memorias */}
                <View className="flex-row items-center justify-center gap-3.5">
                <Image source={logoSource} className="h-16 w-16 rounded-xl" resizeMode="contain" />
                <Text className="text-3xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                    Memorias
                </Text>
                </View>

                {/* Tarjeta de login */}
                <View className="gap-5 rounded-lg border border-hairline bg-surface p-6 dark:border-hairline-dark dark:bg-surface-dark">
                <View className="gap-1">
                    <Text className="text-2xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                    Iniciar sesión
                    </Text>
                    <Text className="text-sm text-subtext dark:text-subtext-dark">
                    Ingresá tus credenciales para continuar.
                    </Text>
                </View>

                {errorMessage && (
                    <View className="flex-row items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2.5 dark:border-danger-dark dark:bg-danger-soft-dark">
                    <View className="mt-1.5 h-2 w-2 rounded-full bg-danger dark:bg-danger-dark" />
                    <Text className="flex-1 text-sm leading-5 text-danger dark:text-danger-dark">
                        {errorMessage}
                    </Text>
                    </View>
                )}

                <View className="gap-4">
                    {/* Email */}
                    <View className="gap-1.5">
                    <Text className="text-sm font-medium text-ink dark:text-ink-dark">Email</Text>
                    <TextInput
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="email"
                        placeholder="nombre@ejemplo.com"
                        placeholderTextColor={palette.mutedText}
                        className="min-h-[48px] rounded-md border border-hairline bg-surface px-3.5 text-base text-ink dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark"
                    />
                    </View>

                    {/* Contraseña con botón ver/ocultar */}
                    <View className="gap-1.5">
                    <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                        Contraseña
                    </Text>
                    <View className="flex-row items-center rounded-md border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
                        <TextInput
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoComplete="password"
                        placeholder="Ingresá tu contraseña"
                        placeholderTextColor={palette.mutedText}
                        onSubmitEditing={() => void handleLogin()}
                        className="min-h-[48px] flex-1 px-3.5 text-base text-ink dark:text-ink-dark"
                        />
                        <Pressable
                        onPress={() => setShowPassword((prev) => !prev)}
                        accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                        className="h-12 w-12 items-center justify-center">
                        <Ionicons
                            name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                            size={20}
                            color={palette.subtext}
                        />
                        </Pressable>
                    </View>
                    </View>
                </View>

                <ScalePressable
                    disabled={isSubmitting}
                    onPress={() => void handleLogin()}
                    className="min-h-[48px] flex-row items-center justify-center rounded-md bg-primary-bg px-4 disabled:opacity-50 dark:bg-primary-bg-dark">
                    {isSubmitting ? (
                    <ActivityIndicator size="small" color={palette.primaryText} />
                    ) : (
                    <Text className="text-base font-medium text-primary-text dark:text-primary-text-dark">
                        Iniciar sesión
                    </Text>
                    )}
                </ScalePressable>

                <View
                    className="flex-row items-center justify-center gap-1.5 pt-4"
                    style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                    <Text className="text-sm text-subtext dark:text-subtext-dark">¿No tenés cuenta?</Text>
                    <Link href="/(auth)/register" asChild>
                    <Pressable className="py-1">
                        <Text className="text-sm font-semibold text-ink underline dark:text-ink-dark">
                        Registrate
                        </Text>
                    </Pressable>
                    </Link>
                </View>
                </View>
            </View>
            </ScrollView>
        </KeyboardAvoidingView>

        {/* Modal de configuración dinámica de URL de API */}
        {serverModalRendered ? (
        <Modal
            visible={serverModalRendered}
            transparent
            animationType="none"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={() => setIsServerModalOpen(false)}>
            <View className="flex-1 items-center justify-center px-5">
            <Animated.View
                style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: palette.scrim, opacity: serverBackdropOpacity },
                ]}>
                <Pressable
                    onPress={() => setIsServerModalOpen(false)}
                    style={StyleSheet.absoluteFill}
                />
            </Animated.View>
            <Animated.View
                style={{
                    opacity: serverBackdropOpacity,
                    transform: [{ scale: serverCardScale }],
                }}
                className="w-full max-w-sm gap-4 rounded-lg border border-hairline bg-surface p-5 dark:border-hairline-dark dark:bg-surface-dark">
                <View
                    className="flex-row items-center justify-between pb-3"
                    style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
                <Text className="text-base font-semibold text-ink dark:text-ink-dark">
                    Servidor de la API
                </Text>
                <Pressable
                    onPress={() => setIsServerModalOpen(false)}
                    className="h-8 w-8 items-center justify-center">
                    <Ionicons name="close" size={18} color={palette.subtext} />
                </Pressable>
                </View>

                <View className="gap-1.5">
                <Text className="text-xs font-medium text-ink dark:text-ink-dark">URL base</Text>
                <TextInput
                    value={serverUrlInput}
                    onChangeText={setServerUrlInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={getDefaultApiBaseUrl()}
                    placeholderTextColor={palette.mutedText}
                    className="min-h-[44px] rounded-md border border-hairline bg-canvas px-3 font-mono text-xs text-ink dark:border-hairline-dark dark:bg-canvas-dark dark:text-ink-dark"
                />
                <Text className="font-mono text-[10px] text-subtext dark:text-subtext-dark">
                    Ejemplo LAN: http://192.168.1.10:5026
                </Text>
                </View>

                {serverStatus && (
                <Text
                    className={`font-mono text-xs ${
                    serverStatus.ok
                        ? 'text-ink dark:text-ink-dark'
                        : 'text-danger dark:text-danger-dark'
                    }`}>
                    {serverStatus.message}
                </Text>
                )}

                <View className="flex-row items-center justify-between gap-2 pt-2">
                <Pressable
                    onPress={() => void handleResetServer()}
                    className="min-h-[40px] justify-center px-2">
                    <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                    Restaurar
                    </Text>
                </Pressable>

                <View className="flex-row gap-2">
                    <Pressable
                    disabled={isTestingUrl}
                    onPress={() => void handleTestServer()}
                    className="min-h-[40px] items-center justify-center rounded-md border border-hairline-strong px-3 active:opacity-80 dark:border-hairline-strong-dark">
                    <Text className="text-xs font-medium text-ink dark:text-ink-dark">
                        {isTestingUrl ? 'Probando...' : 'Probar'}
                    </Text>
                    </Pressable>

                    <Pressable
                    onPress={() => void handleSaveServer()}
                    className="min-h-[40px] items-center justify-center rounded-md bg-primary-bg px-3.5 active:opacity-80 dark:bg-primary-bg-dark">
                    <Text className="text-xs font-medium text-primary-text dark:text-primary-text-dark">
                        Guardar
                    </Text>
                    </Pressable>
                </View>
                </View>
            </Animated.View>
            </View>
        </Modal>
        ) : null}
        </SafeAreaView>
    );
}