import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Card } from '@street/engine';

type Props = { card: Card; width: number; selectedIndex: number; dimmed: boolean; disabled: boolean; onPress: () => void; style?: StyleProp<ViewStyle> };
type FaceProps = { card: Card; width: number; style?: StyleProp<ViewStyle> };
type Pip = { x: number; y: number; upsideDown?: boolean };
const suitGlyph: Record<string, string> = { H: '♥', D: '♦', S: '♠', C: '♣' };
const suitName: Record<string, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const rankName: Record<string, string> = {
  A: 'Ace', '2': 'Two', '3': 'Three', '4': 'Four', '5': 'Five', '6': 'Six', '7': 'Seven',
  '8': 'Eight', '9': 'Nine', '10': 'Ten', J: 'Jack', Q: 'Queen', K: 'King', JOKER: 'Joker',
};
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
  return `${rankName[card.rank] ?? `${card.rank}`} of ${suitName[card.suit ?? ''] ?? 'unknown suit'}`;
}

function CornerIndex({ rank, glyph, color, width, bottom = false }: { rank: string; glyph: string; color: string; width: number; bottom?: boolean }) {
  const scale = width / 70;
  return <View pointerEvents="none" style={[styles.cornerIndex, { width: 20 * scale, height: 31 * scale, top: bottom ? undefined : 4 * scale, left: bottom ? undefined : 5 * scale, right: bottom ? 5 * scale : undefined, bottom: bottom ? 4 * scale : undefined, transform: bottom ? [{ rotate: '180deg' }] : undefined }]}>
    <Text style={{ color, fontSize: 14 * scale, lineHeight: 15 * scale, fontWeight: '900' }}>{rank}</Text>
    <Text style={{ color, fontSize: 12 * scale, lineHeight: 12 * scale, fontWeight: '800' }}>{glyph}</Text>
  </View>;
}

function NumberPips({ rank, glyph, color, width }: { rank: string; glyph: string; color: string; width: number }) {
  const scale = width / 70;
  const layout = pipLayouts[rank] ?? [];
  const size = (Number(rank) >= 7 ? 15 : 18) * scale;
  return <View pointerEvents="none" style={[styles.pipArea, { top: 18 * scale, bottom: 16 * scale, left: 7 * scale, right: 7 * scale }]}>
    {layout.map((pip, index) => <Text key={`${rank}-${index}`} style={[styles.pip, { left: `${pip.x}%`, top: `${pip.y}%`, color, fontSize: size, lineHeight: size + scale, width: 26 * scale, height: 25 * scale, marginLeft: -13 * scale, marginTop: -12.5 * scale }, pip.upsideDown && styles.invertedPip]}>{glyph}</Text>)}
  </View>;
}

function CourtCard({ rank, glyph, color, width }: { rank: string; glyph: string; color: string; width: number }) {
  const scale = width / 70;
  const letter = rank === 'J' ? 'J' : rank === 'Q' ? 'Q' : 'K';
  const title = rank === 'J' ? 'JACK' : rank === 'Q' ? 'QUEEN' : 'KING';
  return <View pointerEvents="none" style={[styles.courtFrame, { top: 34 * scale, bottom: 17 * scale, left: 10 * scale, right: 10 * scale, borderRadius: 7 * scale, borderWidth: Math.max(1, scale) }]}>
    <View style={[styles.courtAccent, { backgroundColor: color }]} />
    <Text style={{ color, fontSize: 25 * scale, lineHeight: 30 * scale, fontWeight: '900' }}>{letter}</Text>
    <Text style={{ color, fontSize: 9 * scale, lineHeight: 12 * scale, letterSpacing: scale, fontWeight: '900' }}>{title}</Text>
    <View style={[styles.courtOrnament, { borderColor: color, width: 30 * scale, height: 30 * scale, borderRadius: 15 * scale, marginTop: 5 * scale }]}>
      <Text style={{ color, fontSize: 21 * scale, lineHeight: 27 * scale }}>{glyph}</Text>
    </View>
    <Text style={{ color, fontSize: 8 * scale, marginTop: 4 * scale, fontWeight: '800' }}>✦  ✦  ✦</Text>
  </View>;
}

function CardFaceContent({ card, width }: { card: Card; width: number }) {
  const scale = width / 70;
  const red = card.color === 'R';
  const faceColor = red ? '#b5122b' : '#181a20';
  const glyph = card.suit ? suitGlyph[card.suit] ?? '' : '';
  const isJoker = card.rank === 'JOKER';
  const isAce = card.rank === 'A';
  if (isJoker) return <View pointerEvents="none" style={[styles.jokerFace, { top: 8 * scale, bottom: 8 * scale, left: 9 * scale, right: 9 * scale, borderRadius: 8 * scale }]}>
    <Text style={[styles.jokerSide, { left: 1 * scale, color: '#181a20', fontSize: 5.5 * scale, lineHeight: 7 * scale }]}>J{"\n"}O{"\n"}K{"\n"}E{"\n"}R</Text>
    <Text style={[styles.jokerSide, { right: 1 * scale, color: '#b5122b', fontSize: 5.5 * scale, lineHeight: 7 * scale }]}>P{"\n"}O{"\n"}K{"\n"}E{"\n"}R</Text>
    <Text style={{ fontSize: 31 * scale, lineHeight: 38 * scale, color: faceColor, fontWeight: '900' }}>{card.color === 'R' ? '♦' : '♣'}</Text>
    <Text style={{ fontSize: 23 * scale, lineHeight: 29 * scale, color: faceColor, fontWeight: '800' }}>★</Text>
    <Text style={{ fontSize: 31 * scale, lineHeight: 38 * scale, color: faceColor, fontWeight: '900', transform: [{ rotate: '180deg' }] }}>{card.color === 'R' ? '♦' : '♣'}</Text>
  </View>;
  return <>
    <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} width={width} />
    <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} width={width} bottom />
    {['J', 'Q', 'K'].includes(card.rank) ? <CourtCard rank={card.rank} glyph={glyph} color={faceColor} width={width} /> : isAce ? <Text pointerEvents="none" style={[styles.acePip, { color: faceColor, top: 33 * scale, fontSize: (card.suit === 'S' ? 48 : 45) * scale, lineHeight: 55 * scale }]}>{glyph}</Text> : <NumberPips rank={card.rank} glyph={glyph} color={faceColor} width={width} />}
  </>;
}

/** Noninteractive card face shared by hand cards and other face-up displays. */
export function CardFace({ card, width, style }: FaceProps) {
  return <View pointerEvents="none" style={[styles.card, { width, height: width * 148 / 104, borderRadius: width * 0.14 }, style]}><CardFaceContent card={card} width={width} /></View>;
}

export function CardTile({ card, width, selectedIndex, dimmed, disabled, onPress, style }: Props) {
  const height = width * 148 / 104;
  const [focused, setFocused] = React.useState(false);
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={cardAccessibilityLabel(card)}
    accessibilityHint={disabled ? 'This card is not available for the current action.' : selectedIndex >= 0 ? 'Activate to remove this card from the play selection.' : 'Activate to select this card.'}
    accessibilityState={{ disabled, selected: selectedIndex >= 0 }}
    disabled={disabled}
    onPress={onPress}
    onFocus={() => setFocused(true)}
    onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.card, { width, height, minWidth: 44, minHeight: 44, borderRadius: width * 0.14 }, dimmed && styles.dimmed, selectedIndex >= 0 && styles.selected, focused && styles.focused, style, pressed && !disabled && styles.pressed]}
  >
    <CardFaceContent card={card} width={width} />
    {selectedIndex >= 0 ? <Text accessibilityLabel={`Selection ${selectedIndex + 1}`} style={[styles.badge, { top: 2 * width / 70, right: 2 * width / 70, minWidth: 20 * width / 70, height: 20 * width / 70, borderRadius: 10 * width / 70, fontSize: 12 * width / 70, paddingTop: 2 * width / 70 }]}>{selectedIndex + 1}</Text> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { minWidth: 44, minHeight: 44, borderWidth: 1, borderColor: '#d6d1c8', backgroundColor: '#fffdf8', overflow: 'visible', elevation: 4, shadowColor: '#1a0520', shadowOpacity: 0.2, shadowRadius: 4 },
  cornerIndex: { position: 'absolute', zIndex: 2, alignItems: 'center' },
  pipArea: { position: 'absolute' },
  pip: { position: 'absolute', textAlign: 'center', textAlignVertical: 'center', fontWeight: '700' },
  invertedPip: { transform: [{ rotate: '180deg' }] },
  acePip: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontWeight: '700' },
  courtFrame: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderColor: '#ded5c7', backgroundColor: '#fbf5e8' },
  courtAccent: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4 },
  courtOrnament: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  jokerFace: { position: 'absolute', alignItems: 'center', justifyContent: 'space-evenly', borderWidth: 1, borderColor: '#d7caa9', backgroundColor: '#fbf5e8' },
  jokerSide: { position: 'absolute', zIndex: 2, top: '34%', textAlign: 'center', fontWeight: '900' },
  dimmed: { opacity: 0.55 },
  selected: { transform: [{ translateY: -7 }], borderColor: '#edbd4f', borderWidth: 3, zIndex: 5 },
  focused: { borderColor: '#316cc5', borderWidth: 3 },
  pressed: { transform: [{ scale: 0.97 }] },
  badge: { position: 'absolute', zIndex: 4, overflow: 'hidden', textAlign: 'center', color: '#35131c', backgroundColor: '#f1ce66', fontWeight: '900' },
});
