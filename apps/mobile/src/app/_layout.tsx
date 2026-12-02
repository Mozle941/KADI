import React from 'react';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { Fraunces_900Black } from '@expo-google-fonts/fraunces';
import { Nunito_600SemiBold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';
import { SafeAreaProvider } from 'react-native-safe-area-context';

function FontGatedRoutes(): React.JSX.Element | null {
  const [loaded] = useFonts({
    Fraunces_900Black,
    Nunito_600SemiBold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });
  if (!loaded) return null;
  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function RootLayout(): React.JSX.Element {
  return <SafeAreaProvider><FontGatedRoutes /></SafeAreaProvider>;
}
