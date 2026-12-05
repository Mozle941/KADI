import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { applyAction, createGame, legalCardIds, viewFor, type Action, type Event, type GameState, type PlayItem } from '@street/engine';
import { createBot, type Bot, type Level } from '@street/bots';
import { GameTable } from '../components/GameTable';
import { AppFrame, OutlineButton, PrimaryButton, ScreenBackground, ScreenHeader, designTokens, themeTokens, withAlpha, type ThemeKey } from '../components/design';
import type { GameStatePayload, RoomState } from '../protocol';
import { clearOfflineSave, loadOfflineSave, saveOfflineSave, type OfflineSave } from './persistence';
import { createRandomStream, type RandomStream } from './random';

type Preset = { level: Level; title: string; bots: number; cards: number; cap: number; reward: number };
const PRESETS: Preset[] = [
  { level: 'BEGINNER', title: 'Beginner', bots: 1, cards: 5, cap: 10, reward: 20 },
  { level: 'INTERMEDIATE', title: 'Intermediate', bots: 2, cards: 4, cap: 9, reward: 50 },
  { level: 'EXPERT', title: 'Expert', bots: 3, cards: 3, cap: 8, reward: 100 },
];
const BOT_TURN_DELAY_MS = 0;
type Session = {
  state: GameState;
  events: Event[];
  bots: Array<Bot | null>;
  preset: Preset;
  seed: number;
  engineStream: RandomStream;
  botStreams: Array<RandomStream | null>;
  actionLog: Action[];
  startedAt: number;
};

function buildSave(session: Session): OfflineSave {
  return {
    version: 1,
    savedAt: Date.now(),
    seed: session.seed,
    level: session.preset.level,
    botCount: session.preset.bots,
    cardsPerPlayer: session.preset.cards,
    drawCap: session.preset.cap,
    state: session.state,
    events: session.events,
    actionLog: session.actionLog,
    engineRngState: session.engineStream.state,
    botRngStates: session.botStreams.slice(1).map((stream) => stream?.state ?? 0),
    botMemory: session.bots.map((bot, seat) => bot ? { kadiCalled: session.state.players[seat]?.kadiCalled ?? false } : null),
  };
}

function restoreSession(save: OfflineSave): Session {
  const preset = PRESETS.find((item) => item.level === save.level && item.bots === save.botCount && item.cards === save.cardsPerPlayer && item.cap === save.drawCap);
  if (!preset) throw new Error('Unsupported saved offline game');
  const engineStream = createRandomStream(save.engineRngState);
  const botStreams: Array<RandomStream | null> = [null];
  const bots: Array<Bot | null> = [null];
  for (let seat = 1; seat <= preset.bots; seat += 1) {
    const stream = createRandomStream(save.botRngStates[seat - 1] ?? 0);
    const bot = createBot(preset.level, { seat, playerCount: preset.bots + 1, cardsPerPlayer: preset.cards, drawCap: preset.cap }, stream.next);
    if (save.state.players[seat]?.kadiCalled) bot.observe({ kind: 'KADI', seat });
    botStreams.push(stream);
    bots.push(bot);
  }
  return { state: save.state, events: save.events, bots, preset, seed: save.seed, engineStream, botStreams, actionLog: save.actionLog, startedAt: save.savedAt };
}

export function OfflinePlay({ userId, onExit, theme = 'casino', balance = null }: { userId: string; onExit: () => void; theme?: ThemeKey; balance?: number | null }) {
  const [session, setSession] = useState<Session | null>(null);
  const [savedGame, setSavedGame] = useState<OfflineSave | null>(null);
  const [loadingSave, setLoadingSave] = useState(true);
  const [notice, setNotice] = useState('');
  const [showSavedGame, setShowSavedGame] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    let mounted = true;
    void loadOfflineSave().then((save) => { if (mounted) setSavedGame(save); }).catch(() => { if (mounted) setNotice('Could not read the saved practice game.'); }).finally(() => { if (mounted) setLoadingSave(false); });
    return () => { mounted = false; };
  }, []);

  const persist = useCallback((current: Session): Promise<void> => {
    if (current.state.phase === 'FINISHED') {
      return clearOfflineSave().then(() => setSavedGame(null)).catch(() => setNotice('Could not clear the completed save.'));
    }
    const save = buildSave(current);
    setSavedGame(save);
    return saveOfflineSave(save).catch(() => setNotice('Progress could not be saved on this device.'));
  }, []);

  useEffect(() => {
    if (loadingSave || !session) return;
    void persist(session);
  }, [session, loadingSave, persist]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const current = sessionRef.current;
      if (nextState !== 'active' && current) void persist(current);
    });
    return () => subscription.remove();
  }, [persist]);

  const room = useMemo<RoomState | null>(() => session ? {
    code: 'OFFLINE', hostId: userId,
    config: { maxPlayers: session.preset.bots + 1, cardsPerPlayer: session.preset.cards, drawCap: session.preset.cap, buyIn: 0 },
    phase: session.state.phase === 'FINISHED' ? 'FINISHED' : 'PLAYING',
    members: session.state.players.map((player) => ({ userId: player.id, displayName: player.seat === 0 ? 'You' : `Bot ${player.seat}`, seat: player.seat, connected: true, points: 0 })),
  } : null, [session?.state, session?.preset, userId]);

  const start = (preset: Preset): void => {
    const seed = (Date.now() ^ 0x51ee7000) >>> 0;
    const engineStream = createRandomStream(seed);
    const playerCount = preset.bots + 1;
    const starterSeat = Math.floor(engineStream.next() * playerCount);
    const ids = ['offline-human', ...Array.from({ length: preset.bots }, (_, index) => `Bot ${index + 1}`)];
    const state = createGame({ players: playerCount, cardsPerPlayer: preset.cards, drawCap: preset.cap, turnSeconds: 15 }, ids, starterSeat, engineStream.next, 0);
    const botStreams: Array<RandomStream | null> = [null];
    const bots: Array<Bot | null> = [null];
    for (let seat = 1; seat < playerCount; seat += 1) {
      const stream = createRandomStream((seed + seat * 97) >>> 0);
      botStreams.push(stream);
      bots.push(createBot(preset.level, { seat, playerCount, cardsPerPlayer: preset.cards, drawCap: preset.cap }, stream.next));
    }
    void clearOfflineSave();
    setSavedGame(null);
    setNotice('Practice game · saved on this device · no reward');
    setSession({ state, events: [], bots, preset, seed, engineStream, botStreams, actionLog: [], startedAt: Date.now() });
  };

  const resume = (): void => {
    if (!savedGame) return;
    try {
      setSession(restoreSession(savedGame));
      setSavedGame(null);
      setNotice('Resumed practice game · no reward');
    } catch {
      void clearOfflineSave();
      setSavedGame(null);
      setNotice('Saved game could not be resumed. Start a new practice game.');
    }
  };

  const exitOffline = (): void => {
    const current = sessionRef.current;
    if (current && current.state.phase === 'PLAYING') void persist(current).finally(onExit);
    else onExit();
  };

  const returnToSetup = (): void => {
    const current = sessionRef.current;
    if (!current) return;
    void persist(current).finally(() => {
      setSession(null);
      setShowSavedGame(false);
    });
  };

  const applyHuman = (action: { type: 'PLAY'; items: PlayItem[] } | { type: 'DRAW' } | { type: 'CALL_KADI' }): Promise<boolean> => {
    const current = sessionRef.current;
    if (!current || current.state.current !== 0 || current.state.phase !== 'PLAYING') return Promise.resolve(false);
    const engineAction: Action = action.type === 'PLAY' ? { type: 'PLAY', seat: 0, items: action.items } : action.type === 'DRAW' ? { type: 'DRAW', seat: 0 } : { type: 'CALL_KADI', seat: 0 };
    const result = applyAction(current.state, engineAction, 0, current.engineStream.next);
    if (!result.ok) { setNotice(`Practice · ${result.error.replaceAll('_', ' ').toLowerCase()}`); return Promise.resolve(false); }
    const next = { ...current, state: result.state, events: result.events, actionLog: [...current.actionLog, engineAction] };
    sessionRef.current = next;
    setNotice(result.state.phase === 'FINISHED' ? result.state.winnerSeat === 0 ? 'Practice win · no reward' : 'Practice complete · no reward' : 'Practice game · saving progress');
    setSession(next);
    return Promise.resolve(true);
  };

  useEffect(() => {
    const current = session;
    if (!current || current.state.phase !== 'PLAYING' || current.state.current === 0) return;
    const timer = setTimeout(() => {
      let live = sessionRef.current;
      if (!live || live.state.phase !== 'PLAYING' || live.state.current === 0) return;
      const seat = live.state.current;
      const bot = live.bots[seat];
      if (!bot) return;
      if (live.state.kadiWindow) {
        const caller = live.state.kadiWindow.callerSeat;
        const callerBot = live.bots[caller];
        if (callerBot?.wantsKadi(viewFor(live.state, caller))) {
          const action: Action = { type: 'CALL_KADI', seat: caller };
          const called = applyAction(live.state, action, 0, live.engineStream.next);
          if (called.ok) {
            callerBot.observe({ kind: 'KADI', seat: caller });
            live = { ...live, state: called.state, events: called.events, actionLog: [...live.actionLog, action] };
          }
        }
      }
      const decision = bot.decide(viewFor(live.state, seat), legalCardIds(live.state, seat));
      if (decision.type === 'STUCK') { setNotice('Practice stopped · no legal engine action'); return; }
      let action: Action = decision.type === 'DRAW' ? { type: 'DRAW', seat } : decision.type === 'FORFEIT_PENALTY' ? { type: 'FORFEIT_PENALTY', seat } : { type: 'PLAY', seat, items: decision.items };
      let result = applyAction(live.state, action, 0, live.engineStream.next);
      if (!result.ok && decision.type === 'PLAY') {
        for (let count = decision.items.length - 1; count >= 1 && !result.ok; count -= 1) {
          action = { type: 'PLAY', seat, items: decision.items.slice(0, count) };
          result = applyAction(live.state, action, 0, live.engineStream.next);
        }
      }
      if (!result.ok) { setNotice('Practice stopped · no legal engine action'); return; }
      const next = { ...live, state: result.state, events: result.events, actionLog: [...live.actionLog, action] };
      sessionRef.current = next;
      setSession(next);
    }, BOT_TURN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [session]);

  if (loadingSave) return <AppFrame><ScreenBackground theme={theme} style={styles.background}><View style={styles.loading}><Text style={styles.copy}>Checking this device for a saved game…</Text></View></ScreenBackground></AppFrame>;
  if (!session || !room) return <AppFrame><ScreenBackground theme={theme} style={styles.background}>
    <ScrollView contentContainerStyle={styles.setup} keyboardShouldPersistTaps="handled">
      <ScreenHeader title={showSavedGame ? 'Saved practice' : 'Offline practice'} onBack={showSavedGame ? () => setShowSavedGame(false) : exitOffline} theme={theme} />
      <Text style={styles.kicker}>PLAY ANYTIME</Text>
      <Text style={styles.title}>{showSavedGame ? 'Continue where you left off' : 'Choose your table'}</Text>
      <Text style={styles.setupCopy}>{showSavedGame ? 'Your saved game stays on this device.' : 'Practice progress stays on this device and can be resumed later. These games do not earn coins.'}</Text>
      {showSavedGame && savedGame ? <View style={styles.section}>
        <Text style={styles.sectionTitle}>Saved {savedGame.level.toLowerCase()} game</Text>
        <Text style={styles.copy}>{savedGame.botCount} {savedGame.botCount === 1 ? 'bot' : 'bots'} · {savedGame.actionLog.length} actions played · saved {new Date(savedGame.savedAt).toLocaleString()}</Text>
        <PrimaryButton label="Resume game" onPress={resume}>Resume game</PrimaryButton>
        <OutlineButton label="Delete saved game" onPress={() => { void clearOfflineSave(); setSavedGame(null); setShowSavedGame(false); setNotice('Saved game deleted.'); }}>Delete saved game</OutlineButton>
      </View> : null}
      {!showSavedGame ? <>
        {savedGame ? <OutlineButton label="Open saved practice" onPress={() => setShowSavedGame(true)}>Open saved practice</OutlineButton> : null}
        <Text style={styles.kicker}>START A NEW PRACTICE GAME</Text>
        {PRESETS.map((preset) => <View key={preset.level} style={styles.preset}>
          <View style={styles.presetHeading}><Text style={styles.presetTitle}>{preset.title}</Text><Text style={styles.level}>{preset.level}</Text></View>
          <Text style={styles.copy}>{preset.bots} {preset.bots === 1 ? 'bot' : 'bots'} · {preset.cards} cards dealt · potential award {preset.reward} (server verification required)</Text>
          <PrimaryButton label={`Start ${preset.title} practice, no reward`} onPress={() => start(preset)}>Start practice · no reward</PrimaryButton>
        </View>)}
      </> : null}
      <Text accessibilityLiveRegion="polite" style={styles.foot}>{notice}</Text>
    </ScrollView>
  </ScreenBackground></AppFrame>;

  const view = viewFor(session.state, 0);
  const game: GameStatePayload = { ...view, legalCardIds: session.state.current === 0 ? legalCardIds(session.state, 0) : [] };
  return <AppFrame><ScreenBackground theme={theme} style={styles.gameRoot}>
    <View style={styles.practiceTag}><Text numberOfLines={2} style={styles.practiceText}>{notice}</Text><Pressable accessibilityRole="button" accessibilityLabel="Back to practice" onPress={returnToSetup} style={styles.exitButton}><Text style={styles.exit}>‹  Back to practice</Text></Pressable></View>
    <GameTable game={game} room={room} userId="offline-human" events={session.events} connected busy={false} error={null} offline onLeave={returnToSetup} theme={theme} balance={balance}
      onPlay={(items) => applyHuman({ type: 'PLAY', items })} onDraw={() => applyHuman({ type: 'DRAW' })} onKadi={() => applyHuman({ type: 'CALL_KADI' })} />
    {session.state.phase === 'FINISHED' ? <View style={styles.gameOver}><Text style={styles.sectionTitle}>{session.state.winnerSeat === 0 ? 'You win · practice' : 'Practice complete'}</Text><Text style={styles.copy}>No coins are credited in this demo.</Text><PrimaryButton label="Choose another game" onPress={() => { setSession(null); setNotice('Practice complete.'); }}>Choose another game</PrimaryButton></View> : null}
  </ScreenBackground></AppFrame>;
}

const sp = designTokens.spacing, d = designTokens.dimensions, ty = designTokens.typography, b = designTokens.border, r = designTokens.radius;
const colors = themeTokens.casino;
const styles = StyleSheet.create({
  background: { paddingHorizontal: d.screenGutter, paddingTop: sp.large, paddingBottom: sp.medium },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: d.panelGutter + sp.large, backgroundColor: designTokens.colors.panel, borderColor: colors.accent, borderWidth: b.standard, borderRadius: r.panel },
  setup: { flexGrow: 1, width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', paddingBottom: sp.xlarge, gap: sp.large },
  kicker: { color: colors.accentLight, fontSize: ty.size.caption, fontFamily: ty.family.heading, fontWeight: ty.weight.black, letterSpacing: ty.tracking.label, marginTop: sp.xsmall },
  title: { color: colors.foreground, fontFamily: ty.family.display, fontSize: ty.size.title, lineHeight: ty.lineHeight.title, fontWeight: ty.weight.black },
  copy: { color: colors.primaryText, fontFamily: ty.family.body, lineHeight: ty.lineHeight.body, fontSize: ty.size.body },
  setupCopy: { color: colors.mutedText, fontFamily: ty.family.body, lineHeight: ty.lineHeight.body, fontSize: ty.size.body },
  section: { gap: sp.medium, borderWidth: b.standard, borderColor: colors.accent, borderRadius: r.panel, backgroundColor: designTokens.colors.panel, padding: sp.large },
  sectionTitle: { color: colors.accent, fontFamily: ty.family.display, fontSize: ty.size.section, fontWeight: ty.weight.black },
  preset: { gap: sp.medium, borderWidth: b.standard, borderColor: colors.accent, borderRadius: r.medium, backgroundColor: designTokens.colors.panel, padding: sp.medium, ...designTokens.shadow.panel },
  presetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.medium },
  presetTitle: { color: colors.foreground, fontFamily: ty.family.heading, fontSize: ty.size.section, fontWeight: ty.weight.black },
  level: { color: colors.accentLight, fontFamily: ty.family.heading, fontSize: ty.size.caption, fontWeight: ty.weight.extraBold, letterSpacing: ty.tracking.compact },
  foot: { minHeight: ty.lineHeight.body, color: colors.primaryText, fontFamily: ty.family.body, fontSize: ty.size.small },
  gameRoot: { flex: 1, paddingHorizontal: sp.none, paddingTop: sp.none, paddingBottom: sp.none },
  practiceTag: { minHeight: d.header, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.small, paddingHorizontal: sp.medium, borderBottomWidth: b.raised, borderBottomColor: colors.border, backgroundColor: colors.background },
  practiceText: { flex: 1, color: colors.accentLight, fontFamily: ty.family.heading, fontSize: ty.size.small, fontWeight: ty.weight.extraBold },
  exitButton: { minHeight: d.touchTarget, justifyContent: 'center', paddingHorizontal: sp.small },
  exit: { color: colors.foreground, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold },
  gameOver: { position: 'absolute', left: sp.large, right: sp.large, top: '35%', padding: sp.xlarge, gap: sp.medium, backgroundColor: designTokens.colors.panel, borderWidth: b.standard, borderColor: colors.accent, borderRadius: r.panel, ...designTokens.shadow.panel },
});
