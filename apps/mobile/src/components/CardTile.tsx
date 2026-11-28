import React from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Card } from '@street/engine';

type Props = { card: Card; selectedIndex: number; dimmed: boolean; disabled: boolean; onPress: () => void; style?: StyleProp<ViewStyle> };
type FaceProps = { card: Card; style?: StyleProp<ViewStyle> };
const suitGlyph: Record<string, string> = { H: '♥', D: '♦', S: '♠', C: '♣' };
const suitName: Record<string, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const rankName: Record<string, string> = {
  A: 'Ace', '2': 'Two', '3': 'Three', '4': 'Four', '5': 'Five', '6': 'Six', '7': 'Seven',
  '8': 'Eight', '9': 'Nine', '10': 'Ten', J: 'Jack', Q: 'Queen', K: 'King', JOKER: 'Joker',
};

const courts: Record<string, number> = {
  JH: require('../assets/cards/JH.png'), JS: require('../assets/cards/JS.png'),
  JD: require('../assets/cards/JD.png'), JC: require('../assets/cards/JC.png'),
  QH: require('../assets/cards/QH.png'), QS: require('../assets/cards/QS.png'),
  QD: require('../assets/cards/QD.png'), QC: require('../assets/cards/QC.png'),
  KH: require('../assets/cards/KH.png'), KS: require('../assets/cards/KS.png'),
  KD: require('../assets/cards/KD.png'), KC: require('../assets/cards/KC.png'),
};
const jokerArtwork: Record<'R' | 'B', number> = {
  R: require('../assets/cards/JOKER-R-art.png'),
  B: require('../assets/cards/JOKER-B-art.png'),
};
const aceOfSpadesEmblem = require('../assets/cards/AS-emblem.png');

type Pip = { x: number; y: number; upsideDown?: boolean };
function pairAt(y: number, upsideDown = false): Pip[] {
  return [{ x: 31, y, upsideDown }, { x: 69, y, upsideDown }];
}
const pipLayouts: Record<string, Pip[]> = {
  '2': [{ x: 50, y: 25 }, { x: 50, y: 75, upsideDown: true }],
  '3': [{ x: 50, y: 23 }, { x: 50, y: 50 }, { x: 50, y: 77, upsideDown: true }],
  '4': [...pairAt(29), ...pairAt(71, true)],
  '5': [...pairAt(29), { x: 50, y: 50 }, ...pairAt(71, true)],
  '6': [...pairAt(25), ...pairAt(50), ...pairAt(75, true)],
  '7': [...pairAt(26), ...pairAt(50), { x: 50, y: 50 }, ...pairAt(74, true)],
  '8': [...pairAt(23), ...pairAt(41), ...pairAt(59, true), ...pairAt(77, true)],
  '9': [...pairAt(22), ...pairAt(39), { x: 50, y: 50 }, ...pairAt(61, true), ...pairAt(78, true)],
  '10': [...pairAt(20), ...pairAt(35), ...pairAt(50), ...pairAt(65, true), ...pairAt(80, true)],
};

export function cardAccessibilityLabel(card: Card): string {
  if (card.rank === 'JOKER') return `${card.color === 'R' ? 'Red' : 'Black'} Joker`;
  const rank = rankName[card.rank] ?? `${card.rank}`;
  return `${rank} of ${suitName[card.suit ?? ''] ?? 'unknown suit'}`;
}

function CornerIndex({ rank, glyph, color, bottom = false }: { rank: string; glyph: string; color: string; bottom?: boolean }) {
  return (
    <View pointerEvents="none" style={[styles.cornerIndex, bottom ? styles.bottomCorner : styles.topCorner]}>
      <Text style={[styles.cornerRank, { color }]}>{rank}</Text>
      <Text style={[styles.cornerSuit, { color }]}>{glyph}</Text>
    </View>
  );
}

function NumberPips({ rank, glyph, color }: { rank: string; glyph: string; color: string }) {
  const layout = pipLayouts[rank] ?? [];
  const size = Number(rank) >= 7 ? 15 : 18;
  return (
    <View pointerEvents="none" style={styles.pipArea}>
      {layout.map((pip, index) => (
        <Text
          key={`${rank}-${index}`}
          style={[
            styles.pip,
            { left: `${pip.x}%`, top: `${pip.y}%`, color, fontSize: size, lineHeight: size + 1 },
            pip.upsideDown && styles.invertedPip,
          ]}
        >{glyph}</Text>
      ))}
    </View>
  );
}

function CardFaceContent({ card }: { card: Card }) {
  const red = card.color === 'R';
  const faceColor = red ? '#b5122b' : '#111111';
  const glyph = card.suit ? suitGlyph[card.suit] ?? '' : '';
  const court = card.suit ? courts[`${card.rank}${card.suit}`] : undefined;
  const isJoker = card.rank === 'JOKER';
  const isAceOfSpades = card.rank === 'A' && card.suit === 'S';
  const isAce = card.rank === 'A';
  return isJoker ? (
    <>
      <Image source={jokerArtwork[card.color]} resizeMode="contain" style={styles.jokerArt} />
      <Text pointerEvents="none" style={styles.jokerLabel}>J\nO\nK\nE\nR</Text>
      <Text pointerEvents="none" style={styles.pokerLabel}>P\nO\nK\nE\nR</Text>
    </>
  ) : (
    <>
      <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} />
      <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} bottom />
      {court ? (
        <Image source={court} resizeMode="contain" style={styles.courtArt} />
      ) : isAceOfSpades ? (
        <Image source={aceOfSpadesEmblem} resizeMode="contain" style={styles.aceSpadeArt} />
      ) : isAce ? (
        <Text pointerEvents="none" style={[styles.acePip, { color: faceColor }]}>{glyph}</Text>
      ) : (
        <NumberPips rank={card.rank} glyph={glyph} color={faceColor} />
      )}
    </>
  );
}

/** Noninteractive card face shared by hand cards and other face-up displays. */
export function CardFace({ card, style }: FaceProps) {
  return <View pointerEvents="none" style={[styles.card, style]}><CardFaceContent card={card} /></View>;
}

export function CardTile({ card, selectedIndex, dimmed, disabled, onPress, style }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={cardAccessibilityLabel(card)}
      accessibilityHint={disabled ? 'This card is not available for the current action.' : selectedIndex >= 0 ? 'Activate to remove this card from the play selection.' : 'Activate to select this card.'}
      accessibilityState={{ disabled, selected: selectedIndex >= 0 }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.card, dimmed && styles.dimmed, selectedIndex >= 0 && styles.selected, style, pressed && !disabled && styles.pressed]}
    >
      <CardFaceContent card={card} />
      {selectedIndex >= 0 ? <Text accessibilityLabel={`Selection ${selectedIndex + 1}`} style={styles.badge}>{selectedIndex + 1}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: 70, minHeight: 100, borderRadius: 10, borderWidth: 1, borderColor: '#d6d1c8', backgroundColor: '#fffdf8', elevation: 4, shadowColor: '#1a0520', shadowOpacity: 0.28, shadowRadius: 4 },
  cornerIndex: { position: 'absolute', zIndex: 2, alignItems: 'center', width: 17, height: 29 },
  topCorner: { top: 3, left: 4 },
  bottomCorner: { right: 4, bottom: 3, transform: [{ rotate: '180deg' }] },
  cornerRank: { fontFamily: 'Georgia', fontWeight: '900', fontSize: 15, lineHeight: 16 },
  cornerSuit: { fontSize: 12, lineHeight: 12, fontWeight: '800' },
  pipArea: { position: 'absolute', top: 17, bottom: 15, left: 7, right: 7 },
  pip: { position: 'absolute', width: 25, height: 24, marginLeft: -12.5, marginTop: -12, textAlign: 'center', textAlignVertical: 'center', fontWeight: '700' },
  invertedPip: { transform: [{ rotate: '180deg' }] },
  acePip: { position: 'absolute', left: 0, right: 0, top: 28, textAlign: 'center', fontSize: 48, lineHeight: 55, fontWeight: '700' },
  aceSpadeArt: { position: 'absolute', width: 39, height: 53, alignSelf: 'center', top: 27 },
  courtArt: { position: 'absolute', top: '8%', left: '4%', width: '92%', height: '84%' },
  jokerArt: { position: 'absolute', top: 4, bottom: 4, left: 11, right: 11 },
  jokerLabel: { position: 'absolute', left: 2, top: 23, color: '#171717', fontSize: 6, lineHeight: 8, fontWeight: '900', textAlign: 'center' },
  pokerLabel: { position: 'absolute', right: 2, top: 23, color: '#b5122b', fontSize: 6, lineHeight: 8, fontWeight: '900', textAlign: 'center' },
  dimmed: { opacity: 0.55 },
  selected: { transform: [{ translateY: -7 }], borderColor: '#edbd4f', borderWidth: 3, zIndex: 5 },
  pressed: { transform: [{ scale: 0.97 }] },
  badge: { position: 'absolute', zIndex: 4, top: 2, right: 2, minWidth: 20, height: 20, overflow: 'hidden', borderRadius: 10, textAlign: 'center', color: '#35131c', backgroundColor: '#f1ce66', fontWeight: '900', paddingTop: 2 },
});
