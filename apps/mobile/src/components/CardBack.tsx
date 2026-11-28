import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

type Props = {
  size: 'compact' | 'pile' | 'flight';
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function CardBack({ size, style, testID }: Props) {
  return (
    <View
      testID={testID}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.card, styles[size], style]}
    >
      <View style={[styles.frame, size === 'compact' && styles.compactFrame]} />
      {size === 'compact' ? (
        <Text style={styles.compactMark}>◆</Text>
      ) : (
        <View style={styles.art}>
          <Text style={styles.corner}>✦</Text>
          <View style={styles.medallion}><Text style={styles.spade}>♠</Text></View>
          <Text style={styles.wordmark}>NIKO · KADI</Text>
          <Text style={styles.cornerBottom}>✦</Text>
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
    backgroundColor: '#42111f',
    borderColor: '#efcf83',
    borderWidth: 1,
    shadowColor: '#15070c',
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 2,
  },
  compact: { width: 13, height: 18, borderRadius: 2, borderWidth: 0.7 },
  pile: { width: 53, height: 77, borderRadius: 7 },
  flight: { width: 48, height: 70, borderRadius: 7, borderWidth: 1.4 },
  frame: { position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderWidth: 0.8, borderColor: '#d4a34f', borderRadius: 4 },
  compactFrame: { left: 1, right: 1, top: 1, bottom: 1, borderWidth: 0.45, borderRadius: 1 },
  compactMark: { color: '#f1d58b', fontSize: 5, lineHeight: 6, fontWeight: '900' },
  art: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', top: 7, color: '#f4d995', fontSize: 8, lineHeight: 10 },
  cornerBottom: { position: 'absolute', bottom: 6, color: '#f4d995', fontSize: 8, lineHeight: 10, transform: [{ rotate: '180deg' }] },
  medallion: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: '#e7c478', backgroundColor: '#641b2c' },
  spade: { color: '#f4dda0', fontSize: 16, lineHeight: 20, fontWeight: '900' },
  wordmark: { position: 'absolute', bottom: 17, color: '#f5dda0', fontSize: 4.5, fontWeight: '900', letterSpacing: 0.8 },
});
