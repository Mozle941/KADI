import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { OutlineButton, PrimaryButton, themeTokens, type ThemeKey } from './design';

type Props = {
  visible: boolean;
  winnerName: string;
  pot: number;
  settlement: 'DONE' | 'PENDING';
  balance: number;
  isWinner?: boolean;
  isHost: boolean;
  onPlayAgain: () => void;
  onLeave: () => void;
  theme?: ThemeKey;
};

export function GameOverModal({
  visible,
  winnerName,
  pot,
  settlement,
  balance,
  isWinner = false,
  isHost,
  onPlayAgain,
  onLeave,
  theme = 'casino',
}: Props): React.JSX.Element | null {
  const colors = themeTokens[theme];

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <View accessibilityViewIsModal style={[styles.screen, { backgroundColor: colors.backgroundDeep }]}>
        <View pointerEvents="none" style={[styles.glow, { backgroundColor: colors.background }]} />
        <Text accessibilityElementsHidden style={[styles.watermark, { color: colors.foreground }]}>♠</Text>

        <View style={styles.content}>
          <Text style={[styles.eyebrow, { color: colors.mutedText }]}>NIKO KADI  ·  FINAL RESULT</Text>
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.accent }]}>
            {isWinner ? 'You won!' : `${winnerName} wins`}
          </Text>
          <Text style={[styles.message, { color: colors.foreground }]}>
            {isWinner ? 'Niko Kadi called. The table is yours.' : 'The hand is over.'}
          </Text>

          <View style={styles.spacer} />
          <View style={styles.metrics}>
            <View style={[styles.metric, { borderColor: colors.border }]}>
              <Text style={[styles.metricLabel, { color: colors.mutedText }]}>COINS</Text>
              <Text style={[styles.metricValue, { color: colors.accent }]}>+{pot.toLocaleString()}</Text>
            </View>
            <View style={[styles.metric, { borderColor: colors.border }]}>
              <Text style={[styles.metricLabel, { color: colors.mutedText }]}>POT</Text>
              <Text style={[styles.metricValue, { color: colors.accent }]}>{pot.toLocaleString()}</Text>
            </View>
          </View>
          <Text style={[styles.settlement, { color: colors.foreground }]}>
            {settlement === 'DONE' ? 'Payout complete' : 'Payout pending'}
          </Text>
          <Text style={[styles.balance, { color: colors.mutedText }]}>Your balance · {balance.toLocaleString()} coins</Text>

          <View style={styles.actions}>
            {isHost || isWinner ? (
              <PrimaryButton label="Play again" onPress={onPlayAgain} style={styles.button} />
            ) : (
              <Text style={[styles.waiting, { color: colors.mutedText }]}>Waiting for host to start again</Text>
            )}
            <OutlineButton label="Leave room" onPress={onLeave} style={styles.button} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    width: '150%',
    height: '70%',
    top: -180,
    alignSelf: 'center',
    borderRadius: 500,
    opacity: 0.48,
  },
  watermark: {
    position: 'absolute',
    right: -32,
    top: '18%',
    fontSize: 270,
    lineHeight: 300,
    opacity: 0.055,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 28,
    paddingTop: 42,
    paddingBottom: 28,
    alignItems: 'center',
  },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 2.2, textAlign: 'center' },
  heading: { marginTop: 22, fontSize: 42, lineHeight: 48, fontWeight: '900', textAlign: 'center' },
  message: { marginTop: 8, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  spacer: { flex: 1, minHeight: 36 },
  metrics: { width: '100%', flexDirection: 'row', gap: 10 },
  metric: {
    flex: 1,
    minHeight: 92,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  metricLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  metricValue: { fontSize: 25, fontWeight: '900' },
  settlement: { marginTop: 18, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  balance: { marginTop: 6, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  actions: { width: '100%', gap: 12, marginTop: 28 },
  button: { width: '100%' },
  waiting: { minHeight: 56, textAlign: 'center', textAlignVertical: 'center', fontWeight: '800' },
});
