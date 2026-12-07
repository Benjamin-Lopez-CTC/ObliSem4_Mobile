import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { tokens } from '@/theme/tokens';
import { ApiError } from '@/utils/errors';

const logoSource = require('../../../assets/images/memoriasLogo256.png');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,50}$/;

export default function RegisterScreen() {
    const router = useRouter();
    const { signUp } = useAuth();
    const { isDark } = useAppTheme();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const palette = isDark ? tokens.themes.dark : tokens.themes.light;
    const isPasswordValid = PASSWORD_REGEX.test(password);
    const greenHintColor = isDark ? tokens.accents.green.textDark : tokens.accents.green.textLight;

    async function handleRegister() {
        setErrorMessage(null);
        const trimmedEmail = email.trim();

        if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail) || trimmedEmail.length > 255) {
            setErrorMessage('Ingresá un email válido.');
            return;
        }

        if (!isPasswordValid) {
            setErrorMessage('La contraseña debe tener entre 8 y 50 caracteres, con letras y números.');
            return;
        }

        // Validacion de confirmacion exclusivamente en el cliente (no se envia a la API)
        if (password !== confirmPassword) {
            setErrorMessage('Las contraseñas no coinciden.');
            return;
        }

        setIsSubmitting(true);
        try {
            await signUp({ email: trimmedEmail, password });
            router.replace('/(drawer)');
        } catch (err) {
            if (err instanceof ApiError) {
                setErrorMessage(err.status === 409 ? 'El usuario ya existe.' : err.message);
            } else {
                setErrorMessage('No se pudo crear la cuenta.');
            }
        } finally {
            setIsSubmitting(false);
        }
    }

    return(
        <SafeAreaView className="flex-1 bg-canvas dark:bg-canvas-dark">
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

                    {/* Tarjeta de registro */}
                    <View className="gap-5 rounded-lg border border-hairline bg-surface p-6 dark:border-hairline-dark dark:bg-surface-dark">
                    <View className="gap-1">
                        <Text className="text-2xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                        Crear cuenta
                        </Text>
                        <Text className="text-sm text-subtext dark:text-subtext-dark">
                        Completá tus datos para empezar a organizar tus tareas.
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
                            maxLength={255}
                            placeholder="nombre@ejemplo.com"
                            placeholderTextColor={palette.mutedText}
                            className="min-h-[48px] rounded-md border border-hairline bg-surface px-3.5 text-base text-ink dark:border-hairline-dark dark:bg-surface-dark dark:text-ink-dark"
                        />
                        </View>

                        {/* Contraseña */}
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
                            autoComplete="new-password"
                            maxLength={50}
                            placeholder="Mínimo 8 caracteres"
                            placeholderTextColor={palette.mutedText}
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
                        <Text
                            className="font-mono text-xs"
                            style={{ color: isPasswordValid ? greenHintColor : palette.subtext }}>
                            8–50 caracteres, letras y números
                        </Text>
                        </View>

                        {/* Confirmar contraseña */}
                        <View className="gap-1.5">
                        <Text className="text-sm font-medium text-ink dark:text-ink-dark">
                            Confirmar contraseña
                        </Text>
                        <View className="flex-row items-center rounded-md border border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark">
                            <TextInput
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            secureTextEntry={!showConfirmPassword}
                            autoCapitalize="none"
                            autoComplete="new-password"
                            maxLength={50}
                            placeholder="Repetí tu contraseña"
                            placeholderTextColor={palette.mutedText}
                            onSubmitEditing={() => void handleRegister()}
                            className="min-h-[48px] flex-1 px-3.5 text-base text-ink dark:text-ink-dark"
                            />
                            <Pressable
                            onPress={() => setShowConfirmPassword((prev) => !prev)}
                            accessibilityLabel={
                                showConfirmPassword ? 'Ocultar confirmación' : 'Ver confirmación'
                            }
                            className="h-12 w-12 items-center justify-center">
                            <Ionicons
                                name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'}
                                size={20}
                                color={palette.subtext}
                            />
                            </Pressable>
                        </View>
                        </View>
                    </View>

                    <Pressable
                        disabled={isSubmitting}
                        onPress={() => void handleRegister()}
                        className="min-h-[48px] flex-row items-center justify-center rounded-md bg-primary-bg px-4 active:opacity-80 disabled:opacity-50 dark:bg-primary-bg-dark">
                        {isSubmitting ? (
                        <ActivityIndicator size="small" color={palette.primaryText} />
                        ) : (
                        <Text className="text-base font-medium text-primary-text dark:text-primary-text-dark">
                            Crear cuenta
                        </Text>
                        )}
                    </Pressable>

                    <View
                        className="flex-row items-center justify-center gap-1.5 pt-4"
                        style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                        <Text className="text-sm text-subtext dark:text-subtext-dark">¿Ya tenés cuenta?</Text>
                        <Link href="/(auth)/login" asChild>
                        <Pressable className="py-1">
                            <Text className="text-sm font-semibold text-ink underline dark:text-ink-dark">
                            Iniciá sesión
                            </Text>
                        </Pressable>
                        </Link>
                    </View>
                    </View>
                </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}