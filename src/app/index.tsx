import React from "react";
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from "@/context/ThemeContext";
import { tokens } from "@/theme/tokens";

export default function EntryIndex() {
    const { isAuthenticated, isHydrating } = useAuth();
    const { isDark } = useAppTheme();

    if (isHydrating) {
        return (
            <View className="flex-1 items-center justify-center bg-canvas dark:bg-canvas-dark">
                <ActivityIndicator
                    size="small"
                    color={isDark ? tokens.themes.dark.ink : tokens.themes.light.ink}
                />
            </View>
        );
    }

    return <Redirect href={isAuthenticated ? '/(drawer)' : '/(auth)/login'} />;
}