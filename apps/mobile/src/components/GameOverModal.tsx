import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { OutlineButton, PrimaryButton, themeTokens, designTokens, withAlpha, type ThemeKey } from './design';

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

const d = designTokens.dimensions, sp = designTokens.spacing, r = designTokens.radius, ty = designTokens.typography, b = designTokens.border, c = designTokens.colors;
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
    maxWidth: d.webPhoneWidth,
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
    right: -sp.xxlarge,
    top: '18%',
    fontSize: ty.size.hero * 6,
    lineHeight: ty.lineHeight.display * 7.5,
    opacity: 0.055,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: d.webPhoneWidth,
    alignSelf: 'center',
    paddingHorizontal: d.screenGutter + sp.small,
    paddingTop: sp.xxxlarge,
    paddingBottom: sp.xlarge,
    alignItems: 'center',
  },
  eyebrow: { fontFamily: ty.family.display, fontSize: ty.size.caption, fontWeight: ty.weight.black, letterSpacing: ty.tracking.label, textAlign: 'center' },
  heading: { marginTop: sp.xlarge, fontFamily: ty.family.display, fontSize: ty.size.hero, lineHeight: ty.lineHeight.display + sp.small, fontWeight: ty.weight.black, textAlign: 'center' },
  message: { marginTop: sp.small, fontFamily: ty.family.body, fontSize: ty.size.body, lineHeight: ty.lineHeight.title, textAlign: 'center' },
  spacer: { flex: 1, minHeight: sp.xxxlarge },
  metrics: { width: '100%', flexDirection: 'row', gap: sp.small },
  metric: {
    flex: 1,
    minHeight: d.header + sp.xxlarge,
    justifyContent: 'center',
    alignItems: 'center',
    gap: sp.xsmall,
    borderWidth: b.hairline,
    borderRadius: r.medium,
    backgroundColor: withAlpha(c.white, '12'),
  },
  metricLabel: { fontFamily: ty.family.display, fontSize: ty.size.micro, fontWeight: ty.weight.black, letterSpacing: ty.tracking.label },
  metricValue: { fontFamily: ty.family.display, fontSize: ty.size.title, fontWeight: ty.weight.black },
  settlement: { marginTop: sp.large, fontFamily: ty.family.heading, fontSize: ty.size.body, fontWeight: ty.weight.extraBold, textAlign: 'center' },
  balance: { marginTop: sp.xsmall, fontFamily: ty.family.body, fontSize: ty.size.small, fontWeight: ty.weight.semibold, textAlign: 'center' },
  actions: { width: '100%', gap: sp.medium, marginTop: sp.xlarge },
  button: { width: '100%' },
  waiting: { minHeight: d.control, textAlign: 'center', textAlignVertical: 'center', fontWeight: ty.weight.extraBold },
});
