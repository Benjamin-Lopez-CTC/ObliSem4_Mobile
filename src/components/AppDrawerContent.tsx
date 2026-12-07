import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { projectsService } from '@/services/projectsService';
import { getAccentPalette, tokens } from '@/theme/tokens';
import type { ProjectReadDTO, ThemePreference } from '@/types/api';

const logoSource = require('../../assets/images/memoriasLogo256.png');

interface AppDrawerContentProps {
    navigation: {
        closeDrawer: () => void;
    };
}

export function AppDrawerContent({ navigation }: AppDrawerContentProps) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, isAuthenticated, projectsVersion, signOut } = useAuth();
    const { preference, isDark, isUpdating, setThemePreference } = useAppTheme();
    const toast = useToast();

    const [projects, setProjects] = useState<ProjectReadDTO[]>([]);
    const [searchText, setSearchText] = useState('');
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

    const palette = isDark ? tokens.themes.dark : tokens.themes.light;

    // Mantiene la lista lateral de proyectos sincronizada
    useEffect(() => {
        if (!isAuthenticated) {
            setProjects([]);
            return;
        }

        let active = true;
        projectsService
            .getAll({ isDeleted: false })
            .then((list) => {
                if (active) setProjects(list);
            })
            .catch(() => {
                // Silencioso en la carga lateral
            });

        return () => {
            active = false;
        };
    }, [isAuthenticated, projectsVersion]);

    function navigateTo(route: string) {
        setIsUserMenuOpen(false);
        navigation.closeDrawer();
        router.push(route as never);
    }

    function handleSearchSubmit() {
        const q = searchText.trim();
        setIsUserMenuOpen(false);
        navigation.closeDrawer();
        if (q) {
            router.push({ pathname: '/(drawer)/tasks', params: { q } } as never);
        } else {
            router.push('/(drawer)/tasks' as never);
        }
    }

    async function handleSelectTheme(next: ThemePreference) {
        try {
            await setThemePreference(next);
            toast.showSuccess('Tema actualizado.');
        } catch {
            toast.showError('No se pudo guardar la preferencia de tema');
        }
    }

    async function handleLogout() {
        setIsUserMenuOpen(false);
        await signOut();
    }

    const navItems: { label: string; route: string; match: string; icon: keyof typeof Ionicons.glyphMap }[] = [
        { label: 'Panel', route: '/(drawer)', match: '/', icon: 'grid-outline' },
        { label: 'Todas las tareas', route: '/(drawer)/tasks', match: '/tasks', icon: 'checkbox-outline' },
        { label: 'Calendario', route: '/(drawer)/calendar', match: '/calendar', icon: 'calendar-outline' },
        { label: 'Proyectos', route: '/(drawer)/projects', match: '/projects', icon: 'folder-outline' },
        { label: 'Papelera', route: '/(drawer)/trash', match: '/trash', icon: 'trash-outline' },
    ];

    return (
        <SafeAreaView className="flex-1 bg-surface dark:bg-surface-dark" edges={['top', 'bottom']}>
            <View className="flex-1 justify-between px-3 py-3">
                <ScrollView showsVerticalScrollIndicator={false} className="flex-1">
                    {/* Marca memorias */}
                    <Pressable
                        onPress={() => navigateTo('/(drawer)')}
                        className="mb-4 flex-row items-center gap-3 px-1.5 py-1 active:opacity-80">
                        <Image source={logoSource} className="h-10 w-10 rounded-lg" resizeMode="contain" />
                        <Text className="text-xl font-semibold tracking-tight text-ink dark:text-ink-dark">
                            Memorias
                        </Text>
                    </Pressable>

                    {/* Buscador rápido */}
                    <View className="mb-4 flex-row items-center rounded-md border border-hairline bg-canvas px-3 dark:border-hairline-dark dark:bg-canvas-dark">
                        <Ionicons name="search-outline" size={18} color={palette.mutedText} />
                        <TextInput
                            value={searchText}
                            onChangeText={setSearchText}
                            onSubmitEditing={handleSearchSubmit}
                            returnKeyType="search"
                            placeholder="Buscar tareas..."
                            placeholderTextColor={palette.mutedText}
                            className="min-h-[46px] flex-1 pl-2 text-sm text-ink dark:text-ink-dark"
                        />
                    </View>

                    {/* Navegación principal */}
                    <View className="mb-5 gap-1">
                        {navItems.map((item) => {
                            const isActive = pathname === item.match;
                            return (
                                <Pressable
                                    key={item.route}
                                    onPress={() => navigateTo(item.route)}
                                    className={`min-h-[46px] flex-row items-center justify-between rounded-md border px-3 active:opacity-80 ${
                                        isActive
                                            ? 'border-hairline bg-elevated dark:border-hairline-dark dark:bg-elevated-dark'
                                            : 'border-transparent'
                                    }`}>
                                    <View className="flex-row items-center gap-3">
                                        <Ionicons
                                            name={item.icon}
                                            size={20}
                                            color={isActive ? palette.ink : palette.subtext}
                                        />
                                        <Text
                                            className={`text-base ${
                                                isActive
                                                    ? 'font-medium text-ink dark:text-ink-dark'
                                                    : 'text-subtext dark:text-subtext-dark'
                                            }`}>
                                            {item.label}
                                        </Text>
                                    </View>

                                    {item.match === '/projects' && projects.length > 0 && (
                                        <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                                            {projects.length}
                                        </Text>
                                    )}
                                </Pressable>
                            );
                        })}
                    </View>

                    {/* Lista de proyectos del usuario */}
                    <View className="mb-4">
                        <Text className="mb-2 px-2.5 text-xs font-medium uppercase tracking-wider text-subtext dark:text-subtext-dark">
                            Proyectos
                        </Text>

                        {projects.length === 0 ? (
                            <Text className="px-2.5 font-mono text-sm text-muted-text dark:text-muted-text-dark">
                                Sin proyectos
                            </Text>
                        ) : (
                            <View className="gap-0.5">
                                {projects.map((project) => {
                                    const accent = getAccentPalette(project.accentColor);
                                    return (
                                    <Pressable
                                        key={project.id}
                                        onPress={() => navigateTo(`/(drawer)/projects/${project.id}`)}
                                        className="min-h-[44px] flex-row items-center justify-between gap-2 rounded-md px-2.5 active:bg-elevated dark:active:bg-elevated-dark">
                                        <View className="flex-1 flex-row items-center gap-2.5">
                                            <View
                                                className="h-2.5 w-2.5 rounded-full"
                                                style={{ backgroundColor: accent.solid }}
                                            />
                                            <Text
                                                numberOfLines={1}
                                                className="flex-1 text-base text-subtext dark:text-subtext-dark">
                                                {project.name}
                                            </Text>
                                        </View>
                                        <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                                            {project.completeTasks}/{project.tasksCount}
                                        </Text>
                                    </Pressable>
                                );
                                })}
                            </View>
                        )}
                    </View>
                </ScrollView>
                
                {/* Zona inferior: pestaña "Usuario" desplegable (email, rol, tema, cerrar sesión) */}
                <View className="pt-3" style={{ borderTopWidth: 1, borderTopColor: palette.hairline }}>
                    {isUserMenuOpen && (
                        <View className="mb-2.5 rounded-lg border border-hairline bg-canvas p-4 dark:border-hairline-dark dark:bg-canvas-dark">
                            <View
                                className="mb-3 flex-row items-start justify-between gap-2 pb-2.5"
                                style={{ borderBottomWidth: 1, borderBottomColor: palette.hairline }}>
                                <View className="flex-1">
                                    <Text
                                        numberOfLines={1}
                                        className="text-sm font-medium text-ink dark:text-ink-dark">
                                        {user?.email ?? 'Sin sesión'}
                                    </Text>
                                    <Text className="mt-0.5 font-mono text-xs text-subtext dark:text-subtext-dark">
                                        Rol: {user?.role ?? 'User'}
                                    </Text>
                                </View>
                                {user && (
                                    <View className="rounded border border-hairline bg-elevated px-2 py-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                                        <Text className="font-mono text-xs text-subtext dark:text-subtext-dark">
                                            #{user.id}
                                        </Text>
                                    </View>
                                )}
                            </View>

                            {/* Selector de tema (Sistema | Claro | Oscuro) */}
                            <Text className="mb-1.5 text-sm font-medium text-subtext dark:text-subtext-dark">
                                Tema
                            </Text>
                            <View className="mb-3 flex-row rounded-md border border-hairline bg-elevated p-0.5 dark:border-hairline-dark dark:bg-elevated-dark">
                                {(
                                    [
                                        { label: 'Sistema', value: null },
                                        { label: 'Claro', value: 'light' },
                                        { label: 'Oscuro', value: 'dark' },
                                    ] as { label: string; value: ThemePreference }[]
                                ).map((option) => {
                                    const active = preference === option.value;
                                    return (
                                        <Pressable
                                            key={option.label}
                                            disabled={isUpdating}
                                            onPress={() => void handleSelectTheme(option.value)}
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
                                                    {option.label}
                                                </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>

                            {/* Cerrar sesión */}
                            <Pressable
                                onPress={() => void handleLogout()}
                                className="min-h-[44px] flex-row items-center justify-between rounded-md px-2.5 active:bg-danger-soft dark:active:bg-danger-soft-dark">
                                <Text className="text-sm font-medium text-danger dark:text-danger-dark">
                                    Cerrar sesión
                                </Text>
                                <Ionicons name="log-out-outline" size={18} color={palette.danger} />
                            </Pressable>
                        </View>
                    )}

                    <Pressable
                        onPress={() => setIsUserMenuOpen((prev) => !prev)}
                        className={`min-h-[48px] flex-row items-center justify-between rounded-md border px-3 active:opacity-80 ${
                        isUserMenuOpen
                            ? 'border-hairline-strong bg-elevated dark:border-hairline-strong-dark dark:bg-elevated-dark'
                            : 'border-hairline bg-surface dark:border-hairline-dark dark:bg-surface-dark'
                    }`}>
                        <View className="flex-row items-center gap-2.5">
                            <Ionicons name="person-outline" size={19} color={palette.ink} />
                            <Text className="text-base font-medium text-ink dark:text-ink-dark">Usuario</Text>
                        </View>
                        <Ionicons
                            name={isUserMenuOpen ? 'chevron-down-outline' : 'chevron-forward-outline'}
                            size={18}
                            color={palette.subtext}
                        />
                    </Pressable>
                </View>
            </View>
        </SafeAreaView>
    );
}