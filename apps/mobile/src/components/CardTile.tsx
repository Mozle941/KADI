import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Card } from '@street/engine';
import { designTokens } from './design/theme';

type Props = { card: Card; width: number; selectedIndex: number; dimmed: boolean; disabled: boolean; onPress: () => void; style?: StyleProp<ViewStyle> };
type FaceProps = { card: Card; width: number; style?: StyleProp<ViewStyle> };
type Pip = { x: number; y: number; upsideDown?: boolean };
const suitGlyph: Record<string, string> = { H: '♥', D: '♦', S: '♠', C: '♣' };
const suitName: Record<string, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const cardSize = designTokens.typography.cardSize;
const cardType = designTokens.typography.family.card;
const cardWeight = designTokens.typography.weight;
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
    <Text style={{ color, fontFamily: cardType, fontSize: cardSize.cornerRank * scale, lineHeight: cardSize.cornerRankLineHeight * scale, fontWeight: cardWeight.black }}>{rank}</Text>
    <Text style={{ color, fontFamily: cardType, fontSize: cardSize.cornerSuit * scale, lineHeight: cardSize.cornerSuitLineHeight * scale, fontWeight: cardWeight.extraBold }}>{glyph}</Text>
  </View>;
}

function NumberPips({ rank, glyph, color, width }: { rank: string; glyph: string; color: string; width: number }) {
  const scale = width / 70;
  const layout = pipLayouts[rank] ?? [];
  const size = (Number(rank) >= 7 ? cardSize.pipDense : cardSize.pipLoose) * scale;
  return <View pointerEvents="none" style={[styles.pipArea, { top: 18 * scale, bottom: 16 * scale, left: 7 * scale, right: 7 * scale }]}>
    {layout.map((pip, index) => <Text key={`${rank}-${index}`} style={[styles.pip, { left: `${pip.x}%`, top: `${pip.y}%`, color, fontFamily: cardType, fontSize: size, lineHeight: size + scale, width: 26 * scale, height: 25 * scale, marginLeft: -13 * scale, marginTop: -12.5 * scale }, pip.upsideDown && styles.invertedPip]}>{glyph}</Text>)}
  </View>;
}

function CourtCard({ rank, glyph, color, width }: { rank: string; glyph: string; color: string; width: number }) {
  const scale = width / 70;
  const letter = rank === 'J' ? 'J' : rank === 'Q' ? 'Q' : 'K';
  const title = rank === 'J' ? 'JACK' : rank === 'Q' ? 'QUEEN' : 'KING';
  return <View pointerEvents="none" style={[styles.courtFrame, { top: 34 * scale, bottom: 17 * scale, left: 10 * scale, right: 10 * scale, borderRadius: 7 * scale, borderWidth: Math.max(1, scale) }]}>
    <View style={[styles.courtAccent, { backgroundColor: color }]} />
    <Text style={{ color, fontFamily: cardType, fontSize: cardSize.courtLetter * scale, lineHeight: cardSize.courtLetterLineHeight * scale, fontWeight: cardWeight.black }}>{letter}</Text>
    <Text style={{ color, fontFamily: cardType, fontSize: cardSize.courtLabel * scale, lineHeight: cardSize.courtLabelLineHeight * scale, letterSpacing: scale, fontWeight: cardWeight.black }}>{title}</Text>
    <View style={[styles.courtOrnament, { borderColor: color, width: 30 * scale, height: 30 * scale, borderRadius: 15 * scale, marginTop: 5 * scale }]}>
      <Text style={{ color, fontFamily: cardType, fontSize: cardSize.courtPip * scale, lineHeight: cardSize.courtPipLineHeight * scale }}>{glyph}</Text>
    </View>
    <Text style={{ color, fontFamily: cardType, fontSize: cardSize.courtDecoration * scale, marginTop: 4 * scale, fontWeight: cardWeight.extraBold }}>✦  ✦  ✦</Text>
  </View>;
}

function CardFaceContent({ card, width }: { card: Card; width: number }) {
  const scale = width / 70;
  const red = card.color === 'R';
  const faceColor = red ? designTokens.colors.cardRed : designTokens.colors.cardBlack;
  const glyph = card.suit ? suitGlyph[card.suit] ?? '' : '';
  const isJoker = card.rank === 'JOKER';
  const isAce = card.rank === 'A';
  if (isJoker) return <View pointerEvents="none" style={[styles.jokerFace, { top: 8 * scale, bottom: 8 * scale, left: 9 * scale, right: 9 * scale, borderRadius: 8 * scale }]}>
    <Text style={[styles.jokerSide, { left: 1 * scale, color: designTokens.colors.cardBlack, fontSize: cardSize.jokerSide * scale, lineHeight: cardSize.jokerSideLineHeight * scale }]}>J{"\n"}O{"\n"}K{"\n"}E{"\n"}R</Text>
    <Text style={[styles.jokerSide, { right: 1 * scale, color: designTokens.colors.cardRed, fontSize: cardSize.jokerSide * scale, lineHeight: cardSize.jokerSideLineHeight * scale }]}>P{"\n"}O{"\n"}K{"\n"}E{"\n"}R</Text>
    <Text style={{ fontFamily: cardType, fontSize: cardSize.jokerSuit * scale, lineHeight: cardSize.jokerSuitLineHeight * scale, color: faceColor, fontWeight: cardWeight.black }}>{card.color === 'R' ? '♦' : '♣'}</Text>
    <Text style={{ fontFamily: cardType, fontSize: cardSize.jokerStar * scale, lineHeight: cardSize.jokerStarLineHeight * scale, color: faceColor, fontWeight: cardWeight.extraBold }}>★</Text>
    <Text style={{ fontFamily: cardType, fontSize: cardSize.jokerSuit * scale, lineHeight: cardSize.jokerSuitLineHeight * scale, color: faceColor, fontWeight: cardWeight.black, transform: [{ rotate: '180deg' }] }}>{card.color === 'R' ? '♦' : '♣'}</Text>
  </View>;
  return <>
    <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} width={width} />
    <CornerIndex rank={card.rank} glyph={glyph} color={faceColor} width={width} bottom />
    {['J', 'Q', 'K'].includes(card.rank) ? <CourtCard rank={card.rank} glyph={glyph} color={faceColor} width={width} /> : isAce ? <Text pointerEvents="none" style={[styles.acePip, { color: faceColor, top: 33 * scale, fontFamily: cardType, fontSize: (card.suit === 'S' ? cardSize.aceSpade : cardSize.aceLarge) * scale, lineHeight: cardSize.aceLineHeight * scale }]}>{glyph}</Text> : <NumberPips rank={card.rank} glyph={glyph} color={faceColor} width={width} />}
  </>;
}

/** Noninteractive card face shared by hand cards and other face-up displays. */
export function CardFace({ card, width, style }: FaceProps) {
  return <View pointerEvents="none" style={[styles.card, { width, height: width * designTokens.dimensions.cardAspectRatio, borderRadius: width * 0.14 }, style]}><CardFaceContent card={card} width={width} /></View>;
}

export function CardTile({ card, width, selectedIndex, dimmed, disabled, onPress, style }: Props) {
  const height = width * designTokens.dimensions.cardAspectRatio;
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
    style={({ pressed }) => [styles.card, { width, height, minWidth: designTokens.dimensions.touchTarget, minHeight: designTokens.dimensions.touchTarget, borderRadius: width * 0.14 }, dimmed && styles.dimmed, selectedIndex >= 0 && styles.selected, focused && styles.focused, style, pressed && !disabled && styles.pressed]}
  >
    <CardFaceContent card={card} width={width} />
    {selectedIndex >= 0 ? <Text accessibilityLabel={`Selection ${selectedIndex + 1}`} style={[styles.badge, { top: 2 * width / 70, right: 2 * width / 70, minWidth: 20 * width / 70, height: 20 * width / 70, borderRadius: 10 * width / 70, fontFamily: cardType, fontSize: cardSize.selectionBadge * width / 70, paddingTop: 2 * width / 70 }]}>{selectedIndex + 1}</Text> : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { minWidth: designTokens.dimensions.touchTarget, minHeight: designTokens.dimensions.touchTarget, borderWidth: designTokens.border.hairline, borderColor: designTokens.colors.gold, backgroundColor: designTokens.colors.cardFace, overflow: 'visible', ...designTokens.shadow.card },
  cornerIndex: { position: 'absolute', zIndex: 2, alignItems: 'center' },
  pipArea: { position: 'absolute' },
  pip: { position: 'absolute', textAlign: 'center', textAlignVertical: 'center', fontWeight: cardWeight.semibold },
  invertedPip: { transform: [{ rotate: '180deg' }] },
  acePip: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontWeight: cardWeight.semibold },
  courtFrame: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderColor: designTokens.colors.gold, backgroundColor: designTokens.colors.cardFace },
  courtAccent: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4 },
  courtOrnament: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  jokerFace: { position: 'absolute', alignItems: 'center', justifyContent: 'space-evenly', borderWidth: 1, borderColor: designTokens.colors.gold, backgroundColor: designTokens.colors.cardFace },
  jokerSide: { position: 'absolute', zIndex: 2, top: '34%', textAlign: 'center', fontFamily: cardType, fontWeight: cardWeight.black },
  dimmed: { opacity: designTokens.opacity.subdued },
  selected: { transform: [{ translateY: -7 }], borderColor: designTokens.colors.gold, borderWidth: designTokens.border.raised, zIndex: 5 },
  focused: { borderColor: designTokens.colors.modeBlue, borderWidth: designTokens.border.raised },
  pressed: { transform: [{ scale: 0.97 }] },
  badge: { position: 'absolute', zIndex: 4, overflow: 'hidden', textAlign: 'center', color: designTokens.colors.menuBackground, backgroundColor: designTokens.colors.goldLight, fontWeight: cardWeight.black },
});
