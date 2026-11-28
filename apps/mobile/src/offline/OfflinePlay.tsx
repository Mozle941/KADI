import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { applyAction, createGame, legalCardIds, viewFor, type Action, type Event, type GameState, type PlayItem } from '@street/engine';
import { createBot, type Bot, type Level } from '@street/bots';
import { GameTable } from '../components/GameTable';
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

export function OfflinePlay({ userId, onExit }: { userId: string; onExit: () => void }) {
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

  if (loadingSave) return <View style={styles.setup}><Text style={styles.copy}>Checking this device for a saved game…</Text></View>;
  if (!session || !room) return <ScrollView contentContainerStyle={styles.setup}>
    <Pressable onPress={showSavedGame ? () => setShowSavedGame(false) : exitOffline}><Text style={styles.back}>‹  Back</Text></Pressable>
    <Text style={styles.kicker}>OFFLINE · PLAY ANYTIME</Text><Text style={styles.title}>{showSavedGame ? 'Saved practice' : 'Choose your table'}</Text>
    <Text style={styles.setupCopy}>{showSavedGame ? 'Your saved game stays on this device.' : 'Practice progress stays on this device and can be resumed later. These games do not earn coins.'}</Text>
    {showSavedGame && savedGame ? <View style={styles.card}>
      <Text style={styles.cardTitle}>Saved {savedGame.level.toLowerCase()} game</Text>
      <Text style={styles.copy}>{savedGame.botCount} {savedGame.botCount === 1 ? 'bot' : 'bots'} · {savedGame.actionLog.length} actions played · saved {new Date(savedGame.savedAt).toLocaleString()}</Text>
      <Pressable accessibilityRole="button" onPress={resume} style={styles.button}><Text style={styles.buttonText}>Resume game</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => { void clearOfflineSave(); setSavedGame(null); setShowSavedGame(false); setNotice('Saved game deleted.'); }} style={styles.secondaryButton}><Text style={styles.secondaryText}>Delete saved game</Text></Pressable>
    </View> : null}
    {!showSavedGame ? <>
    {savedGame ? <Pressable accessibilityRole="button" onPress={() => setShowSavedGame(true)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Open saved practice</Text></Pressable> : null}
    <Text style={styles.kicker}>START A NEW PRACTICE GAME</Text>
    {PRESETS.map((preset) => <View key={preset.level} style={styles.card}>
      <Text style={styles.cardTitle}>{preset.title}</Text><Text style={styles.copy}>{preset.bots} {preset.bots === 1 ? 'bot' : 'bots'} · {preset.cards} cards dealt · potential award {preset.reward} (server verification required)</Text>
      <Pressable accessibilityRole="button" onPress={() => start(preset)} style={styles.button}><Text style={styles.buttonText}>Start practice · no reward</Text></Pressable>
    </View>)}
    </> : null}
    <Text style={styles.foot}>{notice}</Text>
  </ScrollView>;

  const view = viewFor(session.state, 0);
  const game: GameStatePayload = { ...view, legalCardIds: session.state.current === 0 ? legalCardIds(session.state, 0) : [] };
  return <View style={styles.gameRoot}>
    <View style={styles.practiceTag}><Text style={styles.practiceText}>{notice}</Text><Pressable accessibilityRole="button" accessibilityLabel="Back to practice" onPress={returnToSetup}><Text style={styles.exit}>‹ Back</Text></Pressable></View>
    <GameTable game={game} room={room} userId="offline-human" events={session.events} connected busy={false} error={null} offline onLeave={returnToSetup}
      onPlay={(items) => applyHuman({ type: 'PLAY', items })} onDraw={() => applyHuman({ type: 'DRAW' })} onKadi={() => applyHuman({ type: 'CALL_KADI' })} />
    {session.state.phase === 'FINISHED' ? <View style={styles.gameOver}><Text style={styles.cardTitle}>{session.state.winnerSeat === 0 ? 'You win · practice' : 'Practice complete'}</Text><Text style={styles.copy}>No coins are credited in this demo.</Text><Pressable accessibilityRole="button" style={styles.button} onPress={() => { setSession(null); setNotice('Practice complete.'); }}><Text style={styles.buttonText}>Choose another game</Text></Pressable></View> : null}
  </View>;
}

const styles = StyleSheet.create({
  setup: { flexGrow: 1, backgroundColor: '#240826', paddingTop: 54, paddingHorizontal: 22, paddingBottom: 28, gap: 14, justifyContent: 'center' },
  back: { color: '#ffd66b', fontWeight: '800', paddingVertical: 8 },
  kicker: { color: '#ffd66b', fontSize: 11, fontWeight: '900', letterSpacing: 2, marginTop: 18 },
  title: { color: '#ffd66b', fontFamily: 'Georgia', fontSize: 30, fontWeight: '900' },
  copy: { color: '#5d4758', lineHeight: 21 },
  setupCopy: { color: '#e2c9df', lineHeight: 21 },
  card: { backgroundColor: '#f6ecd6', borderRadius: 18, borderWidth: 1, borderColor: '#e5d1ad', padding: 17, gap: 12, elevation: 4 },
  cardTitle: { color: '#2b1430', fontFamily: 'Georgia', fontSize: 19, fontWeight: '900' },
  button: { minHeight: 54, borderRadius: 16, borderBottomWidth: 4, borderBottomColor: '#8a4a10', backgroundColor: '#ffd66b', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonText: { color: '#2b1430', fontWeight: '900' },
  secondaryButton: { minHeight: 48, borderRadius: 14, backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#c9a9c6', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondaryText: { color: '#f6ecd6', fontWeight: '800' },
  foot: { color: '#d2b7d0', fontSize: 12 },
  gameRoot: { flex: 1, backgroundColor: '#240826' },
  practiceTag: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, backgroundColor: '#351039' },
  practiceText: { color: '#f0d38b', fontSize: 11, fontWeight: '800' },
  exit: { color: '#f6ecd6', fontWeight: '800', padding: 8 },
  gameOver: { position: 'absolute', left: 18, right: 18, top: '35%', padding: 22, gap: 12, backgroundColor: '#fff0d2', borderWidth: 1, borderColor: '#f4d9a5', borderRadius: 18 },
});
