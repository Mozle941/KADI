import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { designTokens, themeTokens, withAlpha } from './design';
const t = themeTokens.casino, c = designTokens.colors, ty = designTokens.typography, sp = designTokens.spacing, r = designTokens.radius, b = designTokens.border;

export function ConnectionOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View pointerEvents="auto" accessibilityRole="alert" style={styles.overlay}>
      <View style={styles.card}><Text style={styles.title}>Reconnecting</Text><Text style={styles.message}>Actions are paused while the connection returns.</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10, backgroundColor: withAlpha(c.scrim, 'D1'), alignItems: 'center', justifyContent: 'center', padding: designTokens.dimensions.panelGutter + sp.large },
  card: { width: '100%', backgroundColor: c.panel, borderColor: t.border, borderWidth: b.hairline, borderRadius: r.large, padding: sp.xlarge, alignItems: 'center', gap: sp.small },
  title: { color: t.accentLight, fontFamily: ty.family.display, fontSize: ty.size.section, fontWeight: ty.weight.black }, message: { color: t.foreground, textAlign: 'center', fontSize: ty.size.body, fontFamily: ty.family.body },
});
