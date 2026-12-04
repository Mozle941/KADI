import React, { type PropsWithChildren, type ReactNode, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AccessibilityRole,
  type PressableProps,
  type TextInputProps,
  type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Ellipse } from 'react-native-svg';
import { designTokens, themeOptions, themeTokens } from './theme';
import type { ThemeKey, ThemeTokens, ThemeOption, SeatShape, TableShape, EnvironmentPattern, TableMotif } from './theme';

export { designTokens, themeOptions, themeTokens, withAlpha } from './theme';
export type { ThemeKey, ThemeTokens, ThemeOption, SeatShape, TableShape, EnvironmentPattern, TableMotif } from './theme';

export interface AppFrameProps extends ViewProps {
  web?: boolean;
}

export function AppFrame({ children, style, web = Platform.OS === 'web', ...props }: PropsWithChildren<AppFrameProps>): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return <View {...props} style={[styles.frame, web ? styles.webFrame : { paddingTop: insets.top, paddingBottom: insets.bottom }, style]}>{children}</View>;
}

export function ScreenBackground({ children, style, theme = 'casino', ...props }: PropsWithChildren<ViewProps & { theme?: ThemeKey }>): React.JSX.Element {
  const colors = themeTokens[theme];
  return <View {...props} style={[styles.screenBackground, { backgroundColor: colors.backgroundDeep }, style]}>{children}</View>;
}

export function RoomBackground({ children, theme, style, ...props }: PropsWithChildren<ViewProps & { theme: ThemeKey }>): React.JSX.Element {
  const colors = themeTokens[theme];
  return <View {...props} style={[styles.roomBackground, { backgroundColor: colors.backgroundDeep }, style]}>{children}</View>;
}

type ButtonProps = Omit<PressableProps, 'children'> & {
  label: string;
  children?: ReactNode;
  compact?: boolean;
};

function ButtonBase({ label, children, compact, style, accessibilityRole, outlined = false, ...props }: ButtonProps & { outlined?: boolean }): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  return <Pressable
    {...props}
    accessibilityRole={accessibilityRole ?? 'button'}
    accessibilityLabel={label}
    onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.button, compact && styles.compactButton, outlined ? styles.outlineButton : styles.primaryButton, pressed && styles.pressed, focused && styles.focused, typeof style === 'function' ? style({ pressed }) : style]}
  >
    {outlined
      ? <Text style={[styles.buttonText, styles.outlineText]}>{children ?? label}</Text>
      : <LinearGradient colors={designTokens.gradient.goldButton} style={styles.buttonGradient}><Text style={styles.buttonText}>{children ?? label}</Text></LinearGradient>}
  </Pressable>;
}

export function PrimaryButton(props: ButtonProps): React.JSX.Element {
  return <ButtonBase {...props} />;
}

export function OutlineButton(props: ButtonProps): React.JSX.Element {
  return <ButtonBase {...props} outlined />;
}

export interface TextFieldProps extends TextInputProps {
  label: string;
}

export function TextField({ label, style, onFocus, onBlur, ...props }: TextFieldProps): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  return <TextInput
    {...props}
    accessibilityLabel={props.accessibilityLabel ?? label}
    placeholderTextColor={props.placeholderTextColor ?? designTokens.colors.gold}
    onFocus={(event) => { setFocused(true); onFocus?.(event); }}
    onBlur={(event) => { setFocused(false); onBlur?.(event); }}
    style={[styles.field, focused && styles.fieldFocused, style]}
  />;
}

export function ScreenHeader({ title, onBack, right, theme = 'casino' }: { title: string; onBack?: () => void; right?: ReactNode; theme?: ThemeKey }): React.JSX.Element {
  const colors = themeTokens[theme];
  return <View style={[styles.header, { backgroundColor: colors.environmentColor, borderColor: colors.border }]}>
    {onBack
      ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={({ pressed }) => [styles.backButton, { borderColor: colors.accent }, pressed && styles.pressed]}><Text style={[styles.backGlyph, { color: colors.accent }]}>‹</Text></Pressable>
      : <View style={styles.headerSpacer} />}
    <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.accent }]}>{title}</Text>
    <View style={styles.headerRight}>{right}</View>
  </View>;
}

export function CoinPill({ amount, label = 'Coins' }: { amount: string | number; label?: string }): React.JSX.Element {
  return <View accessibilityRole="text" accessibilityLabel={`${amount} ${label}`} style={styles.coin}>
    <View style={styles.coinMedallion}><View style={styles.coinCenter} /></View>
    <Text style={styles.coinText}>{amount}</Text>
  </View>;
}

export function Avatar({ label, color = designTokens.colors.goldLight, size = designTokens.dimensions.avatar, theme = 'casino', accessibilityLabel }: { label: string; color?: string; size?: number; theme?: ThemeKey; accessibilityLabel?: string }): React.JSX.Element {
  const shape = themeTokens[theme].seatShape;
  const radius = shape === 'square' ? designTokens.radius.small : shape === 'rounded' ? size * 0.3 : size / 2;
  return <View accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? label} style={[styles.avatar, { width: size, height: size, borderRadius: radius, backgroundColor: color }]}>
    <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{label}</Text>
  </View>;
}

export function EllipseTable({ theme, style, children }: PropsWithChildren<{ theme: ThemeKey; style?: ViewProps['style'] }>): React.JSX.Element {
  const colors = themeTokens[theme];
  return <View accessibilityRole="image" accessibilityLabel={`${theme} game table`} style={[styles.tableOuter, { shadowColor: designTokens.shadow.color }, style]}>
    <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Ellipse cx="50%" cy="50%" rx="49%" ry="49%" fill={colors.rail} />
      <Ellipse cx="50%" cy="50%" rx="46.5%" ry="45.5%" fill={colors.border} />
      <Ellipse cx="50%" cy="50%" rx="40.5%" ry="36.5%" fill={colors.felt} />
    </Svg>
    <View style={styles.tableChildren}>{children}</View>
  </View>;
}

export function ThemeCardBack({ theme, width = designTokens.dimensions.cardBackWidth }: { theme: ThemeKey; width?: number }): React.JSX.Element {
  const colors = themeTokens[theme];
  return <View
    accessibilityRole="image"
    accessibilityLabel={`${theme} card back`}
    style={[styles.cardBack, { width, height: width * designTokens.dimensions.cardAspectRatio, backgroundColor: colors.cardBack, borderColor: colors.cardBackAccent, borderRadius: width * 0.14 }]}
  />;
}

const colors = designTokens.colors;
const spacing = designTokens.spacing;
const radius = designTokens.radius;
const dimensions = designTokens.dimensions;
const typography = designTokens.typography;
const border = designTokens.border;
const shadow = designTokens.shadow;

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: '100%', overflow: 'hidden', backgroundColor: colors.menuBackground },
  webFrame: { width: '100%', maxWidth: dimensions.webPhoneWidth, alignSelf: 'center' },
  screenBackground: { flex: 1, overflow: 'hidden', paddingHorizontal: dimensions.screenGutter, paddingTop: spacing.xlarge, paddingBottom: spacing.xlarge },
  roomBackground: { flex: 1, overflow: 'hidden' },
  button: { minHeight: dimensions.control, borderRadius: radius.medium, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xlarge, overflow: 'hidden' },
  buttonGradient: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  compactButton: { minHeight: dimensions.touchTarget, alignSelf: 'flex-start' },
  primaryButton: { backgroundColor: colors.goldLight, borderBottomWidth: border.buttonEdge, borderBottomColor: colors.gold },
  outlineButton: { backgroundColor: colors.panel, borderWidth: border.standard, borderColor: colors.gold, borderBottomWidth: border.raised, borderBottomColor: colors.scrim },
  pressed: { opacity: designTokens.opacity.pressed },
  focused: { borderWidth: border.strong, borderColor: colors.goldLight },
  buttonText: { color: colors.ink, fontFamily: typography.family.display, fontSize: typography.size.control, fontWeight: typography.weight.black, letterSpacing: typography.tracking.compact },
  outlineText: { color: colors.white },
  field: { minHeight: dimensions.field, borderRadius: radius.small, borderWidth: border.hairline, borderColor: colors.gold, backgroundColor: colors.panel, color: colors.white, paddingHorizontal: spacing.large, fontSize: typography.size.control, fontFamily: typography.family.body },
  fieldFocused: { borderColor: colors.goldLight, borderWidth: border.strong },
  header: { minHeight: dimensions.header, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.small, borderBottomWidth: border.strong, paddingHorizontal: spacing.small },
  backButton: { width: dimensions.touchTarget, height: dimensions.touchTarget, borderRadius: radius.capsule, borderWidth: border.standard, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: typography.size.display, lineHeight: typography.lineHeight.display, marginTop: -spacing.xsmall },
  headerSpacer: { width: dimensions.touchTarget, height: dimensions.touchTarget },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: typography.size.title, fontFamily: typography.family.display, fontWeight: typography.weight.black, letterSpacing: typography.tracking.display },
  headerRight: { minWidth: dimensions.touchTarget, alignItems: 'flex-end' },
  coin: { minHeight: dimensions.compactControl, flexDirection: 'row', alignItems: 'center', gap: spacing.small, borderRadius: radius.capsule, borderWidth: border.standard, borderColor: colors.gold, backgroundColor: colors.panel, paddingHorizontal: spacing.medium, paddingVertical: spacing.xsmall },
  coinMedallion: { width: spacing.xlarge, height: spacing.xlarge, borderRadius: radius.capsule, borderWidth: border.raised, borderColor: colors.gold, backgroundColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' },
  coinCenter: { width: spacing.medium, height: spacing.medium, borderRadius: radius.capsule, borderWidth: border.hairline, borderColor: colors.gold },
  coinText: { color: colors.white, fontFamily: typography.family.display, fontWeight: typography.weight.black },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: border.raised, borderColor: colors.gold },
  avatarText: { color: colors.ink, fontFamily: typography.family.display, fontWeight: typography.weight.black },
  tableOuter: { width: '100%', aspectRatio: dimensions.tableAspectRatio, justifyContent: 'center', alignItems: 'center', overflow: 'hidden', shadowOffset: shadow.card.shadowOffset, shadowOpacity: shadow.card.shadowOpacity, shadowRadius: shadow.card.shadowRadius, elevation: shadow.card.elevation },
  tableChildren: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  cardBack: { borderWidth: border.standard, ...shadow.card },
});
