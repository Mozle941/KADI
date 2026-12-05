import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions, type ViewInstance } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Card, PlayItem, Suit, Rank } from '@street/engine';
import type { GameEvent, GameStatePayload, RoomState } from '../protocol';
import { bannerText } from '../logic/bannerText';
import { drawEnabled, drawLabel } from '../logic/drawEnabled';
import { paramPlan, type ParamPlan } from '../logic/paramPlan';
import { toggleSelection } from '../logic/selection';
import { CardFace, CardTile } from './CardTile';
import { ConnectionOverlay } from './ConnectionOverlay';
import { areUiSoundsEnabled, playUiSound, setUiSoundsEnabled } from '../lib/uiSound';
import { Avatar, CoinPill, EllipseTable, RoomBackground, ThemeCardBack, themeTokens, type ThemeKey } from './design';
import { designTokens, withAlpha } from './design/theme';

const SUITS: Suit[] = ['H', 'D', 'S', 'C'];
const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const NORMAL_RANKS: Rank[] = ['4', '5', '6', '7', '9', '10'];
const suitNames: Record<Suit, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const suitSymbols: Record<Suit, string> = { H: '♥', D: '♦', S: '♠', C: '♣' };
const rankOrder: Record<string, number> = { A: 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13 };
const avatarColors = designTokens.colors.avatarPalette;
const patternMarks = Array.from({ length: 8 }, (_, index) => index);
const CARD_DEAL_ANIMATION_MS = 650;
const CARD_DEAL_PAUSE_MS = 100;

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
  theme?: ThemeKey;
  balance?: number | null;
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

export function GameTable({ game, room, userId, events, connected, busy, error, now = Date.now, onPlay, onDraw, onKadi, offline = false, onLeave, theme = 'casino', balance }: Props) {
  const tableTheme = themeTokens[theme];
  const viewport = useWindowDimensions();
  const stageHeight = Math.min(360, Math.max(300, viewport.height * 0.42));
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
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [topUpVisible, setTopUpVisible] = useState(false);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(areUiSoundsEnabled);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [recentPlayedCards, setRecentPlayedCards] = useState<Card[]>(() => [game.topCard]);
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
    setRecentPlayedCards([game.topCard]);
  }, [room.code, game.phase]);
  useEffect(() => {
    if (events.some((event) => event.type === 'RESHUFFLED')) {
      setRecentPlayedCards([game.topCard]);
      return;
    }
    setRecentPlayedCards((cards) => {
      if (cards[cards.length - 1]?.id === game.topCard.id) return cards;
      return [...cards, game.topCard].slice(-2);
    });
  }, [game.topCard.id, events]);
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
        await new Promise<void>((resolve) => requestAnimationFrame(() => Animated.timing(flightProgress, { toValue: 1, duration: CARD_DEAL_ANIMATION_MS, useNativeDriver: true }).start(() => resolve())));
        setCardFlight(null);
        if (dealQueueRef.current.length > 0) await new Promise<void>((resolve) => setTimeout(resolve, CARD_DEAL_PAUSE_MS));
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
    <RoomBackground theme={theme} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.tableHeader, { backgroundColor: tableTheme.environmentColor, borderBottomColor: tableTheme.border }]}>
          <View style={styles.headerControls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Home" disabled={!onLeave} onPress={() => setConfirmLeave(true)} style={[styles.backButton, { borderColor: tableTheme.border }]}>
              <Svg width={space.xlarge} height={space.xlarge} viewBox="0 0 24 24" fill="none"><Path d="M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9.5 21v-7h5v7" stroke={tableTheme.accentLight} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" /></Svg>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => setSettingsVisible(true)} style={[styles.backButton, { borderColor: tableTheme.border }]}>
              <Text style={[styles.gearGlyph, { color: tableTheme.accentLight }]}>⚙</Text>
            </Pressable>
          </View>
          <View style={styles.headerTitle}><Text style={styles.eyebrow}>NIKO KADI</Text><Text style={styles.roomLabel}>ROOM {room.code}</Text></View>
          <View style={[styles.livePill, { backgroundColor: tableTheme.backgroundDeep, borderColor: tableTheme.border }]}><Text numberOfLines={1} style={[styles.liveText, { color: tableTheme.primaryText }]}>{ownName}</Text></View>
        </View>
        {balance !== null && balance !== undefined ? <View style={styles.coinHud}>
          <CoinPill amount={balance.toLocaleString()} />
          <Pressable accessibilityRole="button" accessibilityLabel="Top up coins" onPress={() => setTopUpVisible(true)} style={[styles.coinPlus, { backgroundColor: tableTheme.backgroundDeep, borderColor: tableTheme.border }]}><Text style={[styles.coinPlusText, { color: tableTheme.accentLight }]}>+</Text></Pressable>
        </View> : null}
        <View style={[styles.tableStage, { height: stageHeight }]} accessibilityLabel="Players">
          <EllipseTable theme={theme} style={[styles.tableSurface, { height: stageHeight * 0.7, top: stageHeight * 0.15 }]}>
            <Text style={[styles.potLabel, { color: tableTheme.accentLight, backgroundColor: tableTheme.backgroundDeep, borderColor: tableTheme.border }]}>●  POT  {pot.toLocaleString()}</Text>
            <View style={styles.cardStacks}>
              <View style={styles.pileColumn}>
                <View ref={drawPileRef} collapsable={false} accessibilityLabel={`Draw pile, ${game.drawPileCount} cards`} style={styles.drawPile}>
                  <ThemeCardBack theme={theme} width={38} />
                  <ThemeCardBack theme={theme} width={38} />
                </View><Text style={[styles.pileLabel, { color: tableTheme.primaryText }]}>DRAW · {game.drawPileCount}</Text>
              </View>
              <View style={styles.pileColumn}>
                <View testID="discard-card-stack" style={styles.cardStack} accessibilityLabel={`Discard pile, ${game.discardCount} cards, top ${topCardLabel}`}>
                  {recentPlayedCards.slice(0, -1).map((card) => <CardFace key={card.id} card={card} width={38} style={styles.historyCard} />)}
                  <CardFace card={game.topCard} width={38} style={styles.topCard} />
                </View><Text style={[styles.pileLabel, { color: tableTheme.primaryText }]}>DISCARD · {game.discardCount}</Text>
              </View>
            </View>
            {game.pending?.kind === 'DRAW' ? <Text style={styles.penaltyBadge}>+{game.pending.total}</Text> : null}
          </EllipseTable>
          {game.players.map((player) => {
            const member = room.members.find((item) => item.seat === player.seat);
            const current = player.seat === game.current;
            const relativeSeat = ownSeat === null ? player.seat : (player.seat - ownSeat + game.players.length) % game.players.length;
            const angle = Math.PI / 2 + (relativeSeat / game.players.length) * Math.PI * 2;
            const seatStyle = { left: `${50 + Math.cos(angle) * 40}%`, top: relativeSeat === 0 ? '74%' : `${50 + Math.sin(angle) * 37}%` };
            const name = member?.displayName ?? `Player ${player.seat + 1}`;
            if (player.seat === ownSeat) return null;
            return <View key={player.seat} ref={(node) => { seatRefs.current[player.seat] = node; }} collapsable={false} testID={`seat-${player.seat}`} style={[styles.seat, seatStyle, current && styles.currentSeat]}>
              <View style={[styles.avatarRing, current && styles.currentAvatar]}><Avatar label={initials(name)} color={avatarColors[player.seat % avatarColors.length] ?? avatarColors[0]} theme={theme} size={34} accessibilityLabel={name} /><View style={[styles.dot, member?.connected ? styles.connected : styles.disconnected]} /><Text accessibilityLabel={`${player.seat === ownSeat ? 'Your' : name} hand count, ${player.handCount}`} style={styles.cardCount}>{player.handCount}</Text></View>
              <Text numberOfLines={1} style={styles.seatName}>{player.seat === ownSeat ? 'You' : name}</Text>
              <Text accessibilityLabel={`${player.seat === ownSeat ? 'Your' : name} seat hand count, ${player.handCount} ${player.handCount === 1 ? 'card' : 'cards'}`} style={styles.seatHandCount}>{player.handCount} {player.handCount === 1 ? 'card' : 'cards'}</Text>
              {player.seat !== ownSeat ? <View testID={`seat-${player.seat}-hand`} accessibilityLabel={`${name} hand, ${player.handCount} cards face down`} style={styles.faceDownHand}>{Array.from({ length: player.handCount }, (_, index) => <View key={`${player.seat}-back-${index}`} testID={`face-down-card-${player.seat}-${index}`} style={[styles.faceDownCard, { left: index * 5 }]}><ThemeCardBack theme={theme} width={designTokens.dimensions.compactCardBackWidth} /></View>)}</View> : null}
              {current ? <Text style={styles.turnLabel}>{player.seat === ownSeat ? 'YOUR TURN' : 'TURN'}</Text> : null}
            </View>;
          })}
        </View>
        <View style={styles.centerPanel}>
          {!offline ? <View accessibilityLabel="Turn countdown" style={[styles.timerTrack, { backgroundColor: tableTheme.backgroundDeep }]}><View style={[styles.timerFill, { width: `${timerFraction * 100}%`, backgroundColor: tableTheme.accent }]} /></View> : null}
          {texts.map((text) => <Text key={text} style={[styles.banner, { color: tableTheme.accentLight }]}>{text}</Text>)}
          <Text style={[styles.tableDirection, { color: tableTheme.accent }]}>{game.direction === 1 ? 'PLAY GOES LEFT' : 'PLAY REVERSED'}</Text>
          <Text style={[styles.timerText, { color: tableTheme.primaryText }]}>{offline ? isTurn ? 'Your turn · offline' : `${turnName} · offline` : isTurn && deadlineRemaining === 0 ? 'Time’s up · waiting for table' : isTurn ? `Your turn  ·  ${Math.ceil(deadlineRemaining / 1_000)}s` : `${turnName}'s turn  ·  ${Math.ceil(deadlineRemaining / 1_000)}s`}</Text>
          {isTurn && ownPlayer && ownPlayer.timeouts > 0 ? <Text style={[styles.timeoutCount, { color: tableTheme.accentLight }]}>{ownPlayer.timeouts} of 3 timeouts</Text> : null}
        </View>
        {spectator ? <Text accessibilityRole="alert" style={styles.spectator}>{spectatorMessage}</Text> : <View style={styles.handBlock}>
          <Text style={[styles.handTitle, { color: tableTheme.primaryText }]}>Your hand · {hand.length} {hand.length === 1 ? 'card' : 'cards'}</Text>
          {isTurn ? <Text accessibilityLiveRegion="polite" style={[styles.handInstruction, { color: tableTheme.mutedText }]}>{handInstruction}</Text> : null}
          <View collapsable={false} style={styles.handViewport}><ScrollView testID="player-hand-scroll" horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="handled" accessibilityLabel={`Your hand, ${hand.length} ${hand.length === 1 ? 'card' : 'cards'}`} accessibilityHint="Scroll horizontally to see every card in your hand." contentContainerStyle={styles.hand}>
            {hand.map((card, index) => { const selectedIndex = selection.findIndex((item) => item.id === card.id); const dimmed = selection.length === 0 && !legalIds.includes(card.id); const fanOffset = index - (hand.length - 1) / 2; const rotation = fanOffset * 2.2; const lift = selectedIndex >= 0 ? -7 : 0; return <CardTile key={card.id} card={card} selectedIndex={selectedIndex} dimmed={dimmed} disabled={!selectable(card)} onPress={() => tapCard(card)} width={55} style={[styles.handCard, { zIndex: selectedIndex >= 0 ? 4 : index, transform: [{ translateY: Math.abs(fanOffset) * 1.3 + lift }, { rotate: `${rotation}deg` }] }]} />; })}
          </ScrollView></View>
        </View>}
        {ownPlayer ? <View ref={(node) => { seatRefs.current[ownPlayer.seat] = node; }} collapsable={false} testID={`seat-${ownPlayer.seat}`} style={[styles.ownSeatPlate, isTurn && styles.currentOwnSeat]}>
          <View style={[styles.avatarRing, isTurn && styles.currentAvatar]}><Avatar label={initials(ownName)} color={avatarColors[ownPlayer.seat % avatarColors.length] ?? avatarColors[0]} theme={theme} size={34} accessibilityLabel={ownName} /></View>
          <View style={styles.ownSeatMeta}><Text numberOfLines={1} style={styles.ownSeatName}>{ownName}</Text><Text style={styles.ownSeatCaption}>YOU</Text><Text accessibilityLabel={`Your seat hand count, ${ownPlayer.handCount} ${ownPlayer.handCount === 1 ? 'card' : 'cards'}`} style={styles.ownSeatCount}>{ownPlayer.handCount} {ownPlayer.handCount === 1 ? 'card' : 'cards'}</Text></View>
        </View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {toasts.map((toast, index) => <Text key={`${toast}-${index}`} accessibilityRole="alert" style={styles.toast}>{toast}</Text>)}
      </ScrollView>
      {!spectator ? <View style={[styles.bottomActions, { backgroundColor: tableTheme.environmentColor, borderTopColor: tableTheme.border }]}>
        {selection.length > 0 ? <Pressable accessibilityRole="button" disabled={!canAct} onPress={startPlay} style={({ pressed }) => [styles.action, styles.playAction, !canAct && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>{game.pending?.kind === 'ANSWER' ? `Answer (${selection.length})` : `Play (${selection.length})`}</Text></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityHint={game.pending?.kind === 'ANSWER' ? 'Draw 1 instead of answering the question.' : 'Draw cards instead of playing a card.'} disabled={!canAct || !drawIsAvailable} onPress={() => void drawCard()} style={({ pressed }) => [styles.action, styles.drawAction, (!canAct || !drawIsAvailable) && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>{drawLabel(game.pending)}</Text></Pressable>
        {game.phase === 'PLAYING' && ownPlayer?.status === 'ACTIVE' ? <Pressable accessibilityRole="button" disabled={!connected || busy || kadiCooldown} onPress={() => void callKadi()} style={({ pressed }) => [styles.action, styles.kadiAction, (!connected || busy || kadiCooldown) && styles.disabled, pressed && styles.actionPressed]}><Text style={styles.actionText}>Niko Kadi</Text></Pressable> : null}
        {selection.length > 0 ? <Pressable accessibilityRole="button" disabled={!connected || busy} onPress={() => setSelection([])} style={[styles.clearAction, (!connected || busy) && styles.disabled]}><Text style={styles.clearText}>Clear selection</Text></Pressable> : null}
      </View> : null}
      {sheet !== null || confirmLeave || confirmDangerousDraw || settingsVisible || topUpVisible ? <View style={styles.overlay}>
        <View pointerEvents="none" style={styles.scrim} />
        {sheet !== null ? <Animated.View testID="parameter-sheet" style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.gold }, { opacity: sheetProgress, transform: [{ translateY: sheetProgress.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }, { scale: sheetProgress.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }] }]}>
          <Text style={[styles.sheetTitle, { color: colors.white }]}>{sheet.plan.kind === 'chooseCancelPart' ? 'Choose what to cancel' : sheet.chosenSuit ? 'Choose a rank' : 'Choose a suit'}</Text>
          {sheet.plan.kind === 'chooseCancelPart' ? sheet.plan.parts.map((part) => <Pressable key={part} accessibilityRole="button" style={styles.sheetButton} onPress={() => chooseCancel(part)}><Text style={styles.actionText}>Cancel {part.toLowerCase()}</Text></Pressable>) : null}
          {sheet.plan.kind === 'chooseSuit' ? <View style={styles.suitGrid}>{SUITS.map((suit) => <Animated.View key={suit} style={{ flex: 1, transform: [{ scale: suitScales[suit] }] }}><Pressable accessibilityRole="button" accessibilityLabel={`${suitNames[suit]} ${suitSymbols[suit]}`} accessibilityState={{ selected: sheet.chosenSuit === suit }} style={({ pressed }) => [styles.suitTile, sheet.chosenSuit === suit && styles.suitTileSelected, pressed && styles.suitTilePressed]} onPress={() => chooseSuit(suit)}><Text style={[styles.suitGlyph, (suit === 'H' || suit === 'D') && styles.suitRed]}>{suitSymbols[suit]}</Text><Text style={styles.suitName}>{suitNames[suit]}</Text></Pressable></Animated.View>)}</View> : null}
          {sheet.plan.kind === 'chooseRequest' && !sheet.chosenSuit ? <View style={styles.suitGrid}>{sheet.plan.suits.map((suit) => <Animated.View key={suit} style={{ flex: 1, transform: [{ scale: suitScales[suit] }] }}><Pressable accessibilityRole="button" accessibilityLabel={`${suitNames[suit]} ${suitSymbols[suit]}`} accessibilityState={{ selected: sheet.chosenSuit === suit }} style={({ pressed }) => [styles.suitTile, sheet.chosenSuit === suit && styles.suitTileSelected, pressed && styles.suitTilePressed]} onPress={() => chooseSuit(suit)}><Text style={[styles.suitGlyph, (suit === 'H' || suit === 'D') && styles.suitRed]}>{suitSymbols[suit]}</Text><Text style={styles.suitName}>{suitNames[suit]}</Text></Pressable></Animated.View>)}</View> : null}
          {sheet.plan.kind === 'chooseSuit' ? <Pressable accessibilityRole="button" disabled={!sheet.chosenSuit || busy} style={[styles.sheetButton, styles.sheetConfirm, (!sheet.chosenSuit || busy) && styles.disabled]} onPress={() => { if (sheet.chosenSuit) void doPlay({ chosenSuit: sheet.chosenSuit }); }}><Text style={styles.sheetConfirmText}>Confirm suit</Text></Pressable> : null}
          {sheet.plan.kind === 'chooseRequest' && sheet.chosenSuit ? RANKS.filter((rank) => NORMAL_RANKS.includes(rank) && hand.some((card) => card.id !== sheet.card.id && card.suit === sheet.chosenSuit && card.rank === rank)).map((rank) => <Pressable key={rank} accessibilityRole="button" style={styles.sheetButton} onPress={() => chooseRank(rank)}><Text style={styles.actionText}>{rank}</Text></Pressable>) : null}
          <Pressable accessibilityRole="button" style={[styles.cancelButton, { backgroundColor: colors.menuBackground, borderColor: colors.gold }]} onPress={() => setSheet(null)}><Text style={[styles.cancelLeaveText, { color: colors.white }]}>Cancel</Text></Pressable>
        </Animated.View> : settingsVisible ? <View style={[styles.dialog, { backgroundColor: colors.panel, borderColor: tableTheme.border }]}>
          <Text style={[styles.sheetTitle, { color: tableTheme.primaryText }]}>Settings</Text>
          <View style={styles.settingRow}><Text style={[styles.settingLabel, { color: tableTheme.primaryText }]}>Music</Text><Switch accessibilityLabel="Music" value={musicEnabled} onValueChange={setMusicEnabled} trackColor={{ false: colors.toggleOff, true: colors.toggleOn }} thumbColor={colors.white} /></View>
          <View style={styles.settingRow}><Text style={[styles.settingLabel, { color: tableTheme.primaryText }]}>Sounds</Text><Switch accessibilityLabel="Sounds" value={soundEnabled} onValueChange={(value) => { setSoundEnabled(value); setUiSoundsEnabled(value); }} trackColor={{ false: colors.toggleOff, true: colors.toggleOn }} thumbColor={colors.white} /></View>
          <View style={styles.settingRow}><Text style={[styles.settingLabel, { color: tableTheme.primaryText }]}>Vibration</Text><Switch accessibilityLabel="Vibration" value={vibrationEnabled} onValueChange={setVibrationEnabled} trackColor={{ false: colors.toggleOff, true: colors.toggleOn }} thumbColor={colors.white} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close settings" style={styles.cancelLeaveButton} onPress={() => setSettingsVisible(false)}><Text style={[styles.cancelLeaveText, { color: tableTheme.accentLight }]}>Close</Text></Pressable>
        </View> : topUpVisible ? <View style={[styles.dialog, { backgroundColor: colors.panel, borderColor: tableTheme.border }]}>
          <Text style={[styles.sheetTitle, { color: tableTheme.primaryText }]}>Top up coins</Text>
          <Text style={[styles.leaveCopy, { color: tableTheme.primaryText }]}>Top-up is a placeholder in this preview. No payment will be taken and your balance will not change.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close top-up placeholder" style={styles.cancelLeaveButton} onPress={() => setTopUpVisible(false)}><Text style={[styles.cancelLeaveText, { color: tableTheme.accentLight }]}>Close</Text></Pressable>
        </View> : confirmLeave ? <View style={[styles.dialog, { backgroundColor: colors.panel, borderColor: colors.gold }]}>
          <Text style={[styles.sheetTitle, { color: colors.white }]}>{offline ? 'Back to practice?' : 'Leave this table?'}</Text><Text style={[styles.leaveCopy, { color: colors.white }]}>{offline ? 'Your practice progress will be saved, and you can resume it later.' : 'Leaving during a game forfeits your seat and your current game stake.'}</Text>
          <Pressable accessibilityRole="button" style={styles.confirmLeaveButton} onPress={() => { setConfirmLeave(false); onLeave?.(); }}><Text style={styles.actionText}>{offline ? 'Back to practice' : 'Leave game'}</Text></Pressable><Pressable accessibilityRole="button" style={styles.cancelLeaveButton} onPress={() => setConfirmLeave(false)}><Text style={[styles.cancelLeaveText, { color: colors.goldLight }]}>{offline ? 'Stay in game' : 'Stay at table'}</Text></Pressable>
        </View> : <View style={[styles.dialog, { backgroundColor: colors.panel, borderColor: colors.gold }]}>
          <Text style={[styles.sheetTitle, { color: colors.white }]}>Drawing will eliminate you</Text><Text style={[styles.leaveCopy, { color: colors.white }]}>Drawing {drawCount} {drawCount === 1 ? 'card' : 'cards'} would take your hand from {ownPlayer?.handCount ?? 0} to {(ownPlayer?.handCount ?? 0) + drawCount}, above this table’s chosen limit of {room.config.drawCap}. You will be eliminated if the full draw is completed.</Text>
          <Pressable accessibilityRole="button" style={styles.confirmLeaveButton} onPress={() => { setConfirmDangerousDraw(false); playUiSound('action'); void onDraw(); }}><Text style={styles.actionText}>Draw anyway</Text></Pressable><Pressable accessibilityRole="button" style={styles.cancelLeaveButton} onPress={() => setConfirmDangerousDraw(false)}><Text style={[styles.cancelLeaveText, { color: colors.goldLight }]}>Cancel</Text></Pressable>
        </View>}
      </View> : null}
      <ConnectionOverlay visible={!connected} />
      {cardFlight ? <Animated.View testID="card-deal-flight" pointerEvents="none" style={[styles.flyingCard, { left: cardFlight.x, top: cardFlight.y, width: Math.min(48, cardFlight.width), height: Math.min(70, cardFlight.height), opacity: flightProgress.interpolate({ inputRange: [0, 0.82, 1], outputRange: [1, 1, 0.25] }), transform: [{ translateX: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0, cardFlight.dx] }) }, { translateY: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0, cardFlight.dy] }) }, { scale: flightProgress.interpolate({ inputRange: [0, 1], outputRange: [0.82, 0.96] }) }, { rotate: flightProgress.interpolate({ inputRange: [0, 1], outputRange: ['-7deg', '3deg'] }) }] }]}><ThemeCardBack theme={theme} width={34} /></Animated.View> : null}
    </RoomBackground>
  );
}

const colors = designTokens.colors;
const type = designTokens.typography;
const space = designTokens.spacing;
const radius = designTokens.radius;
const dimensions = designTokens.dimensions;
const styles = StyleSheet.create({
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: space.xsmall },
  gearGlyph: { fontSize: type.size.title, lineHeight: type.size.title, fontFamily: type.family.display },
  coinHud: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.small, marginTop: -space.xsmall },
  coinPlus: { width: dimensions.touchTarget, height: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: designTokens.border.standard, borderRadius: radius.capsule },
  coinPlusText: { fontSize: type.size.title, lineHeight: type.size.title, fontFamily: type.family.display, fontWeight: type.weight.black },
  historyCard: { position: 'absolute', left: space.xsmall, top: space.xsmall, width: 38, height: 54, minHeight: 0, borderRadius: radius.small, zIndex: 1, transform: [{ rotate: '-14deg' }] },
  ownSeatPlate: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: space.small, paddingHorizontal: space.medium, paddingVertical: space.small, minHeight: dimensions.touchTarget, backgroundColor: colors.panel, borderColor: colors.gold, borderWidth: designTokens.border.hairline, borderRadius: radius.medium, ...designTokens.shadow.panel },
  currentOwnSeat: { borderWidth: designTokens.border.standard, borderColor: colors.goldLight },
  ownSeatMeta: { alignItems: 'flex-start', maxWidth: dimensions.webPhoneWidth - dimensions.screenGutter * 2 },
  ownSeatName: { color: colors.white, fontFamily: type.family.display, fontSize: type.size.small },
  ownSeatCaption: { color: colors.goldLight, fontSize: type.size.micro, letterSpacing: designTokens.typography.tracking.compact, fontFamily: type.family.display },
  ownSeatCount: { color: colors.white, fontSize: type.size.caption, fontFamily: type.family.body },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: dimensions.touchTarget, borderBottomWidth: designTokens.border.hairline, borderBottomColor: withAlpha(colors.goldLight, '55'), paddingHorizontal: space.small },
  settingLabel: { fontSize: type.size.body, fontFamily: type.family.heading },
  screen: { flex: 1, maxWidth: dimensions.webPhoneWidth, width: '100%', alignSelf: 'center' },
  content: { flexGrow: 1, width: '100%', paddingHorizontal: dimensions.panelGutter, paddingTop: space.medium, paddingBottom: space.small, gap: space.small },
  tableHeader: { minHeight: dimensions.header, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: dimensions.touchTarget, height: dimensions.touchTarget, borderRadius: radius.capsule, borderWidth: designTokens.border.standard, borderColor: colors.goldLight, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { color: colors.goldLight, fontSize: type.size.display, lineHeight: designTokens.typography.lineHeight.display, marginTop: -4 },
  headerTitle: { flex: 1, alignItems: 'center' }, eyebrow: { color: colors.goldLight, fontSize: type.size.control, fontFamily: type.family.display, letterSpacing: designTokens.typography.tracking.label }, roomLabel: { color: colors.gold, fontSize: type.size.caption, letterSpacing: designTokens.typography.tracking.compact, fontFamily: type.family.heading, marginTop: 1 },
  livePill: { maxWidth: 100, minHeight: dimensions.compactControl, justifyContent: 'center', borderRadius: radius.capsule, borderWidth: designTokens.border.hairline, borderColor: withAlpha(colors.goldLight, '66'), backgroundColor: withAlpha(colors.white, '1A'), paddingHorizontal: space.small }, liveText: { color: colors.white, fontSize: type.size.small, fontFamily: type.family.display },
  tableStage: { position: 'relative', alignItems: 'center', justifyContent: 'center', width: '100%' }, tableSurface: { width: '94%', position: 'absolute', left: '3%' },
  cardStacks: { position: 'absolute', top: '34%', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: dimensions.panelGutter }, pileColumn: { alignItems: 'center', gap: designTokens.spacing.xsmall, backgroundColor: colors.panel, borderColor: colors.gold, borderWidth: designTokens.border.hairline, borderRadius: radius.small, padding: designTokens.spacing.xsmall }, pileLabel: { color: colors.goldLight, fontSize: type.size.micro, fontFamily: type.family.display, letterSpacing: designTokens.typography.tracking.display },
  drawPile: { width: 50, height: 72, alignItems: 'center', justifyContent: 'center' }, cardStack: { width: 52, height: 74, alignItems: 'center', justifyContent: 'center' }, topCard: { position: 'absolute', left: 7, top: 1, width: 38, height: 54, minHeight: 0, borderRadius: radius.small },
  potLabel: { position: 'absolute', top: '7%', color: colors.goldLight, backgroundColor: colors.panel, overflow: 'hidden', paddingHorizontal: space.medium, paddingVertical: designTokens.spacing.xsmall, borderRadius: radius.capsule, fontSize: type.size.small, fontFamily: type.family.display, letterSpacing: designTokens.typography.tracking.display }, penaltyBadge: { position: 'absolute', top: '24%', right: '16%', color: colors.white, backgroundColor: colors.modeRed, overflow: 'hidden', paddingHorizontal: space.small, paddingVertical: designTokens.spacing.xsmall, borderRadius: radius.medium, fontSize: type.size.body, fontFamily: type.family.display, zIndex: 4 },
  banner: { color: colors.goldLight, fontFamily: type.family.heading, textAlign: 'center', fontSize: type.size.small, maxWidth: '92%' }, tableDirection: { color: colors.gold, fontSize: type.size.micro, letterSpacing: designTokens.typography.tracking.compact, fontFamily: type.family.display }, seat: { position: 'absolute', width: 64, alignItems: 'center', marginLeft: -32, marginTop: -23, zIndex: 2, padding: designTokens.spacing.xsmall, backgroundColor: colors.panel, borderColor: colors.gold, borderWidth: designTokens.border.hairline, borderRadius: radius.medium }, currentSeat: { zIndex: 3, borderWidth: designTokens.border.standard }, avatarRing: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }, currentAvatar: { borderWidth: designTokens.border.strong, borderColor: colors.goldLight, borderRadius: radius.capsule }, dot: { position: 'absolute', width: 9, height: 9, right: -1, top: 0, borderRadius: radius.capsule, borderWidth: designTokens.border.hairline, borderColor: colors.menuBackground }, connected: { backgroundColor: colors.toggleOn }, disconnected: { backgroundColor: colors.ink },
  cardCount: { position: 'absolute', right: -6, bottom: -1, color: colors.ink, backgroundColor: colors.cardFace, overflow: 'hidden', minWidth: 18, height: 18, borderRadius: radius.capsule, textAlign: 'center', fontSize: type.size.micro, fontFamily: type.family.display, paddingTop: 2 }, seatName: { color: colors.white, fontFamily: type.family.display, fontSize: type.size.micro, marginTop: 2, maxWidth: 60, textAlign: 'center' }, seatHandCount: { color: colors.goldLight, fontSize: type.size.micro, lineHeight: type.size.micro, fontFamily: type.family.display, textAlign: 'center' }, faceDownHand: { width: 48, height: 16, position: 'relative', marginTop: designTokens.spacing.xsmall }, faceDownCard: { position: 'absolute', top: 0, width: 10, height: 15, overflow: 'hidden' }, turnLabel: { color: colors.ink, backgroundColor: colors.goldLight, overflow: 'hidden', fontSize: type.size.micro, fontFamily: type.family.display, marginTop: designTokens.spacing.xsmall, paddingHorizontal: 5, paddingVertical: 1, borderRadius: radius.small },
  centerPanel: { alignItems: 'center', paddingHorizontal: designTokens.spacing.xsmall, gap: designTokens.spacing.xsmall }, timerTrack: { height: 5, backgroundColor: colors.panel, borderRadius: radius.small, width: '100%', overflow: 'hidden' }, timerFill: { height: 5, backgroundColor: colors.gold }, timerText: { color: colors.white, fontSize: type.size.small, fontFamily: type.family.heading }, timeoutCount: { color: colors.gold, fontSize: type.size.micro, fontFamily: type.family.heading },
  spectator: { color: colors.goldLight, backgroundColor: colors.panel, borderRadius: radius.medium, padding: space.medium, textAlign: 'center' }, handBlock: { width: '100%', paddingTop: space.xsmall, alignItems: 'stretch', justifyContent: 'center' }, handTitle: { color: colors.white, fontSize: type.size.control, lineHeight: designTokens.typography.lineHeight.title - space.small, fontFamily: type.family.display, textAlign: 'center', marginBottom: designTokens.spacing.xsmall }, handInstruction: { color: colors.gold, fontSize: type.size.small, lineHeight: designTokens.typography.lineHeight.body, fontFamily: type.family.body, textAlign: 'center', paddingHorizontal: space.small, marginBottom: designTokens.spacing.xsmall }, handViewport: { width: '100%', minHeight: 112 }, hand: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'flex-start', gap: 0, justifyContent: 'center', flexGrow: 1, paddingHorizontal: dimensions.panelGutter - designTokens.spacing.xsmall, paddingTop: space.medium, paddingBottom: space.small }, handCard: { width: 55, height: 79, minHeight: 79, borderRadius: radius.small, flexShrink: 0, marginLeft: -18 },
  bottomActions: { width: '100%', maxWidth: dimensions.webPhoneWidth, alignSelf: 'center', minHeight: 70, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: space.small, paddingHorizontal: dimensions.panelGutter, paddingTop: space.small, paddingBottom: space.medium, backgroundColor: colors.menuBackground }, action: { width: '46%', minHeight: dimensions.field, borderRadius: radius.medium, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.small, borderBottomWidth: designTokens.border.buttonEdge, borderBottomColor: colors.woodRail }, actionPressed: { transform: [{ scale: 0.965 }], opacity: designTokens.opacity.pressed }, drawAction: { backgroundColor: colors.cardFace }, playAction: { backgroundColor: colors.goldLight }, kadiAction: { backgroundColor: colors.gold }, actionText: { color: colors.menuBackground, fontFamily: type.family.display, fontSize: type.size.body }, clearAction: { minHeight: dimensions.touchTarget, justifyContent: 'center', paddingHorizontal: space.medium }, clearText: { color: colors.gold, fontSize: type.size.small, fontFamily: type.family.heading }, disabled: { opacity: designTokens.opacity.disabled },
  error: { color: colors.white, backgroundColor: colors.modeRed, padding: space.small, borderRadius: radius.small, fontSize: type.size.small }, toast: { color: colors.menuBackground, backgroundColor: colors.gold, fontFamily: type.family.body, padding: space.small, borderRadius: radius.small, textAlign: 'center', fontSize: type.size.small }, overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 30, justifyContent: 'center', alignItems: 'center', padding: space.large }, scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: withAlpha(colors.scrim, 'C7') }, sheet: { width: '100%', maxWidth: 394, maxHeight: '82%', marginTop: 'auto', marginBottom: space.small, backgroundColor: colors.cardFace, borderRadius: radius.panel, borderColor: colors.gold, borderWidth: designTokens.border.hairline, padding: space.large, gap: space.small }, dialog: { width: '100%', maxWidth: 394, backgroundColor: colors.cardFace, borderColor: colors.gold, borderWidth: designTokens.border.hairline, borderRadius: radius.panel, padding: space.xlarge, gap: space.medium }, sheetTitle: { color: colors.menuBackground, fontFamily: type.family.heading, fontSize: type.size.section, marginBottom: designTokens.spacing.xsmall }, suitGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: designTokens.spacing.xsmall }, suitTile: { flex: 1, minHeight: 64, backgroundColor: colors.white, borderWidth: designTokens.border.strong, borderColor: colors.gold, borderRadius: radius.medium, alignItems: 'center', justifyContent: 'center', gap: designTokens.spacing.xsmall }, suitTileSelected: { borderColor: colors.gold, backgroundColor: colors.goldLight }, suitTilePressed: { opacity: designTokens.opacity.pressed }, suitGlyph: { color: colors.cardBlack, fontSize: type.size.title, fontFamily: type.family.display }, suitRed: { color: colors.cardRed }, suitName: { color: colors.ink, fontSize: type.size.micro, fontFamily: type.family.heading }, sheetButton: { minHeight: dimensions.control, backgroundColor: colors.white, borderRadius: radius.medium, padding: space.medium, alignItems: 'center', justifyContent: 'center' }, sheetConfirm: { minHeight: dimensions.control, backgroundColor: colors.gold, borderBottomWidth: designTokens.border.raised, borderBottomColor: colors.woodRail, borderRadius: radius.medium }, sheetConfirmText: { color: colors.menuBackground, fontFamily: type.family.display, fontSize: type.size.body }, cancelButton: { minHeight: dimensions.touchTarget, backgroundColor: colors.white, borderRadius: radius.medium, padding: space.medium, alignItems: 'center', justifyContent: 'center', marginTop: designTokens.spacing.xsmall }, leaveCopy: { color: colors.ink, lineHeight: designTokens.typography.lineHeight.body, fontSize: type.size.body }, confirmLeaveButton: { minHeight: dimensions.control, borderRadius: radius.medium, borderBottomWidth: designTokens.border.raised, borderBottomColor: colors.woodRail, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }, cancelLeaveButton: { minHeight: dimensions.touchTarget, alignItems: 'center', justifyContent: 'center' }, cancelLeaveText: { color: colors.panel, fontFamily: type.family.display, textAlign: 'center', fontSize: type.size.body }, flyingCard: { position: 'absolute', zIndex: 20, alignItems: 'center', justifyContent: 'center' },
});
