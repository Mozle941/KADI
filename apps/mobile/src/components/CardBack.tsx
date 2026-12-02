import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { themeTokens, type ThemeKey } from './design';

type Props = {
  size: 'compact' | 'pile' | 'flight';
  style?: StyleProp<ViewStyle>;
  testID?: string;
  theme?: ThemeKey;
};

const motifMarks: Readonly<Record<ThemeKey, string>> = {
  prison: '▥',
  casino: '◆',
  military: '★',
  ranch: '⌒',
};

export function CardBack({ size, style, testID, theme = 'casino' }: Props) {
  const colors = themeTokens[theme];
  const mark = motifMarks[theme];

  return (
    <View
      testID={testID}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.card, styles[size], { backgroundColor: colors.cardBack, borderColor: colors.accent }, style]}
    >
      <View style={[styles.frame, { borderColor: colors.accentLight }, size === 'compact' && styles.compactFrame]} />
      {size === 'compact' ? (
        <Text style={[styles.compactMark, { color: colors.accent }]}>{mark}</Text>
      ) : (
        <View style={styles.art}>
          <Text style={[styles.corner, { color: colors.accent }]}>{mark}</Text>
          <View style={[styles.medallion, { borderColor: colors.accent, backgroundColor: colors.backgroundDeep }]}>
            <Text style={[styles.motif, { color: colors.accent }]}>{mark}</Text>
          </View>
          <Text style={[styles.wordmark, { color: colors.foreground }]}>{theme.toUpperCase()}</Text>
          <Text style={[styles.cornerBottom, { color: colors.accent }]}>{mark}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#15070c',
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 2,
  },
  compact: { width: 13, height: 18, borderRadius: 2, borderWidth: 0.7 },
  pile: { width: 53, height: 77, borderRadius: 7 },
  flight: { width: 48, height: 70, borderRadius: 7, borderWidth: 1.4 },
  frame: { position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderWidth: 0.8, borderRadius: 4 },
  compactFrame: { left: 1, right: 1, top: 1, bottom: 1, borderWidth: 0.45, borderRadius: 1 },
  compactMark: { fontSize: 5, lineHeight: 6, fontWeight: '900' },
  art: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', top: 7, fontSize: 8, lineHeight: 10 },
  cornerBottom: { position: 'absolute', bottom: 6, fontSize: 8, lineHeight: 10, transform: [{ rotate: '180deg' }] },
  medallion: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1 },
  motif: { fontSize: 16, lineHeight: 20, fontWeight: '900' },
  wordmark: { position: 'absolute', bottom: 17, fontSize: 4.5, fontWeight: '900', letterSpacing: 0.8 },
});
