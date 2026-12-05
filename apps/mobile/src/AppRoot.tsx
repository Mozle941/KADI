import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { PlayItem } from '@street/engine';
import { ApiError, StreetApi, type MeResponse } from './api';
import { DevTokenAuth, handleSocketAuthError } from './auth';
import { errorMessage } from './logic/errors';
import { createStreetSocket, type StreetSocket } from './socket';
import type { AckError, AckResult, GameOverPayload, RoomConfig } from './protocol';
import { useStreetStore } from './state/store';
import { GameOverModal } from './components/GameOverModal';
import { GameTable } from './components/GameTable';
import { HomeScreen, ProfileScreen, RoomLobbyScreen, SignInScreen } from './components/FlowScreens';
import { OfflinePlay } from './offline/OfflinePlay';
import { AppFrame, designTokens, type ThemeKey } from './components/design';

const API_URL = process.env.EXPO_PUBLIC_API_URL;
const auth = new DevTokenAuth();

function getErrorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNSPECIFIED_RULE';
}
function allowedProfileMessage(error: unknown): string | null {
  if (error instanceof ApiError && (error.code === 'INVALID_PAYLOAD' || error.code === 'RATE_LIMITED')) return error.serverMessage;
  return null;
}
function isUnsupportedGameOver(payload: GameOverPayload): boolean {
  return payload.winnerUserId === null || payload.settlement === 'REFUNDED';
}

function AppContents() {
  const [hasToken, setHasToken] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [theme, setTheme] = useState<ThemeKey>('casino');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [foreground, setForeground] = useState(true);
  const socketRef = useRef<StreetSocket | null>(null);
  const inFlight = useRef(false);
  const room = useStreetStore((state) => state.room);
  const game = useStreetStore((state) => state.game);
  const events = useStreetStore((state) => state.events);
  const gameOver = useStreetStore((state) => state.gameOver);
  const connected = useStreetStore((state) => state.connected);
  const currentError = useStreetStore((state) => state.error);
  const balanceValue = useStreetStore((state) => state.balance);
  const dispatch = useStreetStore((state) => state.dispatch);
  const api = useMemo(() => API_URL ? new StreetApi(API_URL, auth) : null, []);

  useEffect(() => auth.onChange((token) => {
    const active = token !== null;
    setHasToken(active);
    if (!active) {
      setDemoMode(false);
      setMe(null);
      setEditingProfile(false);
      setProfileError(null);
      dispatch({ type: 'reset' });
    }
  }), [dispatch]);

  useEffect(() => {
    if (!hasToken || !api || demoMode) return;
    let cancelled = false;
    void api.getMe().then((profile) => {
      if (cancelled) return;
      setMe(profile);
      dispatch({ type: 'profile:load', profile: { userId: profile.userId, displayName: profile.displayName } });
      dispatch({ type: 'wallet:balance', balance: profile.balance });
    }).catch((error: unknown) => {
      if (cancelled) return;
      const code = getErrorCode(error);
      if (code !== 'UNAUTHENTICATED') dispatch({ type: 'error', error: { code, message: errorMessage(code) } });
    });
    return () => { cancelled = true; };
  }, [hasToken, demoMode, api, dispatch]);

  const reportAckError = (error: AckError): void => {
    if (error.code === 'UNAUTHENTICATED') void auth.signOut();
    if (error.code === 'PROFILE_INCOMPLETE') {
      setMe((current) => current ? { ...current, displayName: null } : current);
      setEditingProfile(true);
    }
    let message = errorMessage(error.code);
    if (error.code === 'INSUFFICIENT_FUNDS' && error.userIds) {
      const names = error.userIds.map((userId) => room?.members.find((member) => member.userId === userId)?.displayName ?? userId);
      if (names.length > 0) message = `These players need more coins: ${names.join(', ')}.`;
    }
    dispatch({ type: 'error', error: { code: error.code, message } });
  };

  useEffect(() => {
    if (!hasToken || !API_URL) return;
    const socket = createStreetSocket(API_URL, auth);
    socketRef.current = socket;
    socket.on('connect', () => {
      dispatch({ type: 'connectivity', connected: true });
      socket.emit('wallet:get', (result) => {
        if (result.ok && result.data) dispatch({ type: 'wallet:balance', balance: result.data.balance });
        else if (!result.ok) reportAckError(result.error);
      });
    });
    socket.on('disconnect', () => dispatch({ type: 'connectivity', connected: false }));
    socket.on('connect_error', (error) => {
      dispatch({ type: 'connectivity', connected: false });
      handleSocketAuthError(error.message, auth);
    });
    socket.on('room:state', (payload) => dispatch({ type: 'room:state', room: payload }));
    socket.on('room:sync:error', (payload) => dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: payload.message } }));
    socket.on('game:state', (payload) => dispatch({ type: 'game:state', game: payload }));
    socket.on('game:events', (payload) => dispatch({ type: 'game:events', events: payload }));
    socket.on('wallet:balance', (payload) => dispatch({ type: 'wallet:balance', balance: payload.balance }));
    socket.on('game:over', (payload) => {
      if (isUnsupportedGameOver(payload)) {
        dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: errorMessage('UNSPECIFIED_RULE') } });
        return;
      }
      dispatch({ type: 'game:over', data: payload });
    });
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [hasToken, dispatch]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      setForeground(active);
      const socket = socketRef.current;
      if (active && hasToken && socket && !socket.connected) socket.connect();
    });
    return () => listener.remove();
  }, [hasToken]);

  const sendAck = async <T,>(execute: (callback: (result: AckResult<T>) => void) => void): Promise<T | null> => {
    const socket = socketRef.current;
    if (inFlight.current) return null;
    if (!socket || !socket.connected) {
      dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: 'Reconnecting. Try again when online.' } });
      return null;
    }
    inFlight.current = true;
    setBusy(true);
    dispatch({ type: 'error', error: null });
    try {
      const result = await new Promise<AckResult<T>>((resolve) => execute(resolve));
      if (!result.ok) {
        reportAckError(result.error);
        return null;
      }
      return result.data ?? null;
    } catch {
      dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: errorMessage('UNSPECIFIED_RULE') } });
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const sendAction = async (execute: (callback: (result: AckResult) => void) => void): Promise<boolean> => {
    const socket = socketRef.current;
    if (inFlight.current) return false;
    if (!socket || !socket.connected) {
      dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: 'Reconnecting. Try again when online.' } });
      return false;
    }
    inFlight.current = true;
    setBusy(true);
    dispatch({ type: 'error', error: null });
    try {
      const result = await new Promise<AckResult>((resolve) => execute(resolve));
      if (!result.ok) { reportAckError(result.error); return false; }
      return true;
    } catch {
      dispatch({ type: 'error', error: { code: 'UNSPECIFIED_RULE', message: errorMessage('UNSPECIFIED_RULE') } });
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const createRoom = async (config: RoomConfig): Promise<void> => {
    await sendAck<{ code: string }>((callback) => socketRef.current!.emit('room:create', config, callback));
  };
  const joinRoom = async (code: string): Promise<void> => {
    const info = await sendAck<{ code: string; config: RoomConfig; memberCount: number }>((callback) => socketRef.current!.emit('room:info', { code }, callback));
    if (!info) return;
    await sendAck<{ roomId: string }>((callback) => socketRef.current!.emit('room:join', { code }, callback));
  };
  const startGame = (): Promise<boolean> => sendAction((callback) => socketRef.current!.emit('room:start', callback));
  const leaveRoom = async (): Promise<void> => {
    const left = await sendAction((callback) => socketRef.current!.emit('room:leave', callback));
    if (left) dispatch({ type: 'reconnect', serverState: { room: null, game: null } });
  };
  const onPlay = (items: PlayItem[]): Promise<boolean> => sendAction((callback) => socketRef.current!.emit('game:play', { items }, callback));
  const onDraw = (): Promise<boolean> => sendAction((callback) => socketRef.current!.emit('game:draw', callback));
  const onKadi = (): Promise<boolean> => sendAction((callback) => socketRef.current!.emit('game:kadi', callback));

  const saveProfile = async (displayName: string): Promise<void> => {
    if (demoMode) {
      setBusy(true);
      setProfileError(null);
      const updated = { userId: me?.userId ?? 'demo-1', displayName, balance: me?.balance ?? 1000, activeRoomCode: null };
      setMe(updated);
      dispatch({ type: 'profile:load', profile: { userId: updated.userId, displayName: updated.displayName } });
      setEditingProfile(false);
      setBusy(false);
      return;
    }
    if (!api) return;
    setBusy(true);
    setProfileError(null);
    try {
      await api.patchDisplayName(displayName);
      const updated = await api.getMe();
      setMe(updated);
      dispatch({ type: 'profile:load', profile: { userId: updated.userId, displayName: updated.displayName } });
      dispatch({ type: 'wallet:balance', balance: updated.balance });
      setEditingProfile(false);
    } catch (error) {
      const serverMessage = allowedProfileMessage(error);
      const code = getErrorCode(error);
      setProfileError(serverMessage ?? errorMessage(code));
      if (code === 'UNAUTHENTICATED') void auth.signOut();
    } finally {
      setBusy(false);
    }
  };

  if (offlineMode) return <><OfflinePlay userId={me?.userId ?? 'offline-human'} onExit={() => setOfflineMode(false)} theme={theme} balance={balanceValue ?? me?.balance ?? null} /><StatusBar style="light" /></>;
  if (!hasToken) return <><SignInScreen error={signInError} onPlayOffline={() => setOfflineMode(true)} onSubmit={(token) => {
    setSignInError(null);
    setDemoMode(true);
    const profile: MeResponse = { userId: 'demo-1', displayName: 'Casino', balance: 1000, activeRoomCode: null };
    setMe(profile);
    dispatch({ type: 'profile:load', profile: { userId: profile.userId, displayName: profile.displayName } });
    dispatch({ type: 'wallet:balance', balance: profile.balance });
    auth.setToken(token);
  }} /><StatusBar style="light" /></>;
  if (!me && !currentError) return <View style={styles.loading}><ActivityIndicator color={designTokens.colors.gold} /><Text style={styles.loadingText}>Connecting to Street…</Text></View>;
  if (editingProfile || (me && me.displayName === null)) return <><ProfileScreen initialName={me?.displayName ?? ''} error={profileError ?? currentError?.message ?? null} busy={busy} onSave={(name) => { void saveProfile(name); }} onBack={editingProfile ? () => { setProfileError(null); setEditingProfile(false); } : undefined} /><StatusBar style="light" /></>;
  if (me && room && game) {
    const winnerName = room.members.find((member) => member.userId === gameOver?.winnerUserId)?.displayName ?? 'A player';
    const settlement = gameOver?.settlement === 'DONE' ? 'DONE' : 'PENDING';
    return <>
      <GameTable game={game} room={room} userId={me.userId} events={events} connected={connected && foreground} busy={busy} error={currentError?.message ?? null} theme={theme} balance={balanceValue ?? me.balance}
        onPlay={onPlay} onDraw={onDraw} onKadi={onKadi} onLeave={() => { void leaveRoom(); }} />
      {gameOver ? <GameOverModal visible winnerName={winnerName} pot={gameOver.pot} settlement={settlement} balance={balanceValue ?? me.balance} isWinner={gameOver.winnerUserId === me.userId} isHost={room.hostId === me.userId} theme={theme} onPlayAgain={() => { void startGame(); }} onLeave={() => { void leaveRoom(); }} /> : null}
      <StatusBar style="light" />
    </>;
  }
  if (me && room) return <><RoomLobbyScreen room={room} userId={me.userId} error={currentError?.message ?? null} busy={busy} theme={theme} onStart={() => { void startGame(); }} onLeave={() => { void leaveRoom(); }} /><StatusBar style="light" /></>;
  if (me?.activeRoomCode) return <View style={styles.loading}>{currentError ? <><Text accessibilityRole="alert" style={styles.loadingText}>{currentError.message}</Text><Pressable accessibilityRole="button" onPress={() => { socketRef.current?.disconnect(); socketRef.current?.connect(); }}><Text style={styles.signOut}>Retry room sync</Text></Pressable></> : <><ActivityIndicator color={designTokens.colors.gold} /><Text style={styles.loadingText}>Rejoining room {me.activeRoomCode}…</Text></>}</View>;
  if (me) return <>
    <HomeScreen profile={me} balance={balanceValue ?? me.balance} error={currentError?.message ?? null} busy={busy} theme={theme} onThemeChange={setTheme} onOpenProfile={() => { setProfileError(null); setEditingProfile(true); }} onCreate={(config, selectedTheme) => { setTheme(selectedTheme); void createRoom(config); }} onJoin={(code) => { void joinRoom(code); }} onPlayOffline={() => setOfflineMode(true)} />
    <StatusBar style="light" />
  </>;
  return <View style={styles.loading}><Text style={styles.loadingText}>{currentError?.message ?? 'Something went wrong. Try again.'}</Text><Text onPress={() => void auth.signOut()} style={styles.signOut}>Return to sign-in</Text></View>;
}

export default function AppRoot(): React.JSX.Element {
  return <AppFrame><AppContents /></AppFrame>;
}

const styles = StyleSheet.create({
  fatal: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: designTokens.colors.menuBackground, gap: 10 }, fatalTitle: { color: designTokens.colors.white, fontSize: designTokens.typography.size.section, fontWeight: designTokens.typography.weight.black }, fatalText: { color: designTokens.colors.iceFelt, textAlign: 'center' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: designTokens.colors.menuBackground }, loadingText: { color: designTokens.colors.white }, signOut: { color: designTokens.colors.gold, padding: 14 },
});
