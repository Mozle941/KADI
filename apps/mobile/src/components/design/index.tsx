import React, { type PropsWithChildren, type ReactNode, useState } from 'react';
import {
  Platform, Pressable, StyleSheet, Text, TextInput, View,
  type AccessibilityRole, type PressableProps, type TextInputProps, type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Ellipse } from 'react-native-svg';

export type ThemeKey = 'prison' | 'casino' | 'military' | 'ranch';
export type SeatShape = 'square' | 'circle' | 'rounded';
export interface ThemeTokens {
  readonly accent: string; readonly accentLight: string; readonly accentShadow: string;
  readonly background: string; readonly backgroundDeep: string; readonly foreground: string;
  readonly primaryText: string; readonly mutedText: string; readonly border: string;
  readonly felt: string; readonly feltDeep: string; readonly rail: string;
  readonly cardBack: string; readonly pattern: 'bars' | 'crosshatch' | 'camo' | 'stable';
  readonly seatShape: SeatShape; readonly motif: 'bars' | 'diamond' | 'star' | 'horseshoe';
}
export const themeTokens: Readonly<Record<ThemeKey, ThemeTokens>> = {
  prison: { accent:'#ff9a3c',accentLight:'#e5701a',accentShadow:'#7a3a08',background:'#343b42',backgroundDeep:'#14171b',foreground:'#f6ecd6',primaryText:'#cfd6dd',mutedText:'#aab3bc',border:'#aab3bc',felt:'#5d6e63',feltDeep:'#34413a',rail:'#6f7a85',cardBack:'#59626c',pattern:'bars',seatShape:'square',motif:'bars' },
  casino: { accent:'#ffd66b',accentLight:'#f5a623',accentShadow:'#8a4a10',background:'#7a1428',backgroundDeep:'#1d050b',foreground:'#f6ecd6',primaryText:'#f0cfd2',mutedText:'#d8a9b0',border:'#d8a9b0',felt:'#1f8a57',feltDeep:'#0b4129',rail:'#5a2a14',cardBack:'#8a1530',pattern:'crosshatch',seatShape:'circle',motif:'diamond' },
  military: { accent:'#e6c84f',accentLight:'#c9a22a',accentShadow:'#5a4a10',background:'#3a4527',backgroundDeep:'#222a16',foreground:'#f6ecd6',primaryText:'#dfe3c9',mutedText:'#c3c8a8',border:'#c3c8a8',felt:'#8b8a58',feltDeep:'#5b5c36',rail:'#3b3321',cardBack:'#5d6a3a',pattern:'camo',seatShape:'rounded',motif:'star' },
  ranch: { accent:'#f0b84a',accentLight:'#d98a1f',accentShadow:'#6e3d0a',background:'#6a4222',backgroundDeep:'#3a2110',foreground:'#f6ecd6',primaryText:'#f0d9bb',mutedText:'#d4b78f',border:'#d4b78f',felt:'#b07a43',feltDeep:'#7a4c24',rail:'#3a2210',cardBack:'#7a4c24',pattern:'stable',seatShape:'circle',motif:'horseshoe' },
};

export interface AppFrameProps extends ViewProps { web?: boolean; }
export function AppFrame({ children, style, web = Platform.OS === 'web', ...props }: PropsWithChildren<AppFrameProps>): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return <View {...props} style={[styles.frame, web ? styles.webFrame : { paddingTop: insets.top, paddingBottom: insets.bottom }, style]}>{children}</View>;
}
export function ScreenBackground({ children, style, theme = 'casino', ...props }: PropsWithChildren<ViewProps & { theme?: ThemeKey }>): React.JSX.Element {
  const t = themeTokens[theme];
  return <View {...props} style={[styles.screenBackground, { backgroundColor: t.backgroundDeep }, style]}>
    <View pointerEvents="none" style={[styles.glow, { backgroundColor: t.background }]} />
    <Text accessibilityElementsHidden style={styles.watermark}>♠</Text>{children}
  </View>;
}
export function RoomBackground({ children, theme, style, ...props }: PropsWithChildren<ViewProps & { theme: ThemeKey }>): React.JSX.Element {
  const t = themeTokens[theme];
  return <View {...props} style={[styles.roomBackground, { backgroundColor: t.backgroundDeep }, style]}>
    {t.pattern === 'bars' && <View pointerEvents="none" style={styles.barPattern} />}
    {t.pattern === 'crosshatch' && <View pointerEvents="none" style={styles.crossPattern}><View style={styles.diagonal} /><View style={[styles.diagonal, styles.diagonalReverse]} /></View>}
    {t.pattern === 'camo' && <View pointerEvents="none" style={styles.camo}><View style={styles.blobOne}/><View style={styles.blobTwo}/><View style={styles.blobThree}/></View>}
    {t.pattern === 'stable' && <View pointerEvents="none" style={styles.stablePattern}><View style={styles.stableRail}/><View style={[styles.stableRail,{left:'66%'}]}/></View>}
    {children}
  </View>;
}
interface ButtonProps extends Omit<PressableProps, 'children'> { label: string; children?: ReactNode; compact?: boolean; }
function ButtonBase({ label, children, compact, style, accessibilityRole, ...props }: ButtonProps & { outlined?: boolean }): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  const outlined = (props as ButtonProps & { outlined?: boolean }).outlined === true;
  return <Pressable {...props} accessibilityRole={accessibilityRole ?? 'button'} accessibilityLabel={label} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.button, compact && styles.compactButton, outlined ? styles.outlineButton : styles.primaryButton, pressed && styles.pressed, focused && styles.focused, typeof style === 'function' ? style({ pressed }) : style]}>
    {outlined ? <Text style={[styles.buttonText, styles.outlineText]}>{children ?? label}</Text> : <LinearGradient colors={['#ffd66b', '#f5a623']} style={styles.buttonGradient}><Text style={styles.buttonText}>{children ?? label}</Text></LinearGradient>}
  </Pressable>;
}
export function PrimaryButton(props: ButtonProps): React.JSX.Element { return <ButtonBase {...props} />; }
export function OutlineButton(props: ButtonProps): React.JSX.Element { return <ButtonBase {...props} outlined />; }
export interface TextFieldProps extends TextInputProps { label: string; }
export function TextField({ label, style, onFocus, onBlur, ...props }: TextFieldProps): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  return <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} placeholderTextColor={props.placeholderTextColor ?? '#b895b5'} onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }} style={[styles.field, focused && styles.fieldFocused, style]} />;
}
export function ScreenHeader({ title, onBack, right, theme = 'casino' }: { title: string; onBack?: () => void; right?: ReactNode; theme?: ThemeKey }): React.JSX.Element {
  const t = themeTokens[theme];
  return <View style={styles.header}>{onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={({pressed})=>[styles.backButton,{borderColor:t.accent},pressed&&styles.pressed]}><Text style={{color:t.accent,fontSize:24}}>‹</Text></Pressable> : <View style={styles.headerSpacer}/>}<Text numberOfLines={1} style={[styles.headerTitle,{color:t.accent}]}>{title}</Text><View style={styles.headerRight}>{right}</View></View>;
}
export function CoinPill({ amount, label = 'Coins' }: { amount: string | number; label?: string }): React.JSX.Element {
  return <View accessibilityRole="text" accessibilityLabel={`${amount} ${label}`} style={styles.coin}><View style={styles.coinDot}/><Text style={styles.coinText}>{amount}</Text></View>;
}
export function Avatar({ label, color = '#ffd66b', size = 40, theme = 'casino', accessibilityLabel }: { label: string; color?: string; size?: number; theme?: ThemeKey; accessibilityLabel?: string }): React.JSX.Element {
  const shape = themeTokens[theme].seatShape;
  return <View accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? label} style={[styles.avatar,{width:size,height:size,backgroundColor:color,borderRadius:shape==='square'?8:shape==='rounded'?size*0.3:size/2}]}><Text style={styles.avatarText}>{label}</Text></View>;
}
export function EllipseTable({ theme, style, children }: PropsWithChildren<{ theme: ThemeKey; style?: ViewProps['style'] }>): React.JSX.Element {
  const t = themeTokens[theme];
  return <View accessibilityRole="image" accessibilityLabel={`${theme} game table`} style={[styles.tableOuter,{shadowColor:'#1a0520'},style]}>
    <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Ellipse cx="50%" cy="50%" rx="49%" ry="49%" fill={t.accent} />
      <Ellipse cx="50%" cy="50%" rx="46.5%" ry="45.5%" fill={t.rail} />
      <Ellipse cx="50%" cy="50%" rx="40.5%" ry="36.5%" fill={t.felt} />
    </Svg>
    <Text accessibilityElementsHidden style={styles.tableMotif}>{({bars:'Ⅲ',diamond:'◇',star:'☆',horseshoe:'∩'} as const)[t.motif]}</Text>
    <View style={styles.tableChildren}>{children}</View>
  </View>;
}
export function ThemeCardBack({ theme, width = 104 }: { theme: ThemeKey; width?: number }): React.JSX.Element {
  const t = themeTokens[theme];
  return <View accessibilityRole="image" accessibilityLabel={`${theme} card back`} style={[styles.cardBack,{width,height:width*1.42,backgroundColor:t.cardBack,borderColor:t.accent}]}><Text style={[styles.cardMotif,{color:'#f6ecd6'}]}>{({bars:'Ⅲ',diamond:'◇',star:'☆',horseshoe:'∩'} as const)[t.motif]}</Text></View>;
}

const styles = StyleSheet.create({
  frame:{flex:1,minHeight:'100%',overflow:'hidden',backgroundColor:'#240826'},webFrame:{width:'100%',maxWidth:430,alignSelf:'center'},screenBackground:{flex:1,overflow:'hidden',paddingHorizontal:28,paddingTop:56,paddingBottom:36},glow:{position:'absolute',top:-100,left:'-15%',width:'130%',height:410,borderRadius:300,opacity:.62},watermark:{position:'absolute',right:-36,top:140,fontSize:280,lineHeight:300,color:'#f6ecd6',opacity:.06},roomBackground:{flex:1,overflow:'hidden'},barPattern:{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:'transparent',borderLeftWidth:0,borderRightWidth:0},crossPattern:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:.12,overflow:'hidden'},diagonal:{position:'absolute',width:'180%',height:2,backgroundColor:'#fff',top:'48%',left:'-40%',transform:[{rotate:'35deg'}]},diagonalReverse:{transform:[{rotate:'-35deg'}]},camo:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:.28},blobOne:{position:'absolute',top:'22%',left:'10%',width:150,height:70,borderRadius:80,backgroundColor:'#687446'},blobTwo:{position:'absolute',top:'55%',right:'4%',width:130,height:72,borderRadius:80,backgroundColor:'#414e2e'},blobThree:{position:'absolute',bottom:'5%',left:'24%',width:120,height:60,borderRadius:80,backgroundColor:'#737d4a'},stablePattern:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:.2},stableRail:{position:'absolute',top:0,bottom:0,left:'30%',width:3,backgroundColor:'#090806'},button:{minHeight:56,borderRadius:16,justifyContent:'center',alignItems:'center',paddingHorizontal:20,overflow:'hidden'},buttonGradient:{...StyleSheet.absoluteFill,justifyContent:'center',alignItems:'center'},compactButton:{minHeight:44,alignSelf:'flex-start'},primaryButton:{backgroundColor:'#ffd66b',borderBottomWidth:4,borderBottomColor:'#8a4a10'},outlineButton:{backgroundColor:'transparent',borderWidth:1.5,borderStyle:'dashed',borderColor:'#c9a9c6'},pressed:{opacity:.78,transform:[{scale:.985}]},focused:{borderWidth:2,borderColor:'#ffd66b'},buttonText:{fontSize:17,fontWeight:'900',color:'#2b1430'},outlineText:{color:'#f6ecd6'},field:{height:52,borderRadius:14,borderWidth:1.5,borderStyle:'dashed',borderColor:'#c9a9c6',backgroundColor:'rgba(255,255,255,0.08)',color:'#f6ecd6',paddingHorizontal:16,fontSize:16},fieldFocused:{borderStyle:'solid',borderColor:'#ffd66b',borderWidth:2},header:{minHeight:52,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},backButton:{width:44,height:44,borderRadius:22,borderWidth:1.5,alignItems:'center',justifyContent:'center'},headerSpacer:{width:44,height:44},headerTitle:{flex:1,textAlign:'center',fontSize:28,fontWeight:'900'},headerRight:{minWidth:44,alignItems:'flex-end'},coin:{minHeight:36,flexDirection:'row',alignItems:'center',gap:6,borderRadius:999,borderWidth:1.5,borderColor:'rgba(255,214,107,0.4)',backgroundColor:'rgba(255,255,255,0.1)',paddingHorizontal:12,paddingVertical:6},coinDot:{width:16,height:16,borderRadius:8,backgroundColor:'#ffd66b',borderWidth:3,borderColor:'#f5a623'},coinText:{color:'#ffd66b',fontWeight:'900'},avatar:{alignItems:'center',justifyContent:'center'},avatarText:{color:'#2b1430',fontSize:16,fontWeight:'900'},tableOuter:{width:'100%',aspectRatio:1.55,justifyContent:'center',alignItems:'center',overflow:'hidden',shadowOffset:{width:0,height:10},shadowOpacity:.45,shadowRadius:0,elevation:6},tableChildren:{...StyleSheet.absoluteFill,justifyContent:'center',alignItems:'center'},tableMotif:{position:'absolute',fontSize:92,color:'rgba(246,236,214,0.2)'},cardBack:{borderRadius:12,borderWidth:2,padding:8,alignItems:'center',justifyContent:'center',shadowColor:'#1a0520',shadowOffset:{width:0,height:6},shadowOpacity:.55,shadowRadius:0,elevation:5},cardMotif:{fontSize:48,fontWeight:'900'},
});
