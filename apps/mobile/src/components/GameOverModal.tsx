import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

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
};

export function GameOverModal({ visible, winnerName, pot, settlement, balance, isWinner = false, isHost, onPlayAgain, onLeave }: Props) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onLeave}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text style={styles.eyebrow}>NIKO KADI · GAME OVER</Text>
          <Text accessibilityRole="header" style={styles.winner}>{isWinner ? 'You won!' : `${winnerName} wins`}</Text>
          {isWinner ? <Text style={styles.line}>Niko Kadi called. The table is yours.</Text> : null}
          <View style={styles.resultRow}><View style={styles.resultTile}><Text style={styles.resultLabel}>COINS</Text><Text style={styles.resultValue}>+{pot.toLocaleString()}</Text></View><View style={styles.resultTile}><Text style={styles.resultLabel}>POT</Text><Text style={styles.resultValue}>{pot.toLocaleString()}</Text></View></View>
          <Text style={styles.line}>{settlement === 'DONE' ? 'Paid' : 'Payout pending'}</Text>
          <Text style={styles.balance}>Your balance: {balance.toLocaleString()} coins</Text>
          {isHost || isWinner ? <Pressable accessibilityRole="button" style={styles.primary} onPress={onPlayAgain}><Text style={styles.primaryText}>Play again</Text></Pressable> : <Text style={styles.waiting}>Waiting for host</Text>}
          <Pressable accessibilityRole="button" style={styles.secondary} onPress={onLeave}><Text style={styles.secondaryText}>Leave room</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(18, 3, 24, 0.78)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 26, backgroundColor: '#f6ecd6', borderWidth: 1, borderColor: '#ffd66b', padding: 24, gap: 14, alignItems: 'center', elevation: 12 },
  eyebrow: { color: '#8a4a10', fontSize: 11, letterSpacing: 2, fontWeight: '900' }, winner: { color: '#2b1430', fontFamily: 'Georgia', fontSize: 30, fontWeight: '900', textAlign: 'center' },
  line: { color: '#5a3a52', fontSize: 14, textAlign: 'center' }, balance: { color: '#8a4a10', fontWeight: '900', marginBottom: 8 },
  resultRow: { width: '100%', flexDirection: 'row', gap: 8 }, resultTile: { flex: 1, backgroundColor: '#fff9eb', borderRadius: 14, padding: 12, alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#e1cfad' }, resultLabel: { color: '#7d6975', fontSize: 9, fontWeight: '900', letterSpacing: 1.4 }, resultValue: { color: '#8a4a10', fontSize: 20, fontFamily: 'Georgia', fontWeight: '900' },
  primary: { minHeight: 56, width: '100%', borderRadius: 16, borderBottomWidth: 4, borderBottomColor: '#8a4a10', backgroundColor: '#ffd66b', justifyContent: 'center', alignItems: 'center' }, primaryText: { color: '#2b1430', fontWeight: '900', fontSize: 16 },
  secondary: { minHeight: 52, width: '100%', borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9b7b94', justifyContent: 'center', alignItems: 'center' }, secondaryText: { color: '#2b1430', fontWeight: '800' }, waiting: { color: '#8a4a10', fontWeight: '700' },
});
