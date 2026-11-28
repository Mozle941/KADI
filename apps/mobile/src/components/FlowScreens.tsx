import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { Card } from '@street/engine';
import type { MeResponse } from '../api';
import type { RoomConfig, RoomState } from '../protocol';
import { areUiSoundsEnabled, playUiSound, setUiSoundsEnabled } from '../lib/uiSound';
import { CardFace } from './CardTile';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SUITS = ['H', 'D', 'S', 'C'] as const;
const GOLD = '#f0d38b';
const heroAce: Card = { id: 'welcome-ace-spades', rank: 'A', suit: 'S', color: 'B' };
const heroKing: Card = { id: 'welcome-king-hearts', rank: 'K', suit: 'H', color: 'R' };
const heroJoker: Card = { id: 'welcome-red-joker', rank: 'JOKER', suit: null, color: 'R' };

type ButtonProps = { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean };
function Button({ title, onPress, disabled = false, secondary = false }: ButtonProps) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { playUiSound('action'); onPress(); }} style={({ pressed }) => [styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && styles.buttonPressed]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}
function Field(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput {...props} placeholderTextColor="#b28f86" style={[styles.input, props.style]} />;
}
function Brand({ caption = 'STREET CARDS' }: { caption?: string }) {
  return <View style={styles.brandRow}><View><Text style={styles.brand}>NIKO KADI</Text><Text style={styles.brandCaption}>{caption}</Text></View><View style={styles.brandMark}><Text style={styles.brandMarkText}>♠</Text></View></View>;
}

/** Demo-only email flow. It intentionally does not claim to create accounts or send email. */
export function SignInScreen({ onSubmit, onPlayOffline, error }: { onSubmit: (token: string) => void; onPlayOffline?: () => void; error: string | null }) {
  const [mode, setMode] = useState<'welcome' | 'signin' | 'signup' | 'verify' | 'reset' | 'resetSent'>('welcome');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [localError, setLocalError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const validEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const go = (next: typeof mode): void => { setLocalError(''); setMode(next); };
  const submitSignIn = (): void => {
    if (!validEmail(email) || password.length < 6) { setLocalError('Enter a valid email and a password with at least 6 characters.'); return; }
    onSubmit('preview');
  };
  const submitSignUp = (): void => {
    if (username.trim().length < 3 || username.trim().length > 20) { setLocalError('Choose a username with 3–20 characters.'); return; }
    if (!validEmail(email)) { setLocalError('Enter a valid email address.'); return; }
    if (password.length < 8) { setLocalError('Use a password with at least 8 characters.'); return; }
    setLocalError(''); setMode('verify');
  };
  const verify = (): void => {
    if (code !== '123456') { setLocalError('That code did not match. Use 123456 for this demo.'); return; }
    onSubmit('preview');
  };
  const submitReset = (): void => {
    if (!validEmail(email)) { setLocalError('Enter a valid email address.'); return; }
    setLocalError(''); setMode('resetSent');
  };
  const back = (): void => { setLocalError(''); setMode(mode === 'verify' ? 'signup' : mode === 'resetSent' ? 'reset' : 'welcome'); };
  return <ScrollView contentContainerStyle={styles.authScreen} keyboardShouldPersistTaps="handled">
    <Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♠</Text>
    <Brand caption="STREET CARDS FOR UP TO 7 FRIENDS" />
    {mode === 'welcome' ? <View style={styles.authPanel}>
      <View style={styles.heroCards}><CardFace card={heroAce} style={styles.heroAce} /><CardFace card={heroKing} style={styles.heroKing} /><CardFace card={heroJoker} style={styles.heroJoker} /></View>
      <Text style={styles.heading}>A table is waiting.</Text><Text style={styles.helper}>Play Niko Kadi with friends. Build a table, call the card, take the pot.</Text>
      <Button title="Explore demo · no account needed" onPress={() => onSubmit('preview')} /><Button title="Play offline · no connection needed" secondary onPress={() => onPlayOffline?.()} /><Button title="Join the table" secondary onPress={() => go('signup')} /><Button title="Welcome back · Sign in" secondary onPress={() => go('signin')} />
      <Text style={styles.legal}>By playing you accept the Terms and Privacy Policy.</Text>
      <Text style={styles.demoNote}>Preview mode · no real account or email is created</Text>
    </View> : null}
    {mode === 'signin' ? <View style={styles.authPanel}>
      <Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><Text style={styles.heading}>Welcome back</Text><Text style={styles.helper}>Sign in to rejoin your tables.</Text>
      <Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
      <Text style={styles.fieldLabel}>PASSWORD</Text><Field accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} placeholder="Your password" />
      <Pressable onPress={() => setShowPassword((value) => !value)}><Text style={styles.inlineLink}>{showPassword ? 'Hide password' : 'Show password'}</Text></Pressable>
      <Pressable onPress={() => go('reset')}><Text style={styles.inlineLink}>Forgot password?</Text></Pressable>
      {localError || error ? <Text accessibilityRole="alert" style={styles.error}>{localError || error}</Text> : null}
      <Button title="Sign in" onPress={submitSignIn} /><Text style={styles.helperCenter}>New here? <Text style={styles.inlineLink} onPress={() => go('signup')}>Create account</Text></Text>
      <Text style={styles.demoNote}>Demo sign-in accepts any valid email and password.</Text>
    </View> : null}
    {mode === 'signup' ? <View style={styles.authPanel}>
      <Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><Text style={styles.heading}>Join the table</Text><Text style={styles.helper}>Pick a name your friends will recognise.</Text>
      <Text style={styles.fieldLabel}>USERNAME</Text><Field accessibilityLabel="Username" value={username} onChangeText={setUsername} autoCapitalize="words" placeholder="Your table name" maxLength={20} />
      <Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />
      <Text style={styles.fieldLabel}>PASSWORD</Text><Field accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} placeholder="At least 8 characters" />
      {localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Button title="Create account" onPress={submitSignUp} />
      <Text style={styles.helperCenter}>Already playing? <Text style={styles.inlineLink} onPress={() => go('signin')}>Sign in</Text></Text><Text style={styles.demoNote}>Demo flow only; no account or email is created.</Text>
    </View> : null}
    {mode === 'verify' ? <View style={styles.authPanel}>
      <Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><Text style={styles.suitMark}>♦</Text><Text style={styles.heading}>Check your email</Text><Text style={styles.helper}>We sent a 6-digit code to {email}. Enter it to finish signing up.</Text>
      <Field accessibilityLabel="Verification code" value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" style={styles.codeInput} />
      {localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Text style={styles.demoNote}>Preview verification code: 123456</Text><Button title="Verify email" onPress={verify} /><Pressable onPress={() => { setCode(''); setLocalError('A new demo code is 123456.'); }}><Text style={styles.inlineLink}>Resend code</Text></Pressable>
    </View> : null}
    {mode === 'reset' || mode === 'resetSent' ? <View style={styles.authPanel}>
      <Pressable onPress={back}><Text style={styles.backLink}>‹  Back to sign in</Text></Pressable><Text style={styles.suitMark}>♥</Text><Text style={styles.heading}>{mode === 'reset' ? 'Reset password' : 'Check your inbox'}</Text>
      <Text style={styles.helper}>{mode === 'reset' ? 'Enter your email and we’ll send a link to set a new password.' : `If ${email} is registered, a reset link would be sent. This preview does not send email.`}</Text>
      {mode === 'reset' ? <><Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />{localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Button title="Send reset link" onPress={submitReset} /></> : <Button title="Back to sign in" onPress={() => go('signin')} />}
    </View> : null}
  </ScrollView>;
}

export function ProfileScreen({ initialName = '', error, busy, onSave }: { initialName?: string; error: string | null; busy: boolean; onSave: (name: string) => void }) {
  const [name, setName] = useState(initialName);
  const [localError, setLocalError] = useState<string | null>(null);
  const save = (): void => { const trimmed = name.trim(); if (trimmed.length < 3 || trimmed.length > 20) { setLocalError('Use a name with 3 to 20 characters.'); return; } setLocalError(null); onSave(trimmed); };
  return <ScrollView contentContainerStyle={styles.authScreen} keyboardShouldPersistTaps="handled"><Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♥</Text><Brand caption="YOUR STREET IDENTITY" /><View style={styles.panel}><Text style={styles.heading}>Your profile</Text><Text style={styles.helper}>Choose the name other players will see.</Text><Field accessibilityLabel="Display name" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" />{localError || error ? <Text accessibilityRole="alert" style={styles.error}>{localError ?? error}</Text> : null}<Button title="Save profile" disabled={busy} onPress={save} /></View></ScrollView>;
}

type HomeProps = { profile: MeResponse; balance: number; error: string | null; busy: boolean; onOpenProfile: () => void; onCreate: (config: RoomConfig) => void; onJoin: (code: string) => void; onPlayOffline?: () => void };
const tables = [
  { name: 'Cell Block 7', venue: 'Prison', players: 4, cards: 4, cap: 10, buyIn: 200, code: 'CB7R42' },
  { name: 'High Rollers', venue: 'Casino', players: 3, cards: 3, cap: 8, buyIn: 500, code: 'HR6789' },
  { name: 'Camp Alpha', venue: 'Military camp', players: 5, cards: 5, cap: 10, buyIn: 1000, code: 'CA4M72' },
  { name: 'Ngong Stables', venue: 'Horse stables', players: 4, cards: 4, cap: 8, buyIn: 200, code: 'NS5B24' },
];
const coinPacks = [{ coins: 500, bonus: 'No bonus', price: 'KES 50' }, { coins: 1200, bonus: '+10% bonus', price: 'KES 100' }, { coins: 3000, bonus: '+20% bonus', price: 'KES 250' }, { coins: 8000, bonus: '+30% bonus', price: 'KES 600' }];
export function HomeScreen({ profile, balance, error, busy, onOpenProfile, onCreate, onJoin, onPlayOffline }: HomeProps) {
  const [page, setPage] = useState<'tables' | 'coins' | 'settings'>('tables');
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [displayBalance, setDisplayBalance] = useState(balance);
  const [demoMessage, setDemoMessage] = useState('');
  const [toggles, setToggles] = useState(() => ({ music: true, sounds: areUiSoundsEnabled(), vibration: true }));
  const [profileModal, setProfileModal] = useState(false);
  const coinCount = (amount: number): void => { setDisplayBalance((value) => value + amount); setDemoMessage('Preview only · simulated coins added; no payment was taken.'); };
  const toggle = (key: keyof typeof toggles): void => { const next = !toggles[key]; if (key === 'sounds') setUiSoundsEnabled(next); setToggles((value) => ({ ...value, [key]: !value[key] })); };
  return <View style={styles.appScreen}>
    <Text pointerEvents="none" accessibilityElementsHidden style={styles.homeWatermark}>♥</Text>
    <ScrollView contentContainerStyle={styles.appContent} keyboardShouldPersistTaps="handled">
      <View style={styles.appHeader}><View><Text style={styles.brand}>NIKO KADI</Text><Text style={styles.brandCaption}>STREET CARD TABLES</Text></View><View style={styles.profilePill}><Text style={styles.profileInitial}>{(profile.displayName ?? 'A')[0]?.toUpperCase()}</Text><View><Text style={styles.profileName}>{profile.displayName ?? 'AceOfKibera'}</Text><Text style={styles.profilePoints}>800 points</Text></View></View></View>
      <View style={styles.wallet}><Text style={styles.walletLabel}>YOUR COINS</Text><Text style={styles.balance}>{displayBalance.toLocaleString()} <Text style={styles.coinUnit}>COINS</Text></Text></View>
      {page === 'tables' ? <>
        <View style={styles.sectionHeader}><View><Text style={styles.eyebrow}>PICK YOUR TABLE</Text><Text style={styles.tableHeading}>Tables</Text></View><Pressable accessibilityRole="button" onPress={() => { playUiSound('action'); setShowCreate(true); }} style={({ pressed }) => [styles.smallGold, pressed && styles.buttonPressed]}><Text style={styles.smallGoldText}>＋ New table</Text></Pressable></View>
        {onPlayOffline ? <View style={[styles.tableCard, styles.paperTableCard]}><View style={[styles.tableAccent, styles.practiceAccent]} /><Text style={styles.tableName}>Play offline</Text><Text style={styles.paperDescription}>Practice against bots, even without a live table.</Text><Button title="Choose offline game" secondary onPress={onPlayOffline} /></View> : null}
        {tables.map((table, index) => <View key={table.code} style={[styles.tableCard, styles.paperTableCard]}><View style={[styles.tableAccent, { backgroundColor: ['#e48a47', '#e5bd48', '#9ea66a', '#bd7854'][index] }]} /><View style={styles.tableCardTop}><View style={styles.tableTitleBlock}><Text style={styles.tableName}>{table.name}</Text><View style={styles.tableBadges}><Text style={styles.themeBadge}>{table.venue}</Text><Text style={styles.paperMeta}>{table.cards} cards</Text><Text style={styles.paperMeta}>cap {table.cap}</Text></View></View><Button title="Join" onPress={() => onJoin(table.code)} disabled={busy} /></View><View style={styles.tableFoot}><Text style={styles.paperBuyIn}>buy-in {table.buyIn}</Text><View accessibilityLabel={`${table.players} of ${table.cap} players`} style={styles.seatDots}>{Array.from({ length: table.cap }, (_, seat) => <View key={seat} style={[styles.seatDot, seat < table.players && styles.seatDotFilled]} />)}</View></View></View>)}
        <Button title="Join with code" secondary onPress={() => setShowJoin(true)} disabled={busy} />
      </> : null}
      {page === 'coins' ? <><View style={styles.sectionHeader}><View><Text style={styles.eyebrow}>YOUR WALLET</Text><Text style={styles.heading}>Get coins</Text></View></View><Text style={styles.helper}>Coins pay your buy-in at a table.</Text>{coinPacks.map((pack) => <View key={pack.coins} style={styles.packCard}><View><Text style={styles.packAmount}>{pack.coins.toLocaleString()}</Text><Text style={styles.packBonus}>{pack.bonus}</Text></View><View style={styles.packRight}><Text style={styles.packPrice}>{pack.price}</Text><Pressable accessibilityRole="button" onPress={() => coinCount(pack.coins)} style={styles.packBuy}><Text style={styles.packBuyText}>Preview</Text></Pressable></View></View>)}<Text style={styles.demoNote}>Payments are disabled in this preview. “Preview” only changes the displayed demo balance.</Text>{demoMessage ? <Text style={styles.demoToast}>{demoMessage}</Text> : null}</> : null}
      {page === 'settings' ? <><View style={styles.sectionHeader}><View><Text style={styles.eyebrow}>PREFERENCES</Text><Text style={styles.heading}>Settings</Text></View></View>{(['music', 'sounds', 'vibration'] as const).map((key) => <View key={key} style={styles.settingRow}><Text style={styles.settingName}>{key[0]!.toUpperCase() + key.slice(1)}</Text><Switch value={toggles[key]} onValueChange={() => toggle(key)} trackColor={{ false: '#663541', true: '#bd9347' }} thumbColor="#fff4d5" /></View>)}<Pressable style={styles.settingRow} onPress={onOpenProfile}><Text style={styles.settingName}>Account</Text><Text style={styles.arrow}>›</Text></Pressable><Pressable style={styles.settingRow} onPress={() => setShowTerms(true)}><Text style={styles.settingName}>Privacy policy</Text><Text style={styles.arrow}>›</Text></Pressable><Pressable style={styles.settingRow} onPress={() => setShowTerms(true)}><Text style={styles.settingName}>Terms</Text><Text style={styles.arrow}>›</Text></Pressable><Text style={styles.version}>Niko Kadi v1.0 · Preview</Text></> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <View style={styles.bottomNav}>{(['tables', 'coins', 'settings'] as const).map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: page === item }} onPress={() => { playUiSound('action'); setPage(item); setDemoMessage(''); }} style={({ pressed }) => [styles.navItem, page === item && styles.navSelected, pressed && styles.buttonPressed]}><Text style={[styles.navText, page === item && styles.navTextSelected]}>{item === 'tables' ? '♠  Tables' : item === 'coins' ? '●  Get coins' : '⚙  Settings'}</Text></Pressable>)}</View>
    </ScrollView>
    <CreateRoomModal visible={showCreate} busy={busy} onClose={() => setShowCreate(false)} onSubmit={(config) => { setShowCreate(false); onCreate(config); }} />
    <JoinRoomModal visible={showJoin} busy={busy} onClose={() => setShowJoin(false)} onSubmit={(code) => { setShowJoin(false); onJoin(code); }} />
    <Modal transparent visible={showTerms} animationType="fade" onRequestClose={() => setShowTerms(false)}><View style={styles.backdrop}><View style={styles.modalPanel}><Text style={styles.heading}>Privacy & terms</Text><Text style={styles.helper}>This demo preview stores no account, payment, or gameplay data. Production policies will be added before public release.</Text><Button title="Close" onPress={() => setShowTerms(false)} /></View></View></Modal>
    {profileModal ? <Text>{profileModal}</Text> : null}
  </View>;
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return <View style={styles.stepper}><Text style={styles.stepLabel}>{label}</Text><View style={styles.stepRow}><Button title="−" secondary onPress={() => onChange(Math.max(min, value - 1))} disabled={value <= min} /><Text style={styles.stepValue}>{value}</Text><Button title="+" secondary onPress={() => onChange(Math.min(max, value + 1))} disabled={value >= max} /></View></View>;
}
function CreateRoomModal({ visible, busy, onClose, onSubmit }: { visible: boolean; busy: boolean; onClose: () => void; onSubmit: (config: RoomConfig) => void }) {
  const [maxPlayers, setMaxPlayers] = useState(4); const [cardsPerPlayer, setCardsPerPlayer] = useState(3); const [drawCap, setDrawCap] = useState(5); const [buyIn, setBuyIn] = useState('200'); const [error, setError] = useState<string | null>(null);
  const changeCards = (value: number): void => { setCardsPerPlayer(value); setDrawCap((current) => Math.max(current, value + 1)); };
  const submit = (): void => { const parsedBuyIn = Number(buyIn); if (![maxPlayers, cardsPerPlayer, drawCap, parsedBuyIn].every(Number.isInteger) || maxPlayers < 2 || maxPlayers > 7 || cardsPerPlayer < 3 || cardsPerPlayer > 5 || drawCap <= cardsPerPlayer || drawCap > 10 || parsedBuyIn < 200) { setError('Draw cap must be higher than the dealt cards, and the minimum buy-in is 200. Check the table settings.'); return; } setError(null); onSubmit({ maxPlayers, cardsPerPlayer, drawCap, buyIn: parsedBuyIn }); };
  return <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}><View style={styles.backdrop}><ScrollView contentContainerStyle={styles.modalPanel}><Text style={styles.eyebrow}>CHOOSE TABLE RULES BEFORE THE GAME STARTS</Text><Text style={styles.heading}>New table</Text><Text style={styles.helper}>Players see these rules before joining.</Text><Stepper label="Players" value={maxPlayers} min={2} max={7} onChange={setMaxPlayers} /><Stepper label="Cards dealt" value={cardsPerPlayer} min={3} max={5} onChange={changeCards} /><Stepper label="Draw cap · over this limit means elimination" value={drawCap} min={cardsPerPlayer + 1} max={10} onChange={setDrawCap} /><Text style={styles.helper}>This is the maximum hand size. If a draw puts you over the cap, you are eliminated. Choose the limit now; it is shown to everyone in the lobby.</Text><Text style={styles.fieldLabel}>ROOM THEME</Text><Field accessibilityLabel="Room theme" defaultValue="High Rollers" /><Text style={styles.fieldLabel}>BUY-IN · MINIMUM 200</Text><Field accessibilityLabel="Buy-in" keyboardType="number-pad" value={buyIn} onChangeText={setBuyIn} /><Text style={styles.helper}>With {maxPlayers} players the starting pot is <Text style={styles.goldText}>{(maxPlayers * (Number(buyIn) || 0)).toLocaleString()}</Text>.</Text>{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}<Button title="Create table" onPress={submit} disabled={busy} /><Button title="Cancel" secondary onPress={onClose} /></ScrollView></View></Modal>;
}
function JoinRoomModal({ visible, busy, onClose, onSubmit }: { visible: boolean; busy: boolean; onClose: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState(''); const [error, setError] = useState<string | null>(null); const update = (value: string): void => { setCode(value.toUpperCase().replace(/\s/g, '').slice(0, 6)); setError(null); };
  const submit = (): void => { if (code.length !== 6 || [...code].some((letter) => !ROOM_ALPHABET.includes(letter))) { setError('Enter a valid 6-character room code.'); return; } setError(null); onSubmit(code); };
  return <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}><View style={styles.backdrop}><View style={styles.modalPanel}><Text style={styles.heading}>Join a table</Text><Field accessibilityLabel="Room code" value={code} onChangeText={update} autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="6-character code" />{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}<Button title="Continue" onPress={submit} disabled={busy} /><Button title="Cancel" secondary onPress={onClose} /></View></View></Modal>;
}

export function RoomLobbyScreen({ room, userId, error, busy, onStart, onLeave }: { room: RoomState; userId: string; error: string | null; busy: boolean; onStart: () => void; onLeave: () => void }) {
  const isHost = room.hostId === userId; const canLeave = room.phase === 'LOBBY' || room.phase === 'FINISHED';
  return <ScrollView contentContainerStyle={styles.authScreen}>
    <Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♣</Text>
    <Brand caption={room.config.buyIn >= 500 ? 'CASINO · PRIVATE TABLE' : 'PRIVATE TABLE'} />
    <View style={styles.panel}>
      <Text style={styles.eyebrow}>{room.code} · TAP TO COPY</Text>
      <Pressable style={styles.codeTile} accessibilityRole="button" accessibilityLabel={`Copy room code ${room.code}`} onPress={() => { void Clipboard.setStringAsync(room.code); }}>
        <Text style={styles.code}>{room.code}</Text><Text style={styles.copyHint}>TAP TO COPY</Text>
      </Pressable>
      <View style={styles.settingsStrip}>
        <Text style={styles.setting}>{room.config.cardsPerPlayer} CARDS</Text>
        <Text style={styles.setting}>DRAW CAP {room.config.drawCap} · OVER = OUT</Text>
        <Text style={styles.setting}>{room.config.buyIn} BUY-IN</Text>
      </View>
      <View style={styles.playersHeading}>
        <Text style={styles.heading}>{room.code === 'HR6789' ? 'High Rollers' : 'At the table'}</Text>
        <Text style={styles.playerCount}>{room.members.length} / {room.config.maxPlayers}</Text>
      </View>
      {room.phase === 'LOBBY' ? <Text style={styles.helper}>Players see these rules before joining.</Text> : null}
      {room.code === 'HR6789' && <Text style={styles.helper}>Need 2 to start</Text>}
      <View style={styles.seatList}>
        {Array.from({ length: room.config.maxPlayers }, (_, seat) => {
          const member = room.members.find((item) => item.seat === seat);
          return member
            ? <View key={member.userId} style={styles.member}><View style={[styles.dot, member.connected ? styles.online : styles.offline]} /><Text style={styles.memberName}>{member.displayName}{member.userId === userId ? ' · You' : ''}</Text><Text style={styles.points}>{member.points} pts</Text></View>
            : <View key={`open-${seat}`} accessibilityLabel={`Open seat ${seat + 1}`} style={styles.openSeat}><View style={styles.openSeatMark}><Text style={styles.openSeatPlus}>+</Text></View><Text style={styles.openSeatText}>Open</Text></View>;
        })}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {isHost ? <Button title="Start game" onPress={onStart} disabled={busy || room.members.length < 2 || room.phase !== 'LOBBY'} /> : <Text style={styles.waiting}>Waiting for host</Text>}
      {canLeave ? <Button title="Leave table" secondary onPress={onLeave} disabled={busy} /> : null}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  authScreen: { flexGrow: 1, justifyContent: 'flex-start', paddingTop: 54, paddingBottom: 36, paddingHorizontal: 28, backgroundColor: '#240826', gap: 20, overflow: 'hidden' }, appScreen: { flex: 1, backgroundColor: '#240826' }, appContent: { flexGrow: 1, width: '100%', maxWidth: 430, alignSelf: 'center', padding: 16, gap: 12, paddingBottom: 24 },
  brandRow: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 5 }, brand: { color: '#ffd66b', fontFamily: 'Georgia', fontSize: 27, letterSpacing: 1.4, fontWeight: '900' }, brandCaption: { color: '#d4b5d0', fontSize: 10, letterSpacing: 1.3, fontWeight: '800', marginTop: 3 }, brandMark: { width: 42, height: 42, borderRadius: 21, borderColor: '#ffd66b', borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#3a0f3f' }, brandMarkText: { color: '#ffd66b', fontSize: 22 }, watermark: { position: 'absolute', right: -23, top: 130, color: '#fff', opacity: 0.055, fontSize: 255, lineHeight: 300, fontFamily: 'Georgia' }, homeWatermark: { position: 'absolute', right: -28, top: 110, zIndex: 0, color: '#fff', opacity: 0.04, fontSize: 225, lineHeight: 260, fontFamily: 'Georgia' },
  authPanel: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: 'transparent', borderRadius: 0, padding: 0, gap: 14, borderWidth: 0, borderColor: 'transparent' }, panel: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: '#351039', borderRadius: 24, padding: 20, gap: 14, borderWidth: 1, borderColor: '#7c547a' }, heading: { color: '#ffd66b', fontFamily: 'Georgia', fontSize: 30, lineHeight: 34, fontWeight: '900' }, helper: { color: '#e2c9df', lineHeight: 22 }, helperCenter: { color: '#e2c9df', lineHeight: 21, textAlign: 'center' }, eyebrow: { color: '#ffd66b', fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  button: { minHeight: 56, borderRadius: 16, borderBottomWidth: 4, borderBottomColor: '#8a4a10', backgroundColor: '#ffd66b', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, buttonPressed: { transform: [{ scale: 0.975 }], opacity: 0.88 }, secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderBottomWidth: 1.5, borderColor: '#c9a9c6', borderBottomColor: '#c9a9c6' }, buttonText: { color: '#2b1430', fontSize: 16, fontWeight: '900' }, secondaryText: { color: '#f6ecd6' }, disabled: { opacity: 0.45 }, input: { minHeight: 52, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#c9a9c6', borderRadius: 14, paddingHorizontal: 16, color: '#f6ecd6', backgroundColor: '#ffffff14' }, error: { color: '#ffd8d0', backgroundColor: '#6b342f', borderRadius: 10, padding: 10 },
  heroCards: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 6 }, heroAce: { width: 70, height: 94, minHeight: 0, borderRadius: 11, transform: [{ rotate: '-7deg' }] }, heroKing: { width: 70, height: 94, minHeight: 0, borderRadius: 11, transform: [{ rotate: '2deg' }] }, heroJoker: { width: 70, height: 94, minHeight: 0, borderRadius: 11, transform: [{ rotate: '8deg' }] }, legal: { color: '#c9aaa2', fontSize: 10, textAlign: 'center', marginTop: 4 }, demoNote: { color: '#d2a89c', fontSize: 10, textAlign: 'center', lineHeight: 16 }, backLink: { color: GOLD, fontWeight: '800', marginBottom: 2 }, fieldLabel: { color: '#d3aa9a', fontSize: 9, letterSpacing: 1.5, fontWeight: '900', marginBottom: -7 }, inlineLink: { color: GOLD, fontWeight: '800', textAlign: 'center', paddingVertical: 5 }, suitMark: { color: GOLD, fontSize: 30, textAlign: 'center' }, codeInput: { fontSize: 25, letterSpacing: 7, textAlign: 'center' },
  appHeader: { width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, profilePill: { backgroundColor: '#ffffff14', borderColor: '#ffd66b66', borderWidth: 1, borderRadius: 22, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 7 }, profileInitial: { width: 34, height: 34, textAlign: 'center', textAlignVertical: 'center', overflow: 'hidden', borderRadius: 18, color: '#2b1430', backgroundColor: '#f2a65a', fontWeight: '900' }, profileName: { color: '#fff0dc', fontSize: 10, fontWeight: '900' }, profilePoints: { color: '#d5ad9b', fontSize: 8 }, wallet: { width: '100%', alignSelf: 'center', backgroundColor: '#ffffff14', borderColor: '#ffd66b66', borderWidth: 1, borderRadius: 18, padding: 13, gap: 3 }, walletLabel: { color: '#e2c9df', fontSize: 9, letterSpacing: 1.7, fontWeight: '900' }, balance: { color: '#ffd66b', fontFamily: 'Georgia', fontSize: 27, fontWeight: '900' }, coinUnit: { color: '#e2c9df', fontSize: 10, letterSpacing: 1.5 },
  sectionHeader: { width: '100%', alignSelf: 'center', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 2 }, tableHeading: { color: '#ffd66b', fontFamily: 'Georgia', fontSize: 30, fontWeight: '900' }, smallGold: { paddingHorizontal: 13, paddingVertical: 10, backgroundColor: '#ffd66b', borderRadius: 14, borderBottomWidth: 3, borderBottomColor: '#8a4a10' }, smallGoldText: { color: '#2b1430', fontSize: 11, fontWeight: '900' }, tableCard: { width: '100%', alignSelf: 'center', backgroundColor: '#351039', borderColor: '#7c547a', borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 }, paperTableCard: { position: 'relative', backgroundColor: '#f6ecd6', borderColor: '#e5d1ad', borderRadius: 18, padding: 12, paddingLeft: 15, gap: 7, overflow: 'hidden', elevation: 4 }, tableAccent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 7 }, practiceAccent: { backgroundColor: '#785187' }, paperDescription: { color: '#604d5c', lineHeight: 19 }, tableCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, tableTitleBlock: { flex: 1, gap: 5 }, tableName: { color: '#2b1430', fontFamily: 'Georgia', fontSize: 18, fontWeight: '900' }, tableVenue: { color: '#c39a8d', fontSize: 10, marginTop: 2 }, tablePlayers: { color: GOLD, fontSize: 10, fontWeight: '900' }, tableMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, metaText: { color: '#ead4c7', backgroundColor: '#60232f', overflow: 'hidden', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, fontSize: 9, fontWeight: '800' }, tableBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 }, themeBadge: { color: '#331632', backgroundColor: '#f2bd57', overflow: 'hidden', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 4, fontSize: 8, fontWeight: '900' }, paperMeta: { color: '#382539', backgroundColor: '#f0e3c9', overflow: 'hidden', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 4, fontSize: 8, fontWeight: '800' }, tableFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, paperBuyIn: { color: '#39263a', fontSize: 9, fontWeight: '700' }, seatDots: { flexDirection: 'row', gap: 3 }, seatDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#d7cbb6' }, seatDotFilled: { backgroundColor: '#321038' },
  bottomNav: { width: '100%', alignSelf: 'center', flexDirection: 'row', gap: 5, marginTop: 4, backgroundColor: '#351039', borderWidth: 1, borderColor: '#7c547a', borderRadius: 17, padding: 4 }, navItem: { flex: 1, borderRadius: 14, paddingVertical: 11, alignItems: 'center' }, navSelected: { backgroundColor: '#ffd66b' }, navText: { color: '#d2b7d0', fontSize: 9, fontWeight: '800' }, navTextSelected: { color: '#2b1430' }, packCard: { width: '100%', alignSelf: 'center', backgroundColor: '#f6ecd6', borderColor: '#e5d1ad', borderWidth: 1, borderRadius: 18, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, packAmount: { color: '#30152b', fontSize: 19, fontWeight: '900' }, packBonus: { color: '#755f68', fontSize: 10 }, packRight: { alignItems: 'flex-end', gap: 7 }, packPrice: { color: '#5c3162', fontWeight: '900' }, packBuy: { backgroundColor: '#ffd66b', borderRadius: 12, borderBottomWidth: 3, borderBottomColor: '#8a4a10', paddingHorizontal: 18, paddingVertical: 7 }, packBuyText: { color: '#321038', fontSize: 10, fontWeight: '900' }, demoToast: { color: '#38131b', backgroundColor: '#f0d38b', borderRadius: 10, padding: 10, textAlign: 'center', fontSize: 10, fontWeight: '800' },
  settingRow: { width: '100%', maxWidth: 600, alignSelf: 'center', minHeight: 50, borderBottomWidth: 1, borderBottomColor: '#ffffff33', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 }, settingName: { color: '#fff0dc', fontWeight: '700' }, arrow: { color: GOLD, fontSize: 24 }, version: { color: '#a9847a', textAlign: 'center', fontSize: 10, paddingVertical: 10 },
  backdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(18, 3, 24, 0.82)', padding: 18 }, modalPanel: { maxHeight: '90%', backgroundColor: '#351039', borderColor: '#7c547a', borderWidth: 1, borderRadius: 22, padding: 20, gap: 12 }, stepper: { gap: 4 }, stepLabel: { color: '#f6ecd6', fontWeight: '800' }, stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, stepValue: { color: '#ffd66b', fontWeight: '900', fontSize: 20 }, goldText: { color: '#ffd66b', fontWeight: '900' },
  codeTile: { backgroundColor: '#2e0d18', borderRadius: 16, borderWidth: 1, borderColor: '#8c523d', padding: 14, gap: 3 }, code: { color: '#f5dd9e', fontSize: 35, fontWeight: '900', letterSpacing: 6, textAlign: 'center' }, copyHint: { color: '#c19c8c', fontSize: 9, textAlign: 'center', letterSpacing: 1.8, fontWeight: '800' }, settingsStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, setting: { color: '#e2c8bc', backgroundColor: '#60232f', overflow: 'hidden', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: 9, letterSpacing: 0.8, fontWeight: '900' }, playersHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }, playerCount: { color: '#f0d38b', fontWeight: '900', backgroundColor: '#682532', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }, seatList: { gap: 4 }, member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42, borderBottomWidth: 1, borderBottomColor: '#774131' }, openSeat: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42, borderBottomWidth: 1, borderBottomColor: '#774131' }, openSeatMark: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderStyle: 'dashed', borderColor: '#ad7651', alignItems: 'center', justifyContent: 'center' }, openSeatPlus: { color: '#f0d38b', fontSize: 18, lineHeight: 20 }, openSeatText: { color: '#a9847a', fontWeight: '700' }, dot: { width: 10, height: 10, borderRadius: 5 }, online: { backgroundColor: '#91d683' }, offline: { backgroundColor: '#9a8881' }, memberName: { color: '#f5f0e2', fontWeight: '700', flex: 1 }, points: { color: '#f0d38b' }, waiting: { color: '#f0d38b', fontWeight: '800', textAlign: 'center', padding: 12 },
});
