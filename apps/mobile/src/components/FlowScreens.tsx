import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import type { MeResponse } from '../api';
import type { RoomConfig, RoomState } from '../protocol';
import { areUiSoundsEnabled, playUiSound, setUiSoundsEnabled } from '../lib/uiSound';
import { designTokens, themeOptions, themeTokens, withAlpha, type ThemeKey } from './design';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GOLD = designTokens.colors.goldLight;
const themes = themeOptions;
type ButtonProps = { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; compact?: boolean };
function Button({ title, onPress, disabled = false, secondary = false, compact = false }: ButtonProps) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { playUiSound('action'); onPress(); }} style={({ pressed }) => [styles.button, secondary && styles.secondary, compact && styles.compactButton, disabled && styles.disabled, pressed && styles.buttonPressed]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}
function Field(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput {...props} placeholderTextColor={designTokens.colors.iceFelt} style={[styles.input, props.style]} />;
}
function Brand({ caption = 'STREET CARDS' }: { caption?: string }) {
  return <View style={styles.brandRow}><View><Text style={styles.brand}>NIKO KADI</Text><Text style={styles.brandCaption}>{caption}</Text></View><Text accessibilityElementsHidden style={styles.brandMark}>♠</Text></View>;
}
function ScreenTitle({ kicker, title, detail }: { kicker: string; title: string; detail?: string }) {
  return <View style={styles.titleBlock}><Text style={styles.eyebrow}>{kicker.toUpperCase()}</Text><Text style={styles.heading}>{title}</Text>{detail ? <Text style={styles.helper}>{detail}</Text> : null}</View>;
}

function ModeTile({ title, accent, onPress, disabled = false }: { title: string; accent: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.modeTile, { backgroundColor: accent, borderColor: accent }, disabled && styles.disabled, pressed && styles.buttonPressed]}>
    <View pointerEvents="none" style={styles.modeArt}>
      <View style={[styles.modeCard, styles.modeCardLeft]}><Text style={[styles.modePip, { color: designTokens.colors.cardRed }]}>A♥</Text></View>
      <View style={[styles.modeCard, styles.modeCardRight]}><Text style={[styles.modePip, { color: designTokens.colors.cardBlack }]}>A♠</Text></View>
      <View style={styles.modeChip}><View style={styles.modeChipCenter} /></View>
    </View>
    <Text style={styles.modeTitle}>{title}</Text>
  </Pressable>;
}

/** Demo-only email flow. It intentionally does not claim to create accounts or send email. */
export function SignInScreen({ onSubmit, onPlayOffline, error }: { onSubmit: (token: string) => void; onPlayOffline?: () => void; error: string | null }) {
  const [mode, setMode] = useState<'welcome' | 'signin' | 'signup' | 'verify' | 'reset' | 'resetSent'>('welcome');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [username, setUsername] = useState(''); const [code, setCode] = useState(''); const [localError, setLocalError] = useState(''); const [showPassword, setShowPassword] = useState(false);
  const validEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const go = (next: typeof mode): void => { setLocalError(''); setMode(next); };
  const submitSignIn = (): void => { if (!validEmail(email) || password.length < 6) { setLocalError('Enter a valid email and a password with at least 6 characters.'); return; } onSubmit('preview'); };
  const submitSignUp = (): void => { if (username.trim().length < 3 || username.trim().length > 20) { setLocalError('Choose a username with 3–20 characters.'); return; } if (!validEmail(email)) { setLocalError('Enter a valid email address.'); return; } if (password.length < 8) { setLocalError('Use a password with at least 8 characters.'); return; } setLocalError(''); setMode('verify'); };
  const verify = (): void => { if (code !== '123456') { setLocalError('That code did not match. Use 123456 for this demo.'); return; } onSubmit('preview'); };
  const submitReset = (): void => { if (!validEmail(email)) { setLocalError('Enter a valid email address.'); return; } setLocalError(''); setMode('resetSent'); };
  const back = (): void => { setLocalError(''); setMode(mode === 'verify' ? 'signup' : mode === 'resetSent' ? 'reset' : 'welcome'); };
  return <ScrollView contentContainerStyle={styles.authScreen} keyboardShouldPersistTaps="handled"><Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♠</Text><Brand caption="STREET CARDS FOR UP TO 7 FRIENDS" />
    {mode === 'welcome' ? <View style={styles.authPanel}><View style={styles.hero}><Text style={styles.heroSymbol}>A♠</Text><Text style={styles.heroSymbolMuted}>K♥</Text><Text style={styles.heroSymbol}>J♦</Text></View><ScreenTitle kicker="The table is yours" title="A table is waiting." detail="Play Niko Kadi with friends. Build a table, call the card, take the pot." /><Button title="Explore demo · no account needed" onPress={() => onSubmit('preview')} /><Button title="Play offline · no connection needed" secondary onPress={() => onPlayOffline?.()} /><View style={styles.authLinks}><Pressable accessibilityRole="button" onPress={() => go('signup')}><Text style={styles.inlineLink}>Join the table</Text></Pressable><Pressable accessibilityRole="button" onPress={() => go('signin')}><Text style={styles.inlineLink}>Sign in</Text></Pressable></View><Text style={styles.demoNote}>Preview mode · no real account or email is created</Text></View> : null}
    {mode === 'signin' ? <View style={styles.authPanel}><Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><ScreenTitle kicker="Good to see you" title="Welcome back" detail="Sign in to rejoin your tables." /><Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" /><Text style={styles.fieldLabel}>PASSWORD</Text><Field accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} placeholder="Your password" /><Pressable onPress={() => setShowPassword((value) => !value)}><Text style={styles.inlineLink}>{showPassword ? 'Hide password' : 'Show password'}</Text></Pressable><Pressable onPress={() => go('reset')}><Text style={styles.inlineLink}>Forgot password?</Text></Pressable>{localError || error ? <Text accessibilityRole="alert" style={styles.error}>{localError || error}</Text> : null}<Button title="Sign in" onPress={submitSignIn} /><Text style={styles.helperCenter}>New here? <Text style={styles.inlineLink} onPress={() => go('signup')}>Create account</Text></Text><Text style={styles.demoNote}>Demo sign-in accepts any valid email and password.</Text></View> : null}
    {mode === 'signup' ? <View style={styles.authPanel}><Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><ScreenTitle kicker="Pull up a chair" title="Join the table" detail="Pick a name your friends will recognise." /><Text style={styles.fieldLabel}>USERNAME</Text><Field accessibilityLabel="Username" value={username} onChangeText={setUsername} autoCapitalize="words" placeholder="Your table name" maxLength={20} /><Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" /><Text style={styles.fieldLabel}>PASSWORD</Text><Field accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} placeholder="At least 8 characters" />{localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Button title="Create account" onPress={submitSignUp} /><Text style={styles.helperCenter}>Already playing? <Text style={styles.inlineLink} onPress={() => go('signin')}>Sign in</Text></Text><Text style={styles.demoNote}>Demo flow only; no account or email is created.</Text></View> : null}
    {mode === 'verify' ? <View style={styles.authPanel}><Pressable onPress={back}><Text style={styles.backLink}>‹  Back</Text></Pressable><ScreenTitle kicker="Demo verification" title="Check your email" detail={`This preview does not send email. Enter the demo code for ${email}.`} /><Field accessibilityLabel="Verification code" value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000000" style={styles.codeInput} />{localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Text style={styles.demoNote}>Preview verification code: 123456</Text><Button title="Verify email" onPress={verify} /><Pressable onPress={() => { setCode(''); setLocalError('A new demo code is 123456.'); }}><Text style={styles.inlineLink}>Resend demo code</Text></Pressable></View> : null}
    {mode === 'reset' || mode === 'resetSent' ? <View style={styles.authPanel}><Pressable onPress={back}><Text style={styles.backLink}>‹  Back to sign in</Text></Pressable><ScreenTitle kicker="Account access" title={mode === 'reset' ? 'Reset password' : 'Check your inbox'} detail={mode === 'reset' ? 'Enter your email to preview the reset flow.' : `No email was sent. This preview does not send email for ${email}.`} />{mode === 'reset' ? <><Text style={styles.fieldLabel}>EMAIL</Text><Field accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="you@example.com" />{localError ? <Text accessibilityRole="alert" style={styles.error}>{localError}</Text> : null}<Button title="Preview reset flow" onPress={submitReset} /></> : <Button title="Back to sign in" onPress={() => go('signin')} />}</View> : null}
  </ScrollView>;
}

export function ProfileScreen({ initialName = '', error, busy, onSave }: { initialName?: string; error: string | null; busy: boolean; onSave: (name: string) => void }) {
  const [name, setName] = useState(initialName); const [localError, setLocalError] = useState<string | null>(null);
  const save = (): void => { const trimmed = name.trim(); if (trimmed.length < 3 || trimmed.length > 20) { setLocalError('Use a name with 3 to 20 characters.'); return; } setLocalError(null); onSave(trimmed); };
  return <ScrollView contentContainerStyle={styles.authScreen} keyboardShouldPersistTaps="handled"><Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♥</Text><Brand caption="YOUR STREET IDENTITY" /><View style={styles.authPanel}><ScreenTitle kicker="Make it yours" title="Your profile" detail="Choose the name other players will see." /><Field accessibilityLabel="Display name" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" placeholder="Your table name" />{localError || error ? <Text accessibilityRole="alert" style={styles.error}>{localError ?? error}</Text> : null}<Button title="Save profile" disabled={busy} onPress={save} /></View></ScrollView>;
}

type HomeProps = { profile: MeResponse; balance: number; error: string | null; busy: boolean; onOpenProfile: () => void; onCreate: (config: RoomConfig, theme: ThemeKey) => void; onJoin: (code: string) => void; onPlayOffline?: () => void; theme?: ThemeKey; onThemeChange?: (theme: ThemeKey) => void };
const tables = [
  { name: 'Cell Block 7', venue: 'Prison', theme: 'prison' as const, players: 4, cards: 4, cap: 10, buyIn: 200, code: 'CB7R42' },
  { name: 'High Rollers', venue: 'Casino', theme: 'casino' as const, players: 3, cards: 3, cap: 8, buyIn: 500, code: 'HR6789' },
  { name: 'Camp Alpha', venue: 'Military camp', theme: 'military' as const, players: 5, cards: 5, cap: 10, buyIn: 1000, code: 'CA4M72' },
  { name: 'Ngong Stables', venue: 'Horse stables', theme: 'ranch' as const, players: 4, cards: 4, cap: 8, buyIn: 200, code: 'NS5B24' },
];
const coinPacks = [{ coins: 500, bonus: 'No bonus', price: 'KES 50' }, { coins: 1200, bonus: '+10% bonus', price: 'KES 100' }, { coins: 3000, bonus: '+20% bonus', price: 'KES 250' }, { coins: 8000, bonus: '+30% bonus', price: 'KES 600' }];
export function HomeScreen({ profile, balance, error, busy, onOpenProfile, onCreate, onJoin, onPlayOffline, theme = 'casino', onThemeChange }: HomeProps) {
  const [page, setPage] = useState<'tables' | 'coins' | 'settings'>('tables'); const [showCreate, setShowCreate] = useState(false); const [showJoin, setShowJoin] = useState(false); const [showTerms, setShowTerms] = useState(false); const [displayBalance, setDisplayBalance] = useState(balance); const [demoMessage, setDemoMessage] = useState(''); const [toggles, setToggles] = useState(() => ({ music: true, sounds: areUiSoundsEnabled(), vibration: true }));
  const coinCount = (amount: number): void => { setDisplayBalance((value) => value + amount); setDemoMessage('Preview only · simulated coins added; no payment was taken.'); };
  const toggle = (key: keyof typeof toggles): void => { const next = !toggles[key]; if (key === 'sounds') setUiSoundsEnabled(next); setToggles((value) => ({ ...value, [key]: !value[key] })); };
  return <View style={styles.appScreen}><ScrollView contentContainerStyle={styles.appContent} keyboardShouldPersistTaps="handled"><View style={styles.appHeader}><View><Text style={styles.brand}>NIKO KADI</Text><Text style={styles.brandCaption}>STREET CARD TABLES</Text></View><Pressable onPress={onOpenProfile} style={styles.profilePill}><Text style={styles.profileInitial}>{(profile.displayName ?? 'A')[0]?.toUpperCase()}</Text><Text style={styles.profileName}>{profile.displayName ?? 'AceOfKibera'}  ›</Text></Pressable></View>
    <View style={styles.wallet}><Text style={styles.walletLabel}>YOUR COINS</Text><Text style={styles.balance}>{displayBalance.toLocaleString()} <Text style={styles.coinUnit}>COINS</Text></Text></View>
    {page === 'tables' ? <><View style={styles.modeTiles}>
      <ModeTile title="ONLINE TABLES" accent={designTokens.colors.modeRed} onPress={() => setShowJoin(true)} />
      <ModeTile title="PRACTICE" accent={designTokens.colors.modeBlue} onPress={() => onPlayOffline?.()} disabled={!onPlayOffline} />
      <ModeTile title="FRIENDS" accent={designTokens.colors.modeGreen} onPress={() => setShowCreate(true)} />
    </View><View style={styles.sectionHeader}><ScreenTitle kicker="Pick your table" title="Tables" /><Pressable accessibilityRole="button" onPress={() => { playUiSound('action'); setShowCreate(true); }} style={styles.smallGold}><Text style={styles.smallGoldText}>＋ New table</Text></Pressable></View>
      <Text style={styles.fieldLabel}>TABLE THEMES</Text><View style={styles.themeRow}>{themes.map(({ key, label }) => { const token = themeTokens[key]; return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: theme === key }} onPress={() => onThemeChange?.(key)} style={[styles.themeChip, { borderColor: token.accent }, theme === key && { backgroundColor: token.accent }]}><Text style={[styles.themeChipText, theme === key && styles.themeChipSelected]}>{label}</Text></Pressable>; })}</View>
      {onPlayOffline ? <View style={styles.practiceBlock}><Text style={styles.practiceTag}>PRACTICE</Text><Text style={styles.paperDescription}>Practice against bots, even without a live table.</Text><Button title="Choose offline game" secondary onPress={onPlayOffline} /></View> : null}
      {tables.map((table) => <View key={table.code} style={[styles.tableCard, { borderLeftColor: themeTokens[table.theme].accent }]}><View style={styles.tableCardTop}><View style={styles.tableTitleBlock}><Text style={styles.tableName}>{table.name}</Text><Text style={styles.tableVenue}>{table.venue}  ·  {table.players}/{table.cap} seats</Text></View><Button title="Join" compact onPress={() => onJoin(table.code)} disabled={busy} /></View><View style={styles.tableBadges}><Text style={styles.paperMeta}>{table.cards} cards</Text><Text style={styles.paperMeta}>Draw cap {table.cap === 8 ? 8 : 10}</Text><Text style={styles.paperMeta}>Buy-in {table.buyIn}</Text></View><View style={styles.seatDots}>{Array.from({ length: table.cap }, (_, seat) => <View key={seat} style={[styles.seatDot, seat < table.players && styles.seatDotFilled]} />)}</View></View>)}<Button title="Join with code" secondary onPress={() => setShowJoin(true)} disabled={busy} />
    </> : null}
    {page === 'coins' ? <><ScreenTitle kicker="Your wallet" title="Get coins" detail="Coins pay your buy-in at a table." />{coinPacks.map((pack) => <View key={pack.coins} style={styles.packCard}><View><Text style={styles.packAmount}>{pack.coins.toLocaleString()}</Text><Text style={styles.packBonus}>{pack.bonus}</Text></View><View style={styles.packRight}><Text style={styles.packPrice}>{pack.price}</Text><Pressable accessibilityRole="button" onPress={() => coinCount(pack.coins)} style={styles.packBuy}><Text style={styles.packBuyText}>Preview</Text></Pressable></View></View>)}<Text style={styles.demoNote}>Payments are disabled in this preview. “Preview” only changes the displayed demo balance.</Text>{demoMessage ? <Text style={styles.demoToast}>{demoMessage}</Text> : null}</> : null}
    {page === 'settings' ? <><ScreenTitle kicker="Preferences" title="Settings" />{(['music', 'sounds', 'vibration'] as const).map((key) => <View key={key} style={styles.settingRow}><Text style={styles.settingName}>{key[0]!.toUpperCase() + key.slice(1)}</Text><Switch value={toggles[key]} onValueChange={() => toggle(key)} trackColor={{ false: designTokens.colors.toggleOff, true: designTokens.colors.toggleOn }} thumbColor={designTokens.colors.white} /></View>)}<Pressable style={styles.settingRow} onPress={onOpenProfile}><Text style={styles.settingName}>Account</Text><Text style={styles.arrow}>›</Text></Pressable><Pressable style={styles.settingRow} onPress={() => setShowTerms(true)}><Text style={styles.settingName}>Privacy policy & terms</Text><Text style={styles.arrow}>›</Text></Pressable><Text style={styles.version}>Niko Kadi v1.0 · Preview</Text></> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}<View style={styles.bottomNav}>{(['tables', 'coins', 'settings'] as const).map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: page === item }} onPress={() => { playUiSound('action'); setPage(item); setDemoMessage(''); }} style={[styles.navItem, page === item && styles.navSelected]}><Text style={[styles.navText, page === item && styles.navTextSelected]}>{item === 'tables' ? '♠  Tables' : item === 'coins' ? '●  Get coins' : '⚙  Settings'}</Text></Pressable>)}</View>
  </ScrollView><CreateRoomModal visible={showCreate} busy={busy} theme={theme} onClose={() => setShowCreate(false)} onSubmit={(config, selectedTheme) => { setShowCreate(false); onThemeChange?.(selectedTheme); onCreate(config, selectedTheme); }} /><JoinRoomModal visible={showJoin} busy={busy} onClose={() => setShowJoin(false)} onSubmit={(code) => { setShowJoin(false); onJoin(code); }} /><Modal transparent visible={showTerms} animationType="fade" onRequestClose={() => setShowTerms(false)}><View style={styles.backdrop}><View style={styles.modalPanel}><ScreenTitle kicker="Preview" title="Privacy & terms" detail="This demo preview stores no account, payment, or gameplay data. Production policies will be added before public release." /><Button title="Close" onPress={() => setShowTerms(false)} /></View></View></Modal></View>;
}

function Stepper({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return <View style={styles.stepper}>
    <Text style={styles.stepLabel}>{label}</Text>
    <View style={styles.stepRow}>
      <Button title="−" secondary compact onPress={() => onChange(Math.max(min, value - step))} disabled={value <= min} />
      <Text accessibilityRole="text" style={styles.stepValue}>{value.toLocaleString()}</Text>
      <Button title="+" secondary compact onPress={() => onChange(Math.min(max, value + step))} disabled={value >= max} />
    </View>
  </View>;
}

const DEAL_OPTIONS = [3, 4, 5] as const;
const DRAW_CAP_OPTIONS = [6, 8, 10] as const;

function CreateRoomModal({ visible, busy, theme, onClose, onSubmit }: { visible: boolean; busy: boolean; theme: ThemeKey; onClose: () => void; onSubmit: (config: RoomConfig, theme: ThemeKey) => void }) {
  const maxPlayers = 7;
  const [cardsPerPlayer, setCardsPerPlayer] = useState<number>(3);
  const [drawCap, setDrawCap] = useState<number>(6);
  const [buyIn, setBuyIn] = useState(200);
  const [roomTheme, setRoomTheme] = useState<ThemeKey>(theme);
  const [error, setError] = useState<string | null>(null);
  const submit = (): void => {
    if (drawCap <= cardsPerPlayer || buyIn < 200 || buyIn > 10_000) {
      setError('Choose a draw cap above the dealt cards and a buy-in from 200 to 10,000.');
      return;
    }
    setError(null);
    onSubmit({ maxPlayers, cardsPerPlayer, drawCap, buyIn }, roomTheme);
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalPanel} keyboardShouldPersistTaps="handled">
        <View style={styles.grabber} />
        <ScreenTitle kicker="♦" title="New table" detail="Players see these rules before joining." />
        <View style={styles.choiceGroup}>
          <Text style={styles.stepLabel}>Cards dealt</Text>
          <View style={styles.segmentedChoices} accessibilityRole="radiogroup" accessibilityLabel="Cards dealt">
            {DEAL_OPTIONS.map((count) => <Pressable key={count} accessibilityRole="radio" accessibilityLabel={`${count} cards`} accessibilityState={{ selected: cardsPerPlayer === count }} onPress={() => setCardsPerPlayer(count)} style={[styles.segmentChoice, cardsPerPlayer === count && styles.segmentChoiceSelected]}>
              <Text style={[styles.segmentChoiceText, cardsPerPlayer === count && styles.segmentChoiceTextSelected]}>{count}</Text>
            </Pressable>)}
          </View>
        </View>
        <View style={styles.choiceGroup}>
          <Text style={styles.stepLabel}>Draw cap</Text>
          <View style={styles.segmentedChoices} accessibilityRole="radiogroup" accessibilityLabel="Draw cap">
            {DRAW_CAP_OPTIONS.map((cap) => <Pressable key={cap} accessibilityRole="radio" accessibilityLabel={`Draw cap ${cap}`} accessibilityState={{ selected: drawCap === cap }} onPress={() => setDrawCap(cap)} style={[styles.segmentChoice, drawCap === cap && styles.segmentChoiceSelected]}>
              <Text style={[styles.segmentChoiceText, drawCap === cap && styles.segmentChoiceTextSelected]}>{cap}</Text>
            </Pressable>)}
          </View>
          <Text style={styles.helper}>A player who draws over this limit is eliminated.</Text>
        </View>
        <Text style={styles.fieldLabel}>ROOM THEME</Text>
        <View style={styles.themePicker}>{themes.map(({ key, label }) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: roomTheme === key }} onPress={() => setRoomTheme(key)} style={[styles.themeChoice, roomTheme === key && { backgroundColor: themeTokens[key].accent, borderColor: themeTokens[key].accent }]}><Text style={[styles.themeChoiceText, roomTheme === key && styles.themeChipSelected]}>{label}</Text></Pressable>)}</View>
        <Stepper label="Buy-in" value={buyIn} min={200} max={10_000} step={200} onChange={setBuyIn} />
        <Text style={styles.helper}>Minimum buy-in is 200. With 7 players the pot is <Text style={styles.goldText}>{(maxPlayers * buyIn).toLocaleString()}</Text>.</Text>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button title="Create and wait" onPress={submit} disabled={busy} />
        <Button title="Cancel" secondary onPress={onClose} />
      </ScrollView>
    </View>
  </Modal>;
}
function JoinRoomModal({ visible, busy, onClose, onSubmit }: { visible: boolean; busy: boolean; onClose: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState(''); const [error, setError] = useState<string | null>(null); const update = (value: string): void => { setCode(value.toUpperCase().replace(/\s/g, '').slice(0, 6)); setError(null); };
  const submit = (): void => { if (code.length !== 6 || [...code].some((letter) => !ROOM_ALPHABET.includes(letter))) { setError('Enter a valid 6-character room code.'); return; } setError(null); onSubmit(code); };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={styles.backdrop}><View style={styles.modalPanel}><ScreenTitle kicker="Have a code?" title="Join a table" /><Field accessibilityLabel="Room code" value={code} onChangeText={update} autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="6-character code" />{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}<Button title="Continue" onPress={submit} disabled={busy} /><Button title="Cancel" secondary onPress={onClose} /></View></View></Modal>;
}

export function RoomLobbyScreen({ room, userId, error, busy, onStart, onLeave, theme = 'casino' }: { room: RoomState; userId: string; error: string | null; busy: boolean; onStart: () => void; onLeave: () => void; theme?: ThemeKey }) {
  const isHost = room.hostId === userId; const canLeave = room.phase === 'LOBBY' || room.phase === 'FINISHED'; const token = themeTokens[theme];
  return <ScrollView contentContainerStyle={[styles.lobbyScreen, { backgroundColor: token.backgroundDeep }]}><View style={[styles.lobbyGlow, { backgroundColor: token.background }]} /><Text pointerEvents="none" accessibilityElementsHidden style={styles.watermark}>♣</Text><Brand caption={`${theme.toUpperCase()} · PRIVATE TABLE`} /><View style={[styles.lobbyPanel, { borderColor: `${token.accent}66` }]}><Text style={[styles.eyebrow, { color: token.accent }]}>{room.code} · TAP TO COPY</Text><Pressable style={[styles.codeTile, { borderColor: `${token.accent}99` }]} accessibilityRole="button" accessibilityLabel={`Copy room code ${room.code}`} onPress={() => { void Clipboard.setStringAsync(room.code); }}><Text style={[styles.code, { color: token.accent }]}>{room.code}</Text><Text style={styles.copyHint}>TAP TO COPY</Text></Pressable><View style={styles.settingsStrip}><Text style={[styles.setting, { color: token.primaryText, backgroundColor: `${token.accent}2b` }]}>{room.config.cardsPerPlayer} CARDS</Text><Text style={[styles.setting, { color: token.primaryText, backgroundColor: `${token.accent}2b` }]}>DRAW CAP {room.config.drawCap} · OVER = OUT</Text><Text style={[styles.setting, { color: token.primaryText, backgroundColor: `${token.accent}2b` }]}>{room.config.buyIn} BUY-IN</Text></View><View style={styles.playersHeading}><Text style={styles.heading}>{room.code === 'HR6789' ? 'High Rollers' : 'At the table'}</Text><Text style={[styles.playerCount, { color: token.accent }]}>{room.members.length} / {room.config.maxPlayers}</Text></View>{room.phase === 'LOBBY' ? <Text style={styles.helper}>Players see these rules before joining.</Text> : null}{room.code === 'HR6789' && <Text style={styles.helper}>Need 2 to start</Text>}<View style={styles.seatList}>{Array.from({ length: room.config.maxPlayers }, (_, seat) => { const member = room.members.find((item) => item.seat === seat); return member ? <View key={member.userId} style={[styles.member, { borderBottomColor: `${token.accent}33` }]}><View style={[styles.dot, member.connected ? styles.online : styles.offline]} /><Text style={styles.memberName}>{member.displayName}{member.userId === userId ? ' · You' : ''}</Text><Text style={[styles.points, { color: token.accent }]}>{member.points} pts</Text></View> : <View key={`open-${seat}`} accessibilityLabel={`Open seat ${seat + 1}`} style={[styles.openSeat, { borderBottomColor: `${token.accent}33` }]}><View style={[styles.openSeatMark, { borderColor: token.border }]}><Text style={[styles.openSeatPlus, { color: token.accent }]}>+</Text></View><Text style={styles.openSeatText}>Open seat</Text></View>; })}</View>{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}{isHost ? <Button title="Start game" onPress={onStart} disabled={busy || room.members.length < 2 || room.phase !== 'LOBBY'} /> : <Text style={styles.waiting}>Waiting for host</Text>}{canLeave ? <Button title="Leave table" secondary onPress={onLeave} disabled={busy} /> : null}</View></ScrollView>;
}

const legacyStyles = StyleSheet.create({
  authScreen: { flexGrow: 1, justifyContent: 'flex-start', paddingTop: 56, paddingBottom: 36, paddingHorizontal: 28, backgroundColor: designTokens.colors.menuBackground, gap: 28, overflow: 'hidden' }, appScreen: { flex: 1, backgroundColor: designTokens.colors.menuBackground }, appContent: { flexGrow: 1, width: '100%', maxWidth: 430, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 54, gap: 16, paddingBottom: 26 },
  brandRow: { width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }, brand: { color: GOLD, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.section, letterSpacing: 1.1 }, brandCaption: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.caption, letterSpacing: 1.3, fontWeight: designTokens.typography.weight.extraBold, marginTop: 3 }, brandMark: { width: 42, height: 42, lineHeight: designTokens.typography.lineHeight.display, textAlign: 'center', color: GOLD, borderColor: GOLD, borderWidth: 1, borderRadius: 24, fontSize: designTokens.typography.size.section }, watermark: { position: 'absolute', right: -34, top: 142, color: designTokens.colors.white, opacity: 0.055, fontSize: designTokens.typography.size.hero, lineHeight: designTokens.typography.lineHeight.display }, hero: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 19, paddingVertical: 4 }, heroSymbol: { color: GOLD, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.display, transform: [{ rotate: '-8deg' }] }, heroSymbolMuted: { color: designTokens.colors.cardFace, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.hero, transform: [{ rotate: '3deg' }] }, authPanel: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 16 }, titleBlock: { gap: 5 }, heading: { color: GOLD, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.title, lineHeight: designTokens.typography.lineHeight.title }, helper: { color: designTokens.colors.iceFelt, lineHeight: designTokens.typography.lineHeight.body }, helperCenter: { color: designTokens.colors.iceFelt, lineHeight: designTokens.typography.lineHeight.body, textAlign: 'center' }, eyebrow: { color: GOLD, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.black, letterSpacing: 1.6 },
  button: { minHeight: 56, borderRadius: 16, borderBottomWidth: 4, borderBottomColor: designTokens.colors.desertHud, backgroundColor: GOLD, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, buttonPressed: { transform: [{ scale: 0.975 }], opacity: 0.88 }, secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderStyle: 'dashed', borderBottomWidth: 1.5, borderColor: designTokens.colors.gold, borderBottomColor: designTokens.colors.gold }, compactButton: { minHeight: 44, alignSelf: 'flex-start', paddingHorizontal: 18 }, buttonText: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.control, fontWeight: designTokens.typography.weight.black }, secondaryText: { color: designTokens.colors.cardFace }, disabled: { opacity: 0.45 }, input: { minHeight: 52, borderWidth: 1.5, borderStyle: 'dashed', borderColor: designTokens.colors.gold, borderRadius: 14, paddingHorizontal: 16, color: designTokens.colors.cardFace, backgroundColor: withAlpha(designTokens.colors.white, '14'), fontSize: designTokens.typography.size.body }, error: { color: designTokens.colors.iceFelt, backgroundColor: designTokens.colors.iceFelt, borderRadius: 10, padding: 10 }, fieldLabel: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.caption, letterSpacing: 1.4, fontWeight: designTokens.typography.weight.black, marginBottom: -9 }, codeInput: { fontSize: designTokens.typography.size.section, letterSpacing: 7, textAlign: 'center' }, inlineLink: { color: GOLD, fontWeight: designTokens.typography.weight.extraBold, textAlign: 'center', paddingVertical: 5 }, backLink: { color: GOLD, fontWeight: designTokens.typography.weight.extraBold, paddingVertical: 4 }, demoNote: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.caption, textAlign: 'center', lineHeight: designTokens.typography.lineHeight.compact }, authLinks: { flexDirection: 'row', justifyContent: 'space-around' },
  appHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, profilePill: { backgroundColor: withAlpha(designTokens.colors.white, '14'), borderColor: withAlpha(designTokens.colors.goldLight, '66'), borderWidth: 1, borderRadius: 24, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }, profileInitial: { width: 34, height: 34, lineHeight: designTokens.typography.lineHeight.title, textAlign: 'center', overflow: 'hidden', borderRadius: 18, color: designTokens.colors.ink, backgroundColor: designTokens.colors.woodRail, fontWeight: designTokens.typography.weight.black }, profileName: { color: designTokens.colors.cardFace, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.black }, wallet: { backgroundColor: withAlpha(designTokens.colors.white, '14'), borderColor: withAlpha(designTokens.colors.goldLight, '66'), borderWidth: 1, borderRadius: 18, padding: 14, gap: 3 }, walletLabel: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.micro, letterSpacing: 1.7, fontWeight: designTokens.typography.weight.black }, balance: { color: GOLD, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.title }, coinUnit: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.caption, letterSpacing: 1.5 }, sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }, smallGold: { paddingHorizontal: 14, paddingVertical: 11, backgroundColor: GOLD, borderRadius: 14, borderBottomWidth: 3, borderBottomColor: designTokens.colors.desertHud }, smallGoldText: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.black }, themeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, themeChip: { borderWidth: 1, borderRadius: 18, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: withAlpha(designTokens.colors.white, '12') }, themeChipText: { color: designTokens.colors.cardFace, fontWeight: designTokens.typography.weight.extraBold, fontSize: designTokens.typography.size.caption }, themeChipSelected: { color: designTokens.colors.ink }, themePicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, themeChoice: { paddingHorizontal: 9, paddingVertical: 8, borderWidth: 1, borderColor: designTokens.colors.gold, borderRadius: 11 }, themeChoiceText: { color: designTokens.colors.cardFace, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.extraBold }, practiceBlock: { borderWidth: 1, borderStyle: 'dashed', borderColor: designTokens.colors.gold, borderRadius: 16, padding: 13, gap: 9, backgroundColor: withAlpha(designTokens.colors.white, '0c') }, practiceTag: { color: GOLD, fontWeight: designTokens.typography.weight.black, fontSize: designTokens.typography.size.caption, letterSpacing: 1 }, paperDescription: { color: designTokens.colors.iceFelt, lineHeight: designTokens.typography.lineHeight.body }, tableCard: { width: '100%', backgroundColor: designTokens.colors.cardFace, borderLeftWidth: 6, borderRadius: 17, padding: 13, gap: 9, elevation: 4 }, tableCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, tableTitleBlock: { flex: 1, gap: 3 }, tableName: { color: designTokens.colors.ink, fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.section }, tableVenue: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.extraBold }, tableBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, paperMeta: { color: designTokens.colors.ink, backgroundColor: designTokens.colors.iceFelt, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5, fontSize: designTokens.typography.size.micro, fontWeight: designTokens.typography.weight.extraBold }, seatDots: { flexDirection: 'row', gap: 4 }, seatDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: designTokens.colors.iceFelt }, seatDotFilled: { backgroundColor: designTokens.colors.ink },
  bottomNav: { flexDirection: 'row', gap: 5, marginTop: 5, backgroundColor: designTokens.colors.panel, borderWidth: 1, borderColor: designTokens.colors.iceFelt, borderRadius: 17, padding: 4 }, navItem: { flex: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center' }, navSelected: { backgroundColor: GOLD }, navText: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.micro, fontWeight: designTokens.typography.weight.extraBold }, navTextSelected: { color: designTokens.colors.ink }, packCard: { backgroundColor: designTokens.colors.cardFace, borderColor: designTokens.colors.iceFelt, borderWidth: 1, borderRadius: 18, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, packAmount: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.section, fontWeight: designTokens.typography.weight.black }, packBonus: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.caption }, packRight: { alignItems: 'flex-end', gap: 7 }, packPrice: { color: designTokens.colors.panel, fontWeight: designTokens.typography.weight.black }, packBuy: { backgroundColor: GOLD, borderRadius: 12, borderBottomWidth: 3, borderBottomColor: designTokens.colors.desertHud, paddingHorizontal: 18, paddingVertical: 7 }, packBuyText: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.black }, demoToast: { color: designTokens.colors.ink, backgroundColor: designTokens.colors.iceFelt, borderRadius: 10, padding: 10, textAlign: 'center', fontSize: designTokens.typography.size.caption, fontWeight: designTokens.typography.weight.extraBold }, settingRow: { minHeight: 52, borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: withAlpha(designTokens.colors.white, '33'), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 }, settingName: { color: designTokens.colors.cardFace, fontWeight: designTokens.typography.weight.semibold }, arrow: { color: GOLD, fontSize: designTokens.typography.size.section }, version: { color: designTokens.colors.iceFelt, textAlign: 'center', fontSize: designTokens.typography.size.caption, paddingVertical: 10 },
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: withAlpha(designTokens.colors.scrim, 'CC') }, modalScroll: { width: '100%', maxWidth: 430, alignSelf: 'center' }, modalPanel: { width: '100%', maxWidth: 430, alignSelf: 'center', maxHeight: '92%', backgroundColor: designTokens.colors.cardFace, borderColor: designTokens.colors.iceFelt, borderWidth: 1, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 21, paddingTop: 14, paddingBottom: 28, gap: 13 }, grabber: { alignSelf: 'center', width: 42, height: 5, borderRadius: 3, backgroundColor: designTokens.colors.iceFelt, marginBottom: 4 }, stepper: { gap: 6 }, stepLabel: { color: designTokens.colors.ink, fontWeight: designTokens.typography.weight.extraBold }, stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, stepValue: { color: designTokens.colors.panel, fontWeight: designTokens.typography.weight.black, fontSize: designTokens.typography.size.section }, choiceGroup: { gap: 7 }, segmentedChoices: { flexDirection: 'row', gap: 8 }, segmentChoice: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: designTokens.colors.gold, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' }, segmentChoiceSelected: { backgroundColor: GOLD, borderColor: GOLD, borderStyle: 'solid' }, segmentChoiceText: { color: designTokens.colors.ink, fontSize: designTokens.typography.size.section, fontWeight: designTokens.typography.weight.black }, segmentChoiceTextSelected: { color: designTokens.colors.ink }, goldText: { color: designTokens.colors.desertHud, fontWeight: designTokens.typography.weight.black },
  lobbyScreen: { flexGrow: 1, justifyContent: 'flex-start', paddingTop: 56, paddingBottom: 32, paddingHorizontal: 24, gap: 25, overflow: 'hidden' }, lobbyGlow: { position: 'absolute', top: -70, left: '-20%', width: '140%', height: 330, borderRadius: 220, opacity: 0.6 }, lobbyPanel: { width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: withAlpha(designTokens.colors.white, '12'), borderRadius: 24, padding: 19, gap: 14, borderWidth: 1 }, codeTile: { backgroundColor: withAlpha(designTokens.colors.white, '14'), borderRadius: 16, borderWidth: 1, padding: 15, gap: 3 }, code: { fontFamily: designTokens.typography.family.display, fontSize: designTokens.typography.size.display, letterSpacing: 6, textAlign: 'center' }, copyHint: { color: designTokens.colors.iceFelt, fontSize: designTokens.typography.size.micro, textAlign: 'center', letterSpacing: 1.8, fontWeight: designTokens.typography.weight.extraBold }, settingsStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, setting: { overflow: 'hidden', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 7, fontSize: designTokens.typography.size.micro, letterSpacing: 0.6, fontWeight: designTokens.typography.weight.black }, playersHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, playerCount: { fontWeight: designTokens.typography.weight.black, backgroundColor: withAlpha(designTokens.colors.white, '1a'), paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 }, seatList: { gap: 2 }, member: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 43, borderBottomWidth: 1 }, openSeat: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 43, borderBottomWidth: 1 }, openSeatMark: { width: 28, height: 28, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' }, openSeatPlus: { fontSize: designTokens.typography.size.section, lineHeight: designTokens.typography.lineHeight.body }, openSeatText: { color: designTokens.colors.iceFelt, fontWeight: designTokens.typography.weight.semibold }, dot: { width: 10, height: 10, borderRadius: 5 }, online: { backgroundColor: designTokens.colors.toggleOn }, offline: { backgroundColor: designTokens.colors.iceFelt }, memberName: { color: designTokens.colors.cardFace, fontWeight: designTokens.typography.weight.semibold, flex: 1 }, points: { fontWeight: designTokens.typography.weight.extraBold }, waiting: { color: GOLD, fontWeight: designTokens.typography.weight.extraBold, textAlign: 'center', padding: 12 },
});


const c = { ...designTokens.colors, backgroundDeep: designTokens.colors.menuBackground };
const sp = designTokens.spacing;
const r = designTokens.radius;
const d = designTokens.dimensions;
const ty = designTokens.typography;
const b = designTokens.border;
const styles = {
  ...legacyStyles,
  ...StyleSheet.create({
    authScreen: { flexGrow: 1, justifyContent: 'flex-start', paddingTop: sp.xxlarge, paddingBottom: sp.xlarge, paddingHorizontal: d.screenGutter, backgroundColor: c.menuBackground, gap: sp.xlarge, overflow: 'hidden' },
    appScreen: { flex: 1, backgroundColor: c.menuBackground },
    appContent: { flexGrow: 1, width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', paddingHorizontal: d.screenGutter, paddingTop: sp.xlarge, gap: sp.large, paddingBottom: sp.xlarge },
    brandRow: { width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    brand: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.section, letterSpacing: ty.tracking.display, fontWeight: ty.weight.black },
    brandCaption: { color: c.white, fontFamily: ty.family.body, fontSize: ty.size.caption, letterSpacing: ty.tracking.compact, fontWeight: ty.weight.extraBold, marginTop: sp.xsmall },
    brandMark: { display: 'none' },
    watermark: { display: 'none' },
    hero: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: sp.medium, paddingVertical: sp.xsmall },
    heroSymbol: { color: c.cardBlack, fontFamily: ty.family.card, fontSize: ty.size.section, backgroundColor: c.cardFace, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.small, padding: sp.medium, ...designTokens.shadow.card },
    heroSymbolMuted: { color: c.cardRed, fontFamily: ty.family.card, fontSize: ty.size.title, backgroundColor: c.cardFace, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.small, padding: sp.medium, ...designTokens.shadow.card },
    authPanel: { width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', gap: sp.large, backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.standard, borderRadius: r.panel, padding: sp.large, ...designTokens.shadow.panel },
    titleBlock: { gap: sp.xsmall },
    heading: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.title, lineHeight: ty.lineHeight.title, fontWeight: ty.weight.black },
    helper: { color: c.white, fontFamily: ty.family.body, fontSize: ty.size.body, lineHeight: ty.lineHeight.body },
    helperCenter: { color: c.white, fontFamily: ty.family.body, lineHeight: ty.lineHeight.body, textAlign: 'center' },
    eyebrow: { color: c.goldLight, fontSize: ty.size.caption, fontFamily: ty.family.heading, fontWeight: ty.weight.black, letterSpacing: ty.tracking.label },
    button: { minHeight: d.control, borderRadius: r.medium, borderBottomWidth: b.buttonEdge, borderBottomColor: c.gold, backgroundColor: c.goldLight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: sp.large },
    buttonPressed: { opacity: designTokens.opacity.pressed },
    secondary: { backgroundColor: c.panel, borderWidth: b.standard, borderColor: c.gold, borderBottomWidth: b.raised, borderBottomColor: c.scrim },
    compactButton: { minHeight: d.touchTarget, alignSelf: 'flex-start', paddingHorizontal: sp.large },
    buttonText: { color: c.ink, fontFamily: ty.family.display, fontSize: ty.size.control, fontWeight: ty.weight.black, letterSpacing: ty.tracking.compact },
    secondaryText: { color: c.white },
    disabled: { opacity: designTokens.opacity.disabled },
    input: { minHeight: d.field, borderWidth: b.hairline, borderColor: c.gold, borderRadius: r.small, paddingHorizontal: sp.large, color: c.white, backgroundColor: c.backgroundDeep, fontSize: ty.size.body, fontFamily: ty.family.body },
    error: { color: c.white, backgroundColor: c.modeRed, borderRadius: r.small, padding: sp.small, fontFamily: ty.family.body },
    fieldLabel: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.caption, letterSpacing: ty.tracking.label, fontWeight: ty.weight.black, marginBottom: -sp.small },
    codeInput: { fontFamily: ty.family.display, fontSize: ty.size.section, letterSpacing: ty.tracking.label, textAlign: 'center' },
    inlineLink: { color: c.goldLight, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold, textAlign: 'center', paddingVertical: sp.xsmall },
    backLink: { color: c.goldLight, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold, paddingVertical: sp.xsmall },
    demoNote: { color: c.white, fontFamily: ty.family.body, fontSize: ty.size.caption, textAlign: 'center', lineHeight: ty.lineHeight.compact },
    authLinks: { flexDirection: 'row', justifyContent: 'space-around', gap: sp.large },
    appHeader: { minHeight: d.header, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: sp.small, borderBottomWidth: b.raised, borderBottomColor: c.modeRed },
    profilePill: { backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.standard, borderRadius: r.capsule, paddingHorizontal: sp.small, paddingVertical: sp.xsmall, flexDirection: 'row', alignItems: 'center', gap: sp.small },
    profileInitial: { width: d.avatar, height: d.avatar, lineHeight: ty.lineHeight.title, textAlign: 'center', overflow: 'hidden', borderRadius: r.capsule, color: c.ink, backgroundColor: c.goldLight, fontFamily: ty.family.display, fontWeight: ty.weight.black, paddingTop: sp.xsmall },
    profileName: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.caption, fontWeight: ty.weight.black },
    wallet: { backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.standard, borderRadius: r.capsule, paddingHorizontal: sp.large, paddingVertical: sp.medium, gap: sp.xsmall },
    walletLabel: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.micro, letterSpacing: ty.tracking.label, fontWeight: ty.weight.black },
    balance: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.title, fontWeight: ty.weight.black },
    coinUnit: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.caption, letterSpacing: ty.tracking.compact },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: sp.small },
    smallGold: { paddingHorizontal: sp.medium, paddingVertical: sp.small, backgroundColor: c.goldLight, borderRadius: r.small, borderBottomWidth: b.raised, borderBottomColor: c.gold },
    smallGoldText: { color: c.ink, fontFamily: ty.family.display, fontSize: ty.size.caption, fontWeight: ty.weight.black },
    themeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: sp.small },
    themeChip: { borderWidth: b.hairline, borderRadius: r.capsule, paddingVertical: sp.xsmall, paddingHorizontal: sp.small, backgroundColor: c.panel },
    themeChipText: { color: c.white, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold, fontSize: ty.size.caption },
    themeChipSelected: { color: c.ink },
    themePicker: { flexDirection: 'row', flexWrap: 'wrap', gap: sp.xsmall },
    themeChoice: { paddingHorizontal: sp.small, paddingVertical: sp.small, borderWidth: b.hairline, borderColor: c.gold, borderRadius: r.small, backgroundColor: c.backgroundDeep },
    themeChoiceText: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.caption, fontWeight: ty.weight.extraBold },
    practiceBlock: { borderWidth: b.standard, borderColor: c.gold, borderRadius: r.medium, padding: sp.medium, gap: sp.small, backgroundColor: c.panel },
    practiceTag: { color: c.goldLight, fontFamily: ty.family.display, fontWeight: ty.weight.black, fontSize: ty.size.caption, letterSpacing: ty.tracking.label },
    paperDescription: { color: c.white, fontFamily: ty.family.body, lineHeight: ty.lineHeight.body },
    tableCard: { width: '100%', backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.hairline, borderLeftWidth: b.buttonEdge, borderRadius: r.medium, padding: sp.medium, gap: sp.small, ...designTokens.shadow.panel },
    tableCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: sp.small },
    tableTitleBlock: { flex: 1, gap: sp.xsmall },
    tableName: { color: c.white, fontFamily: ty.family.display, fontSize: ty.size.section },
    tableVenue: { color: c.white, fontFamily: ty.family.body, fontSize: ty.size.caption, fontWeight: ty.weight.extraBold },
    tableBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: sp.xsmall },
    paperMeta: { color: c.white, backgroundColor: c.backgroundDeep, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.small, paddingHorizontal: sp.small, paddingVertical: sp.xsmall, fontSize: ty.size.micro, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold },
    seatDots: { flexDirection: 'row', gap: sp.xsmall },
    seatDot: { width: sp.small, height: sp.small, borderRadius: r.capsule, backgroundColor: c.toggleOff },
    seatDotFilled: { backgroundColor: c.goldLight },
    modeTiles: { flexDirection: 'row', gap: sp.small, justifyContent: 'space-between' },
    modeTile: { flex: 1, minHeight: d.webPhoneWidth * 0.36, borderWidth: b.raised, borderBottomWidth: b.buttonEdge, borderBottomColor: c.scrim, borderRadius: r.medium, padding: sp.small, alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden', ...designTokens.shadow.panel },
    modeArt: { flex: 1, width: '100%', minHeight: d.webPhoneWidth * 0.23, alignItems: 'center', justifyContent: 'center' },
    modeCard: { position: 'absolute', width: d.webPhoneWidth * 0.105, height: d.webPhoneWidth * 0.15, borderRadius: r.small, borderWidth: b.hairline, borderColor: c.gold, backgroundColor: c.cardFace, justifyContent: 'flex-start', padding: sp.xsmall, ...designTokens.shadow.card },
    modeCardLeft: { left: '23%', top: '23%', transform: [{ rotate: '-14deg' }] },
    modeCardRight: { right: '23%', top: '15%', transform: [{ rotate: '12deg' }] },
    modePip: { fontFamily: ty.family.card, fontSize: ty.size.caption, fontWeight: ty.weight.black },
    modeChip: { position: 'absolute', right: '19%', bottom: '6%', width: d.seatAvatar, height: d.seatAvatar, borderRadius: r.capsule, backgroundColor: c.goldLight, borderWidth: b.raised, borderColor: c.gold, alignItems: 'center', justifyContent: 'center', ...designTokens.shadow.card },
    modeChipCenter: { width: sp.medium, height: sp.medium, borderRadius: r.capsule, borderWidth: b.hairline, borderColor: c.gold },
    modeTitle: { color: c.white, fontFamily: ty.family.display, fontSize: ty.size.caption, fontWeight: ty.weight.black, letterSpacing: ty.tracking.compact, textAlign: 'center' },
    bottomNav: { flexDirection: 'row', gap: sp.xsmall, marginTop: sp.xsmall, backgroundColor: c.panel, borderWidth: b.hairline, borderColor: c.gold, borderRadius: r.medium, padding: sp.xsmall },
    navItem: { flex: 1, borderRadius: r.small, paddingVertical: sp.medium, alignItems: 'center' },
    navSelected: { backgroundColor: c.goldLight },
    navText: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.micro, fontWeight: ty.weight.extraBold },
    navTextSelected: { color: c.ink },
    packCard: { backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.medium, padding: sp.medium, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    packAmount: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.section, fontWeight: ty.weight.black },
    packBonus: { color: c.white, fontFamily: ty.family.body, fontSize: ty.size.caption },
    packRight: { alignItems: 'flex-end', gap: sp.small },
    packPrice: { color: c.white, fontFamily: ty.family.heading, fontWeight: ty.weight.black },
    packBuy: { backgroundColor: c.goldLight, borderRadius: r.small, borderBottomWidth: b.raised, borderBottomColor: c.gold, paddingHorizontal: sp.large, paddingVertical: sp.small },
    packBuyText: { color: c.ink, fontFamily: ty.family.display, fontSize: ty.size.caption, fontWeight: ty.weight.black },
    demoToast: { color: c.white, backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.small, padding: sp.small, textAlign: 'center', fontFamily: ty.family.heading, fontSize: ty.size.caption, fontWeight: ty.weight.extraBold },
    settingRow: { minHeight: d.touchTarget, borderBottomWidth: b.hairline, borderBottomColor: withAlpha(c.white, '33'), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: sp.small },
    settingName: { color: c.white, fontFamily: ty.family.body, fontWeight: ty.weight.semibold },
    arrow: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.section },
    version: { color: c.white, textAlign: 'center', fontFamily: ty.family.body, fontSize: ty.size.caption, paddingVertical: sp.small },
    backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: d.panelGutter, backgroundColor: withAlpha(c.scrim, 'CC') },
    modalScroll: { width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center' },
    modalPanel: { width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', maxHeight: '92%', backgroundColor: c.panel, borderColor: c.gold, borderWidth: b.standard, borderRadius: r.panel, paddingHorizontal: sp.large, paddingTop: sp.large, paddingBottom: sp.large, gap: sp.medium, ...designTokens.shadow.panel },
    grabber: { display: 'none' },
    stepper: { gap: sp.small },
    stepLabel: { color: c.white, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold },
    stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: sp.small },
    stepValue: { color: c.goldLight, fontFamily: ty.family.display, fontWeight: ty.weight.black, fontSize: ty.size.section },
    choiceGroup: { gap: sp.small },
    segmentedChoices: { flexDirection: 'row', gap: sp.small },
    segmentChoice: { flex: 1, minHeight: d.touchTarget, borderRadius: r.small, borderWidth: b.hairline, borderColor: c.gold, backgroundColor: c.backgroundDeep, alignItems: 'center', justifyContent: 'center' },
    segmentChoiceSelected: { backgroundColor: c.goldLight, borderColor: c.gold },
    segmentChoiceText: { color: c.white, fontFamily: ty.family.display, fontSize: ty.size.section, fontWeight: ty.weight.black },
    segmentChoiceTextSelected: { color: c.ink },
    goldText: { color: c.goldLight, fontFamily: ty.family.display, fontWeight: ty.weight.black },
    lobbyScreen: { flexGrow: 1, justifyContent: 'flex-start', paddingTop: sp.xxlarge, paddingBottom: sp.xlarge, paddingHorizontal: d.screenGutter, gap: sp.xlarge, overflow: 'hidden' },
    lobbyGlow: { display: 'none' },
    lobbyPanel: { width: '100%', maxWidth: d.webPhoneWidth, alignSelf: 'center', backgroundColor: c.panel, borderRadius: r.panel, padding: sp.large, gap: sp.medium, borderWidth: b.standard, borderColor: c.gold, ...designTokens.shadow.panel },
    codeTile: { backgroundColor: c.backgroundDeep, borderRadius: r.medium, borderWidth: b.standard, borderColor: c.gold, padding: sp.medium, gap: sp.xsmall },
    code: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.display, letterSpacing: ty.tracking.label, textAlign: 'center' },
    copyHint: { color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.micro, textAlign: 'center', letterSpacing: ty.tracking.label, fontWeight: ty.weight.extraBold },
    settingsStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: sp.small },
    setting: { overflow: 'hidden', backgroundColor: c.backgroundDeep, borderColor: c.gold, borderWidth: b.hairline, borderRadius: r.capsule, paddingHorizontal: sp.small, paddingVertical: sp.xsmall, color: c.white, fontFamily: ty.family.heading, fontSize: ty.size.micro, letterSpacing: ty.tracking.compact, fontWeight: ty.weight.black },
    playersHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    playerCount: { color: c.goldLight, fontFamily: ty.family.display, fontWeight: ty.weight.black, backgroundColor: c.backgroundDeep, paddingHorizontal: sp.small, paddingVertical: sp.xsmall, borderRadius: r.capsule },
    seatList: { gap: sp.xsmall },
    member: { flexDirection: 'row', alignItems: 'center', gap: sp.small, minHeight: d.touchTarget, borderBottomWidth: b.hairline },
    openSeat: { flexDirection: 'row', alignItems: 'center', gap: sp.small, minHeight: d.touchTarget, borderBottomWidth: b.hairline },
    openSeatMark: { width: d.compactControl, height: d.compactControl, borderRadius: r.capsule, borderWidth: b.hairline, alignItems: 'center', justifyContent: 'center' },
    openSeatPlus: { color: c.goldLight, fontFamily: ty.family.display, fontSize: ty.size.section, lineHeight: ty.lineHeight.body },
    openSeatText: { color: c.white, fontFamily: ty.family.body, fontWeight: ty.weight.semibold },
    dot: { width: sp.small, height: sp.small, borderRadius: r.capsule },
    online: { backgroundColor: c.toggleOn },
    offline: { backgroundColor: c.toggleOff },
    memberName: { color: c.white, fontFamily: ty.family.body, fontWeight: ty.weight.semibold, flex: 1 },
    points: { color: c.goldLight, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold },
    waiting: { color: c.goldLight, fontFamily: ty.family.heading, fontWeight: ty.weight.extraBold, textAlign: 'center', padding: sp.medium },
  }),
};
