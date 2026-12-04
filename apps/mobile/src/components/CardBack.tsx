import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { themeTokens, type ThemeKey } from './design';
import { designTokens } from './design/theme';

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
  iceland: '▥',
  jungle: '★',
  'dragon-city': '◆',
  seabreeze: '〰',
  desert: '✦',
  'green-land': '❧',
};
const dimensions = designTokens.dimensions;
const backLayout = dimensions.cardBackLayout;
const backType = designTokens.typography;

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
      style={[styles.card, styles[size], { backgroundColor: colors.cardBack, borderColor: colors.cardBackAccent }, style]}
    >
      <View style={[styles.frame, { borderColor: colors.cardBackAccent }, size === 'compact' && styles.compactFrame]} />
      {size === 'compact' ? (
        <Text style={[styles.compactMark, { color: colors.cardBackAccent }]}>{mark}</Text>
      ) : (
        <View style={styles.art}>
          <Text style={[styles.corner, { color: colors.cardBackAccent }]}>{mark}</Text>
          <View style={[styles.medallion, { borderColor: colors.cardBackAccent, backgroundColor: colors.backgroundDeep }]}>
            <Text style={[styles.motif, { color: colors.cardBackAccent }]}>{mark}</Text>
          </View>
          <Text style={[styles.wordmark, { color: colors.foreground }]}>{theme.toUpperCase()}</Text>
          <Text style={[styles.cornerBottom, { color: colors.cardBackAccent }]}>{mark}</Text>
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
    borderWidth: designTokens.border.hairline,
    ...designTokens.shadow.card,
  },
  compact: { width: dimensions.compactCardBackWidth, height: dimensions.compactCardBackHeight, borderRadius: backLayout.compactRadius, borderWidth: backLayout.compactBorder },
  pile: { width: dimensions.pileCardBackWidth, height: dimensions.pileCardBackHeight, borderRadius: backLayout.pileRadius },
  flight: { width: dimensions.flightCardBackWidth, height: dimensions.flightCardBackHeight, borderRadius: backLayout.flightRadius, borderWidth: backLayout.flightBorder },
  frame: { position: 'absolute', left: backLayout.frameInset, right: backLayout.frameInset, top: backLayout.frameInset, bottom: backLayout.frameInset, borderWidth: backLayout.frameBorder, borderRadius: backLayout.frameRadius },
  compactFrame: { left: backLayout.compactFrameInset, right: backLayout.compactFrameInset, top: backLayout.compactFrameInset, bottom: backLayout.compactFrameInset, borderWidth: backLayout.compactFrameBorder, borderRadius: backLayout.compactFrameRadius },
  compactMark: { fontFamily: backType.family.card, fontSize: backType.cardBackSize.compactMark, lineHeight: backType.cardBackSize.compactMarkLineHeight, fontWeight: backType.weight.black },
  art: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', top: backLayout.cornerTop, fontFamily: backType.family.card, fontSize: backType.cardBackSize.corner, lineHeight: backType.cardBackSize.cornerLineHeight },
  cornerBottom: { position: 'absolute', bottom: backLayout.cornerBottom, fontFamily: backType.family.card, fontSize: backType.cardBackSize.corner, lineHeight: backType.cardBackSize.cornerLineHeight, transform: [{ rotate: '180deg' }] },
  medallion: { width: backLayout.medallion, height: backLayout.medallion, alignItems: 'center', justifyContent: 'center', borderRadius: backLayout.medallionRadius, borderWidth: backLayout.medallionBorder },
  motif: { fontFamily: backType.family.card, fontSize: backType.cardBackSize.motif, lineHeight: backType.cardBackSize.motifLineHeight, fontWeight: backType.weight.black },
  wordmark: { position: 'absolute', bottom: backLayout.wordmarkBottom, fontFamily: backType.family.card, fontSize: backType.cardBackSize.wordmark, fontWeight: backType.weight.black, letterSpacing: backType.cardBackSize.wordmarkTracking },
});
