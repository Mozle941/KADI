import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import type { Card, PlayItem, Suit, Rank } from '@street/engine';
import type { GameEvent, GameStatePayload, RoomState } from '../protocol';
import { bannerText } from '../logic/bannerText';
import { drawEnabled, drawLabel } from '../logic/drawEnabled';
import { paramPlan, type ParamPlan } from '../logic/paramPlan';
import { toggleSelection } from '../logic/selection';
import { CardBack } from './CardBack';
import { CardFace, CardTile } from './CardTile';
import { ConnectionOverlay } from './ConnectionOverlay';
import { playUiSound } from '../lib/uiSound';

const SUITS: Suit[] = ['H', 'D', 'S', 'C'];
const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const NORMAL_RANKS: Rank[] = ['4', '5', '6', '7', '9', '10'];
const suitNames: Record<Suit, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const suitSymbols: Record<Suit, string> = { H: '♥', D: '♦', S: '♠', C: '♣' };
const rankOrder: Record<string, number> = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13 };
const avatarColors = ['#f3c4d6', '#f7d276', '#88c9c7', '#b9a2e1', '#f1a48d', '#b6d98d', '#f0c45b'];
const patternMarks = Array.from({ length: 8 }, (_, index) => index);

type Props = {
  game: GameStatePayload;
  room: RoomState;
  userId: string;
  events: GameEvent[];
  connected: boolean;
  busy: boolean;
  error: string | null;
  now?: () => number;
  onPlay: (items: PlayItem[]) => Promise<boolean>;
  onDraw: () => Promise<boolean>;
  onKadi: () => Promise<boolean>;
  offline?: boolean;
  onLeave?: () => void;
};
type SheetState = { card: Card; plan: ParamPlan; chosenSuit?: Suit; chosenRank?: Rank; cancelPart?: 'SUIT' | 'RANK' };
type MeasuredBox = { x: number; y: number; width: number; height: number };
type CardFlight = MeasuredBox & { dx: number; dy: number };

function cardSort(cards: Card[]): Card[] {
  const suitOrder: Record<string, number> = { H: 0, D: 1, S: 2, C: 3, null: 4 };
  return [...cards].sort((a, b) => (suitOrder[String(a.suit)] ?? 4) - (suitOrder[String(b.suit)] ?? 4) ||
    (rankOrder[a.rank] ?? 14) - (rankOrder[b.rank] ?? 14));
}

function eventText(event: GameEvent, room: RoomState): string {
  const nameFor = (seat: number): string => room.members.find((member) => member.seat === seat)?.displayName ?? `Player ${seat + 1}`;
  switch (event.type) {
    case 'KADI_CALLED': return `${nameFor(event.seat)} called Niko Kadi`;
    case 'PENALTY_ADDED': return `Penalty increased to ${event.total}`;
    case 'PENALTY_CANCELLED': return `${nameFor(event.seat)} cancelled the penalty`;
    case 'DIRECTION_REVERSED': return 'Direction reversed';
    case 'SKIPPED': return `${nameFor(event.seat)} was skipped`;
    case 'RESHUFFLED': return 'Discard pile reshuffled';
    case 'ELIMINATED': return event.reason === 'NO_PENALTY_COUNTER'
      ? `${nameFor(event.seat)} had no valid penalty counter and was eliminated`
      : event.reason === 'INSUFFICIENT_PENALTY'
        ? `${nameFor(event.seat)} could not draw the full penalty and was eliminated`
        : `${nameFor(event.seat)} was eliminated`;
    case 'REMOVED': return `${nameFor(event.seat)} was removed`;
    case 'GAME_OVER': return 'Game over';
  }
}

function initials(name: string): string {
  return name.trim().split(/\s+/).map((part) => part[0] ?? '').join('').slice(0, 2).toUpperCase();
}

export function GameTable({ game, room, userId, events, connected, busy, error, now = Date.now, onPlay, onDraw, onKadi, offline = false, onLeave }: Props) {
  const ownSeat = room.members.find((member) => member.userId === userId)?.seat ?? null;
  const ownName = room.members.find((member) => member.userId === userId)?.displayName ?? 'Player';
  const ownPlayer = ownSeat === null ? undefined : game.players.find((player) => player.seat === ownSeat);
  const spectator = !ownPlayer || ownPlayer.status !== 'ACTIVE';
  const isTurn = ownSeat !== null && game.current === ownSeat;
  const canAct = connected && !busy && !spectator && isTurn && game.phase === 'PLAYING' && room.phase === 'PLAYING';
  const hand = useMemo(() => cardSort(ownPlayer?.hand ?? []), [ownPlayer?.hand]);
  const handKey = hand.map((card) => card.id).join(',');
  const [selection, setSelection] = useState<Card[]>([]);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmDangerousDraw, setConfirmDangerousDraw] = useState(false);
  const [kadiCooldown, setKadiCooldown] = useState(false);
  const [clock, setClock] = useState(now());
  const [toasts, setToasts] = useState<string[]>([]);
  const drawPileRef = React.useRef<ViewInstance>(null);
  const seatRefs = React.useRef<Record<number, ViewInstance | null>>({});
  const previousHandCountsRef = React.useRef<number[] | null>(null);
  const dealQueueRef = React.useRef<number[]>([]);
  const processingDealsRef = React.useRef(false);
  const [cardFlight, setCardFlight] = useState<CardFlight | null>(null);
  const sheetProgress = React.useRef(new Animated.Value(0)).current;
  const suitScales = React.useRef<Record<Suit, Animated.Value>>({ H: new Animated.Value(1), D: new Animated.Value(1), S: new Animated.Value(1), C: new Animated.Value(1) }).current;
  const flightProgress = React.useRef(new Animated.Value(0)).current;
  const reduceMotion = React.useRef(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) reduceMotion.current = enabled;
    }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotion.current = enabled;
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    setSelection([]);
    setSheet(null);
  }, [game.current, game.topCard.id, ownPlayer?.handCount, handKey]);
  useEffect(() => {
    if (!sheet) { sheetProgress.setValue(0); return; }
    SUITS.forEach((suit) => suitScales[suit].setValue(1));
    if (reduceMotion.current) {
      Animated.timing(sheetProgress, { toValue: 1, duration: 100, useNativeDriver: true }).start();
      return;
    }
    Animated.spring(sheetProgress, { toValue: 1, damping: 22, stiffness: 260, mass: 0.8, useNativeDriver: true }).start();
  }, [sheet !== null, sheetProgress, suitScales]);
  useEffect(() => {
    setClock(now());
    const timer = setInterval(() => setClock(now()), 500);
    return () => clearInterval(timer);
  }, [now, game.deadline]);

  useEffect(() => {
    const nextCounts = game.players.map((player) => player.handCount);
    const previousCounts = previousHandCountsRef.current;
    previousHandCountsRef.current = nextCounts;
    if (!previousCounts || reduceMotion.current) return;

    game.players.forEach((player, index) => {
      const newCards = Math.max(0, player.handCount - (previousCounts[index] ?? player.handCount));
      for (let card = 0; card < newCards; card += 1) dealQueueRef.current.push(player.seat);
    });
    if (processingDealsRef.current || dealQueueRef.current.length === 0) return;

    const measure = (node: ViewInstance | null): Promise<MeasuredBox | null> => new Promise((resolve) => {
      if (!node || typeof node.measureInWindow !== 'function') { resolve(null); return; }
      node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
    });
    processingDealsRef.current = true;
    const playDeals = async (): Promise<void> => {
      while (dealQueueRef.current.length > 0) {
        if (reduceMotion.current) { dealQueueRef.current = []; break; }
        const seat = dealQueueRef.current.shift()!;
        const [source, target] = await Promise.all([measure(drawPileRef.current), measure(seatRefs.current[seat] ?? null)]);
        if (!source || !target) continue;
        flightProgress.setValue(0);
        setCardFlight({ ...source, dx: target.x + target.width / 2 - (source.x + source.width / 2), dy: target.y + target.height / 2 - (source.y + source.height / 2) });
        await new Promise<void>((resolve) => requestAnimationFrame(() => Animated.timing(flightProgress, { toValue: 1, duration: 340, useNativeDriver: true }).start(() => resolve())));
        setCardFlight(null);
      }
      processingDealsRef.current = false;
    };
    void playDeals();
  }, [game.players, flightProgress]);

  const deadlineRemaining = Math.max(0, Math.min(15_000, game.deadline - clock));
  const timerFraction = deadlineRemaining / 15_000;
  const eliminationEvent = ownSeat === null ? undefined : events.find((event): event is Extract<GameEvent, { type: 'ELIMINATED' }> => event.type === 'ELIMINATED' && event.seat === ownSeat);
  const eliminationReason = eliminationEvent?.reason;
  const spectatorMessage = ownPlayer?.status === 'ELIMINATED' ? eliminationReason === 'NO_PENALTY_COUNTER'
    ? `You’re out · you had no valid card to counter the penalty. Your ${room.config.buyIn} buy-in stays in the pot.`
    : eliminationReason === 'INSUFFICIENT_PENALTY'
      ? `You’re out · there weren’t enough cards to satisfy the full penalty. Your ${room.config.buyIn} buy-in stays in the pot.`
      : `You’re out · your hand went over the draw cap of ${room.config.drawCap}. Your ${room.config.buyIn} buy-in stays in the pot.` :
    ownPlayer?.status === 'REMOVED' ? 'You were removed and are watching the game.' : 'You are watching this game.';
  const texts = bannerText(game.requirement, game.pending);
  const legalIds = game.legalCardIds;
  const drawIsAvailable = drawEnabled(game.pending, legalIds);
  const handInstruction = selection.length > 0
    ? `${selection.length} ${selection.length === 1 ? 'card' : 'cards'} selected. Nothing is played until you press Play.`
    : game.pending?.kind === 'DRAW'
      ? `Choose a counter-card or draw the full penalty of ${game.pending.total}.`
      : game.pending?.kind === 'ANSWER'
        ? 'Answer the question with a matching card, or draw 1 instead.'
        : game.requirement.kind === 'REQUEST'
          ? 'Answer the request with a matching card and press Play, or draw 1 instead.'
        : legalIds.length > 0
          ? 'Tap a legal card to select it and press Play, or choose Draw 1 instead.'
          : 'No legal card in your hand. Choose Draw 1 to continue.';
  const turnName = room.members.find((member) => member.seat === game.current)?.displayName ?? `Player ${game.current + 1}`;
  const pot = room.config.buyIn * room.members.length;
  const topCardLabel = game.topCard.rank === 'JOKER'
    ? `${game.topCard.color === 'R' ? 'Red' : 'Black'} Joker`
    : `${game.topCard.rank} of ${game.topCard.suit ? suitNames[game.topCard.suit] : 'unknown suit'}`;

  const selectable = (card: Card): boolean => {
    if (!canAct) return false;
    if (selection.length === 0) return legalIds.includes(card.id);
    return true;
  };
  const tapCard = (card: Card): void => {
    if (!selectable(card)) return;
    setSelection((current) => toggleSelection(current, card, legalIds));
  };
  const doPlay = async (params?: Omit<PlayItem, 'cardId'>): Promise<void> => {
    const items = selection.map((card, index) => index === 0 ? { cardId: card.id, ...(params ?? {}) } : { cardId: card.id });
    playUiSound(params?.chosenSuit || params?.request ? 'confirm' : 'action');
    if (await onPlay(items)) {
      setSelection([]);
      setSheet(null);
    }
  };
  const startPlay = (): void => {
    const first = selection[0];
    if (!first || !canAct) return;
    const plan = paramPlan(first, game);
    if (plan.kind === 'none') {
      void doPlay();
      return;
    }
    setSheet({ card: first, plan });
  };
  const chooseSuit = (suit: Suit): void => {
    if (!sheet) return;
    playUiSound('select');
    SUITS.forEach((item) => {
      const toValue = item === suit ? 1.08 : 1;
      if (reduceMotion.current) Animated.timing(suitScales[item], { toValue, duration: 90, useNativeDriver: true }).start();
      else Animated.spring(suitScales[item], { toValue, damping: 20, stiffness: 260, useNativeDriver: true }).start();
    });
    if (sheet.plan.kind === 'chooseRequest') {
      if (!sheet.plan.suits.includes(suit)) return;
      setSheet({ ...sheet, chosenSuit: suit });
      return;
    }
    setSheet({ ...sheet, chosenSuit: suit });
  };
  const chooseRank = (rank: Rank): void => {
    if (!sheet?.chosenSuit) return;
    if (!NORMAL_RANKS.includes(rank) || !hand.some((card) => card.id !== sheet.card.id && card.suit === sheet.chosenSuit && card.rank === rank)) return;
    void doPlay({ request: { suit: sheet.chosenSuit, rank } });
  };
  const chooseCancel = (part: 'SUIT' | 'RANK'): void => { void doPlay({ cancelPart: part }); };
  const callKadi = async (): Promise<void> => {
    playUiSound('action');
    setKadiCooldown(true);
    setTimeout(() => setKadiCooldown(false), 1_000);
    await onKadi();
  };
  const drawCount = game.pending?.kind === 'DRAW' ? game.pending.total : 1;
  const drawWouldEliminate = Boolean(ownPlayer && ownPlayer.handCount + drawCount > room.config.drawCap);
  const drawCard = async (): Promise<void> => {
    if (drawWouldEliminate) { setConfirmDangerousDraw(true); return; }
    playUiSound('action');
    await onDraw();
  };

  const toastTexts = events.map((event) => eventText(event, room));
  useEffect(() => {
    if (toastTexts.length === 0) return;
    setToasts(toastTexts);
    const timeout = setTimeout(() => setToasts([]), 3_000);
    return () => clearTimeout(timeout);
  }, [events, room]);

  return (
    <View style={styles.screen}>
      <Text pointerEvents="none" accessibilityElementsHidden style={styles.tableWatermark}>♠</Text>
      <View pointerEvents="none" style={styles.backgroundPattern}>{patternMarks.map((index) => <View key={index} style={[styles.patternDiamond, { left: `${index * 12.5}%`, backgroundColor: index % 2 === 0 ? '#311037' : '#35113b' }]} />)}</View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.tableHeader}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" disabled={!onLeave} onPress={() => setConfirmLeave(true)} style={styles.backButton}><Text style={styles.backGlyph}>‹</Text></Pressable>
          <View style={styles.headerTitle}><Text style={styles.eyebrow}>High Rollers</Text><Text style={styles.roomLabel}>ROOM {room.code}</Text></View>
          <View style={styles.livePill}><View style={styles.coinIcon}><Text style={styles.coinGlyph}>●</Text></View><Text numberOfLines={1} style={styles.liveText}>{ownName}</Text></View>
        </View>
        <View style={styles.tableStage} accessibilityLabel="Players">
          <View style={styles.tableSurface}>
            <Text style={styles.potLabel}><Text style={styles.coinGlyph}>● </Text>Pot {pot.toLocaleString()}</Text>
            <View style={styles.cardStacks}>
              <View style={styles.pileColumn}>
                <View ref={drawPileRef} collapsable={false} accessibilityLabel={`Draw pile, ${game.drawPileCount} cards`} style={styles.drawPile}>
                  <CardBack size="pile" style={styles.stackCardBack} />
                  <CardBack size="pile" style={styles.stackCardFront} />
                </View>
                <Text style={styles.pileLabel}>DRAW · {game.drawPileCount}</Text>
              </View>
              <View style={styles.pileColumn}>
                <View style={styles.cardStack} accessibilityLabel={`Discard pile, ${game.discardCount} cards, top ${topCardLabel}`}>
                  <CardBack size="pile" style={styles.stackCardBack} />
                  <CardBack size="pile" style={styles.stackCardFront} />
                  <CardFace card={game.topCard} style={styles.topCard} />
                </View>
                <Text style={styles.pileLabel}>DISCARD · {game.discardCount}</Text>
              </View>
            </View>
            {game.pending?.kind === 'DRAW' ? <Text style={styles.penaltyBadge}>+{game.pending.total}</Text> : null}
            {texts.map((text) => <Text key={text} style={styles.banner}>{text}</Text>)}
            <Text style={styles.tableDirection}>{game.direction === 1 ? 'PLAY GOES LEFT' : 'PLAY REVERSED'}</Text>
          </View>
          {game.players.map((player) => {
            const member = room.members.find((item) => item.seat === player.seat);
            const current = player.seat === game.current;
            const relativeSeat = ownSeat === null ? player.seat : (player.seat - ownSeat + game.players.length) % game.players.length;
            const angle = Math.PI / 2 + (relativeSeat / game.players.length) * Math.PI * 2;
            const seatStyle = { left: `${50 + Math.cos(angle) * 34}%`, top: `${50 + Math.sin(angle) * 39}%` };
            const name = member?.displayName ?? `Player ${player.seat + 1}`;
            return (
              <View key={player.seat} ref={(node) => { seatRefs.current[player.seat] = node; }} collapsable={false} testID={`seat-${player.seat}`} style={[styles.seat, seatStyle, current && styles.currentSeat]}>
                <View style={[styles.avatar, { backgroundColor: avatarColors[player.seat % avatarColors.length] }, current && styles.currentAvatar]}>
                  <Text style={styles.avatarText}>{initials(name)}</Text>
                  <View style={[styles.dot, member?.connected ? styles.connected : styles.disconnected]} />
                  <Text style={styles.cardCount}>{player.handCount}</Text>
                </View>
                <Text numberOfLines={1} style={styles.seatName}>{player.seat === ownSeat ? 'You' : name}</Text>
                <Text accessibilityLabel={`${player.seat === ownSeat ? 'Your' : name} seat hand count, ${player.handCount} ${player.handCount === 1 ? 'card' : 'cards'}`} style={styles.seatHandCount}>
                  {player.handCount} {player.handCount === 1 ? 'card' : 'cards'}
                </Text>
                {player.seat !== ownSeat ? (
                  <View testID={`seat-${player.seat}-hand`} accessibilityLabel={`${name} hand, ${player.handCount} cards face down`} style={styles.faceDownHand}>
                    {Array.from({ length: player.handCount }, (_, index) => (
                      <CardBack key={`${player.seat}-back-${index}`} size="compact" testID={`face-down-card-${player.seat}-${index}`} style={[styles.faceDownCard, { left: index * 5 }]} />
                    ))}
                  </View>
                ) : null}
                {current ? <Text style={styles.turnLabel}>{player.seat === ownSeat ? 'YOUR TURN' : 'TURN'}</Text> : null}
              </View>
            );
          })}
        </View>
        <View style={styles.centerPanel}>
          {!offline ? <View accessibilityLabel="Turn countdown" style={styles.timerTrack}><View style={[styles.timerFill, { width: `${timerFraction * 100}%` }]} /></View> : null}
          <Text style={styles.timerText}>{offline ? isTurn ? 'Your turn · offline' : `${turnName} · offline` : isTurn && deadlineRemaining === 0 ? 'Time’s up · waiting for table' : isTurn ? `Your turn  ·  ${Math.ceil(deadlineRemaining / 1_000)}s` : `${turnName}'s turn  ·  ${Math.ceil(deadlineRemaining / 1_000)}s`}</Text>
          {isTurn && ownPlayer && ownPlayer.timeouts > 0 ? <Text style={styles.timeoutCount}>{ownPlayer.timeouts} of 3 timeouts</Text> : null}
        </View>
        {spectator ? <Text accessibilityRole="alert" style={styles.spectator}>{spectatorMessage}</Text> : (
          <View style={styles.handBlock}>
            <Text style={styles.handTitle}>Your hand · {hand.length} {hand.length === 1 ? 'card' : 'cards'}</Text>
            {isTurn ? <Text accessibilityLiveRegion="polite" style={styles.handInstruction}>{handInstruction}</Text> : null}
            <View collapsable={false} style={styles.handViewport}>
              <ScrollView
                testID="player-hand-scroll"
                horizontal
                showsHorizontalScrollIndicator
                keyboardShouldPersistTaps="handled"
                accessibilityLabel={`Your hand, ${hand.length} ${hand.length === 1 ? 'card' : 'cards'}`}
                accessibilityHint="Scroll horizontally to see every card in your hand."
                contentContainerStyle={styles.hand}
              >
              {hand.map((card, index) => {
                const selectedIndex = selection.findIndex((item) => item.id === card.id);
                const dimmed = selection.length === 0 && !legalIds.includes(card.id);
                return <CardTile key={card.id} card={card} selectedIndex={selectedIndex} dimmed={dimmed} disabled={!selectable(card)} onPress={() => tapCard(card)} style={[styles.handCard, { zIndex: selectedIndex >= 0 ? 4 : index }]} />;
              })}
              </ScrollView>
            </View>
          </View>
        )}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {toasts.map((toast, index) => <Text key={`${toast}-${index}`} accessibilityRole="alert" style={styles.toast}>{toast}</Text>)}
      </ScrollView>
      {!spectator ? <View style={styles.bottomActions}>
        {selection.length > 0 ? <Pressable accessibilityRole="button" disabled={!canAct} onPress={startPlay} style={({ pressed }) => [styles.action, styles.playAction, !canAct && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>{game.pending?.kind === 'ANSWER' ? `Answer (${selection.length})` : `Play (${selection.length})`}</Text></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityHint={game.pending?.kind === 'ANSWER' ? 'Draw 1 instead of answering the question.' : 'Draw cards instead of playing a card.'} disabled={!canAct || !drawIsAvailable} onPress={() => void drawCard()} style={({ pressed }) => [styles.action, styles.drawAction, (!canAct || !drawIsAvailable) && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>{drawLabel(game.pending)}</Text></Pressable>
        {game.phase === 'PLAYING' && ownPlayer?.status === 'ACTIVE' ? <Pressable accessibilityRole="button" disabled={!connected || busy || kadiCooldown} onPress={() => void callKadi()} style={({ pressed }) => [styles.action, styles.kadiAction, (!connected || busy || kadiCooldown) && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>Niko Kadi</Text></Pressable> : null}
        {selection.length > 0 ? <Pressable accessibilityRole="button" disabled={!connected || busy} onPress={() => setSelection([])} style={[styles.clearAction, (!connected || busy) && styles.disabled]}><Text style={styles.clearText}>Clear selection</Text></Pressable> : null}
      </View> : null}
      <Modal transparent visible={sheet !== null} animationType="none" onRequestClose={() => setSheet(null)}>
        <View style={styles.modalBackdrop}>
          <Animated.View testID="parameter-sheet" style={[styles.sheet, { opacity: sheetProgress, transform: [{ translateY: sheetProgress.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }, { scale: sheetProgress.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }] }]}>
            <Text style={styles.sheetTitle}>{sheet?.plan.kind === 'chooseCancelPart' ? 'Choose what to cancel' : sheet?.chosenSuit ? 'Choose a rank' : sheet?.plan.kind === 'chooseRequest' ? 'Choose a suit' : 'Choose a suit'}</Text>
            {sheet?.plan.kind === 'chooseCancelPart' ? sheet.plan.parts.map((part) => <Pressable key={part} accessibilityRole="button" style={styles.sheetButton} onPress={() => chooseCancel(part)}><Text style={styles.actionText}>Cancel {part.toLowerCase()}</Text></Pressable>) : null}
            {sheet?.plan.kind === 'chooseSuit' ? <View style={styles.suitGrid}>{SUITS.map((suit) => <Animated.View key={suit} style={{ flex: 1, transform: [{ scale: suitScales[suit] }] }}><Pressable accessibilityRole="button" accessibilityLabel={`${suitNames[suit]} ${suitSymbols[suit]}`} accessibilityState={{ selected: sheet.chosenSuit === suit }} style={({ pressed }) => [styles.suitTile, sheet.chosenSuit === suit && styles.suitTileSelected, pressed && styles.suitTilePressed]} onPress={() => chooseSuit(suit)}><Text style={[styles.suitGlyph, (suit === 'H' || suit === 'D') && styles.suitRed]}>{suitSymbols[suit]}</Text><Text style={styles.suitName}>{suitNames[suit]}</Text></Pressable></Animated.View>)}</View> : null}
            {sheet?.plan.kind === 'chooseRequest' && !sheet.chosenSuit ? <View style={styles.suitGrid}>{sheet.plan.suits.map((suit) => <Animated.View key={suit} style={{ flex: 1, transform: [{ scale: suitScales[suit] }] }}><Pressable accessibilityRole="button" accessibilityLabel={`${suitNames[suit]} ${suitSymbols[suit]}`} accessibilityState={{ selected: sheet.chosenSuit === suit }} style={({ pressed }) => [styles.suitTile, sheet.chosenSuit === suit && styles.suitTileSelected, pressed && styles.suitTilePressed]} onPress={() => chooseSuit(suit)}><Text style={[styles.suitGlyph, (suit === 'H' || suit === 'D') && styles.suitRed]}>{suitSymbols[suit]}</Text><Text style={styles.suitName}>{suitNames[suit]}</Text></Pressable></Animated.View>)}</View> : null}
            {sheet?.plan.kind === 'chooseSuit' ? <Pressable accessibilityRole="button" disabled={!sheet.chosenSuit || busy} style={[styles.sheetButton, styles.sheetConfirm, (!sheet.chosenSuit || busy) && styles.disabled]} onPress={() => { if (sheet.chosenSuit) void doPlay({ chosenSuit: sheet.chosenSuit }); }}><Text style={styles.sheetConfirmText}>Confirm suit</Text></Pressable> : null}
            {sheet?.plan.kind === 'chooseRequest' && sheet.chosenSuit ? RANKS.filter((rank) => NORMAL_RANKS.includes(rank) && hand.some((card) => card.id !== sheet.card.id && card.suit === sheet.chosenSuit && card.rank === rank)).map((rank) => <Pressable key={rank} accessibilityRole="button" style={styles.sheetButton} onPress={() => chooseRank(rank)}><Text style={styles.actionText}>{rank}</Text></Pressable>) : null}
            <Pressable accessibilityRole="button" style={styles.cancelButton} onPress={() => setSheet(null)}><Text style={styles.cancelLeaveText}>Cancel</Text></Pressable>
          </Animated.View>
        </View>
      </Modal>
      <Modal transparent visible={confirmLeave} animationType="fade" onRequestClose={() => setConfirmLeave(false)}>
        <View style={styles.modalBackdrop}><View style={styles.leaveDialog}>
          <Text style={styles.leaveTitle}>{offline ? 'Back to practice?' : 'Leave this table?'}</Text>
          <Text style={styles.leaveCopy}>{offline ? 'Your practice progress will be saved, and you can resume it later.' : 'Leaving during a game forfeits your seat and your current game stake.'}</Text>
          <Pressable accessibilityRole="button" style={styles.confirmLeaveButton} onPress={() => { setConfirmLeave(false); onLeave?.(); }}><Text style={styles.actionText}>{offline ? 'Back to practice' : 'Leave game'}</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.cancelLeaveButton} onPress={() => setConfirmLeave(false)}><Text style={styles.cancelLeaveText}>{offline ? 'Stay in game' : 'Stay at table'}</Text></Pressable>
        </View></View>
      </Modal>
      <Modal transparent visible={confirmDangerousDraw} animationType="fade" onRequestClose={() => setConfirmDangerousDraw(false)}>
        <View style={styles.modalBackdrop}><View style={styles.leaveDialog}>
          <Text style={styles.leaveTitle}>Drawing will eliminate you</Text>
          <Text style={styles.leaveCopy}>Drawing {drawCount} {drawCount === 1 ? 'card' : 'cards'} would take your hand from {ownPlayer?.handCount ?? 0} to {(ownPlayer?.handCount ?? 0) + drawCount}, above this table’s chosen limit of {room.config.drawCap}. You will be eliminated if the full draw is completed.</Text>
          <Pressable accessibilityRole="button" style={styles.confirmLeaveButton} onPress={() => { setConfirmDangerousDraw(false); playUiSound('action'); void onDraw(); }}><Text style={styles.actionText}>Draw anyway</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.cancelLeaveButton} onPress={() => setConfirmDangerousDraw(false)}><Text style={styles.cancelLeaveText}>Cancel</Text></Pressable>
        </View></View>
      </Modal>
      <ConnectionOverlay visible={!connected} />
      {cardFlight ? <Animated.View testID="card-deal-flight" pointerEvents="none" style={[styles.flyingCard, { left: cardFlight.x, top: cardFlight.y, width: Math.min(48, cardFlight.width), height: Math.min(70, cardFlight.height), opacity: flightProgress.interpolate({ inputRange: [0, 0.82, 1], outputRange: [1, 1, 0.25] }), transform: [
        { translateX: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0, cardFlight.dx] }) },
        { translateY: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0, cardFlight.dy] }) },
        { scale: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0.82, 0.96] }) },
        { rotate: flightProgress.interpolate({ inputRange: [0, 1], outputRange: ['-7deg', '3deg'] }) },
      ] }]}><CardBack size="flight" /></Animated.View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#240826' },
  tableWatermark: { position: 'absolute', right: -28, top: 92, zIndex: 0, color: '#fff', opacity: 0.035, fontSize: 250, lineHeight: 270, fontFamily: 'Georgia' },
  backgroundPattern: { position: 'absolute', top: 0, bottom: 0, left: '50%', marginLeft: -140, width: '100%', maxWidth: 280, overflow: 'hidden', zIndex: 0, backgroundColor: '#2a0c30' },
  patternDiamond: { position: 'absolute', top: 0, bottom: 0, width: '12.5%', borderRightWidth: 4, borderRightColor: '#240826', opacity: 0.35 },
  content: { flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 12, paddingTop: 14, paddingBottom: 8, gap: 7, zIndex: 1 },
  tableHeader: { height: 39, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: '#9e6c43', alignItems: 'center', justifyContent: 'center', backgroundColor: '#3b1220' },
  backGlyph: { color: '#f2d98b', fontSize: 25, lineHeight: 28, marginTop: -3 },
  headerTitle: { flex: 1, alignItems: 'center' },
  eyebrow: { color: '#fff1e1', fontSize: 11, fontWeight: '900' },
  roomLabel: { color: '#d4a99f', fontSize: 7, letterSpacing: 1, fontWeight: '800', marginTop: 2 },
  livePill: { maxWidth: 88, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#55202b', borderColor: '#8f573d', borderWidth: 1, borderRadius: 18, paddingHorizontal: 7, paddingVertical: 5 },
  coinIcon: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#ffe17c', alignItems: 'center', justifyContent: 'center' },
  coinGlyph: { color: '#f2c950', fontSize: 9, fontWeight: '900' },
  liveText: { flexShrink: 1, color: '#fff0dc', fontSize: 8, fontWeight: '900' },
  tableStage: { height: 370, position: 'relative', alignItems: 'center', justifyContent: 'center' },
  tableSurface: { width: '78%', height: 280, borderRadius: 150, borderWidth: 8, borderColor: '#5a2a14', backgroundColor: '#145a3d', alignItems: 'center', justifyContent: 'center', gap: 9, shadowColor: '#08050b', shadowOpacity: 0.55, shadowRadius: 16, elevation: 7 },
  cardStacks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pileColumn: { alignItems: 'center', gap: 2 },
  pileLabel: { color: '#ffe293', fontSize: 6, fontWeight: '900', letterSpacing: 0.7 },
  drawPile: { width: 64, height: 92, alignItems: 'center', justifyContent: 'center' },
  potLabel: { color: '#ffe293', backgroundColor: '#702532', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  cardStack: { width: 78, height: 98, alignItems: 'center', justifyContent: 'center' },
  stackCardBack: { position: 'absolute', transform: [{ rotate: '-8deg' }], marginLeft: -10, marginTop: 4 },
  stackCardFront: { position: 'absolute', transform: [{ rotate: '7deg' }], marginLeft: 6, marginTop: 1 },
  topCard: { position: 'absolute', left: 6, top: 0, width: 64, height: 92, minHeight: 0, borderRadius: 9 },
  flyingCard: { position: 'absolute', zIndex: 20, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, elevation: 10 },
  penaltyBadge: { position: 'absolute', top: 4, right: -1, color: '#fff4dc', backgroundColor: '#d94a3f', overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 3, borderRadius: 9, fontSize: 8, fontWeight: '900', zIndex: 4 },
  banner: { color: '#fff1bf', fontWeight: '800', textAlign: 'center', fontSize: 8, maxWidth: '92%' },
  tableDirection: { color: '#f3d89a', fontSize: 8, letterSpacing: 0.6, fontWeight: '900' },
  seat: { position: 'absolute', width: 80, alignItems: 'center', marginLeft: -40, marginTop: -30, zIndex: 2 },
  currentSeat: { zIndex: 3 },
  avatar: { width: 42, height: 42, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#f6ecd6', elevation: 3 },
  currentAvatar: { backgroundColor: '#ffd963', borderColor: '#fff0a1', borderWidth: 2 },
  avatarText: { color: '#2b1430', fontSize: 15, fontWeight: '900' },
  dot: { position: 'absolute', width: 8, height: 8, right: -2, top: -1, borderRadius: 5, borderWidth: 1, borderColor: '#4c1822' },
  connected: { backgroundColor: '#91d683' },
  disconnected: { backgroundColor: '#7d8883' },
  cardCount: { position: 'absolute', right: -8, bottom: -4, color: '#2b1430', backgroundColor: '#f6ecd6', overflow: 'hidden', minWidth: 20, height: 20, borderRadius: 10, textAlign: 'center', fontSize: 12, fontWeight: '900', paddingTop: 2 },
  seatName: { color: '#fff0dc', fontWeight: '900', fontSize: 11, marginTop: 3, maxWidth: 78, textAlign: 'center' },
  seatHandCount: { color: '#ffd66b', fontSize: 9, lineHeight: 11, fontWeight: '900', textAlign: 'center' },
  faceDownHand: { width: 58, height: 20, position: 'relative', marginTop: 1 },
  faceDownCard: { position: 'absolute', top: 0 },
  turnLabel: { color: '#ffe07c', backgroundColor: '#62202a', overflow: 'hidden', fontSize: 6, fontWeight: '900', marginTop: 1, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 5 },
  centerPanel: { alignItems: 'center', paddingHorizontal: 2, paddingTop: 1, paddingBottom: 2, gap: 4 },
  timerTrack: { height: 4, backgroundColor: '#6a3a3c', borderRadius: 4, width: '100%', overflow: 'hidden' },
  timerFill: { height: 4, backgroundColor: '#f2d56c' },
  timerText: { color: '#fff0dc', fontSize: 8, fontWeight: '800' }, timeoutCount: { color: '#f0d38b', fontSize: 7, fontWeight: '800' },
  spectator: { color: '#fff0bd', backgroundColor: '#652936', borderRadius: 12, padding: 14, textAlign: 'center' },
  handBlock: { width: '100%', paddingTop: 5, alignItems: 'stretch', justifyContent: 'center' },
  handTitle: { color: '#fff0dc', fontSize: 14, lineHeight: 18, fontWeight: '900', textAlign: 'center', marginBottom: 3 },
  handInstruction: { color: '#f0d38b', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 8, marginBottom: 2 },
  handViewport: { width: '100%', minHeight: 112 },
  hand: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'flex-start', gap: 0, justifyContent: 'center', flexGrow: 1, paddingHorizontal: 13, paddingTop: 14, paddingBottom: 8 },
  handCard: { width: 70, minHeight: 100, height: 100, borderRadius: 10, flexShrink: 0, marginLeft: -26 },
  bottomActions: { width: '100%', maxWidth: 440, alignSelf: 'center', minHeight: 64, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, backgroundColor: '#240826', zIndex: 1 },
  action: { width: '46%', minHeight: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderBottomWidth: 4, borderBottomColor: '#8a4a10' },
  actionPressed: { transform: [{ scale: 0.965 }], opacity: 0.88 },
  drawAction: { backgroundColor: '#f6ecd6' },
  playAction: { backgroundColor: '#ffd66b' },
  kadiAction: { backgroundColor: '#f5a623' },
  actionText: { color: '#39131b', fontWeight: '900', fontSize: 12 },
  clearAction: { minHeight: 23, justifyContent: 'center', paddingHorizontal: 12 },
  clearText: { color: '#efcfaa', fontSize: 9, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  error: { color: '#ffd7ce', backgroundColor: '#6d322c', padding: 10, borderRadius: 10, fontSize: 11 },
  toast: { color: '#35121b', backgroundColor: '#f5dd9e', fontWeight: '700', padding: 8, borderRadius: 10, textAlign: 'center', fontSize: 10 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20, 3, 24, 0.76)' },
  sheet: { maxHeight: '75%', marginHorizontal: 16, marginBottom: 14, backgroundColor: '#fff0d2', borderRadius: 24, borderColor: '#f4d9a5', borderWidth: 1, padding: 16, gap: 8 },
  sheetTitle: { color: '#32152d', fontFamily: 'Georgia', fontWeight: '900', fontSize: 19, marginBottom: 0 },
  suitGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 7 },
  suitTile: { flex: 1, minHeight: 60, backgroundColor: '#f0e3c9', borderWidth: 2, borderColor: '#eadcc1', borderRadius: 13, alignItems: 'center', justifyContent: 'center', gap: 2 },
  suitTileSelected: { borderColor: '#f68c27', backgroundColor: '#f6dfba' },
  suitTilePressed: { opacity: 0.78 },
  suitGlyph: { color: '#32152d', fontSize: 21, fontWeight: '900' },
  suitRed: { color: '#c9484a' },
  suitName: { color: '#4c3a48', fontSize: 8, fontWeight: '800' },
  sheetButton: { minHeight: 44, backgroundColor: '#f0e3c9', borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center' },
  sheetConfirm: { minHeight: 44, backgroundColor: '#f88923', borderBottomWidth: 3, borderBottomColor: '#bd5715', borderRadius: 13 },
  sheetConfirmText: { color: '#35152c', fontWeight: '900', fontSize: 12 },
  cancelButton: { minHeight: 42, backgroundColor: '#f0e3c9', borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  leaveDialog: { margin: 18, marginBottom: 28, padding: 20, gap: 12, backgroundColor: '#fff0d2', borderColor: '#f4d9a5', borderWidth: 1, borderRadius: 20 },
  leaveTitle: { color: '#32152d', fontFamily: 'Georgia', fontSize: 18, fontWeight: '900' },
  leaveCopy: { color: '#5d4758', lineHeight: 20 },
  confirmLeaveButton: { minHeight: 44, borderRadius: 13, borderBottomWidth: 3, borderBottomColor: '#bd5715', backgroundColor: '#f88923', alignItems: 'center', justifyContent: 'center' },
  cancelLeaveButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  cancelLeaveText: { color: '#654560', fontWeight: '900', textAlign: 'center' },
});
