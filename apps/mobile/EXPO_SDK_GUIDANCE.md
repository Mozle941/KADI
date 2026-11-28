# Expo SDK guidance used by this client

These implementation notes preserve the relevant upstream references consulted while configuring the mobile app. The current app uses Expo SDK 58, Expo Router, Expo Clipboard, Expo's Metro config, statically exposed public environment variables, and React Native AppState.

- **Public runtime configuration:** Expo inlines `EXPO_PUBLIC_*` variables into client bundles. Reference them statically, such as `process.env.EXPO_PUBLIC_API_URL`; do not put secrets in these values. The app intentionally fails visibly when this URL is missing.
- **Workspace Metro:** Expo SDK 58 documents npm/yarn/pnpm monorepo support when using `expo/metro-config`; avoid obsolete manual `watchFolders` and `nodeModulesPaths` overrides unless a concrete workspace issue requires them.
- **Clipboard:** The SDK Clipboard API exposes `setStringAsync`, used to copy room codes.
- **App lifecycle:** React Native `AppState.addEventListener('change', ...)` returns a removable subscription; the app reconnects on foreground and removes the subscription at unmount.

## References

- Expo environment variables: https://docs.expo.dev/guides/environment-variables/
- Expo SDK 58 Clipboard: https://docs.expo.dev/versions/v58.0.0/sdk/clipboard/
- Expo monorepos: https://docs.expo.dev/guides/monorepos/
- React Native AppState: https://reactnative.dev/docs/appstate
