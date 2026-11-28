import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

export function ConnectionOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View pointerEvents="auto" accessibilityRole="alert" style={styles.overlay}>
      <View style={styles.card}><Text style={styles.title}>Reconnecting</Text><Text style={styles.message}>Actions are paused while the connection returns.</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10, backgroundColor: 'rgba(26, 4, 10, 0.82)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', backgroundColor: '#40131f', borderColor: '#ad7651', borderWidth: 1, borderRadius: 18, padding: 22, alignItems: 'center', gap: 8 },
  title: { color: '#f0d38b', fontSize: 20, fontWeight: '900' }, message: { color: '#e2c8bc', textAlign: 'center' },
});
