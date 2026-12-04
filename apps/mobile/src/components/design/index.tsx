import React, { type PropsWithChildren, type ReactNode, useState } from 'react';
import {
  Platform, Pressable, StyleSheet, Text, TextInput, View,
  type AccessibilityRole, type PressableProps, type TextInputProps, type ViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Ellipse } from 'react-native-svg';
import { designTokens, themeOptions, themeTokens, withAlpha } from './theme';
import type { ThemeKey, ThemeTokens, ThemeOption, SeatShape, TableShape, EnvironmentPattern, TableMotif } from './theme';
export { designTokens, themeOptions, themeTokens, withAlpha } from './theme';
export type { ThemeKey, ThemeTokens, ThemeOption, SeatShape, TableShape, EnvironmentPattern, TableMotif } from './theme';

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
    {t.pattern === 'ice' && <View pointerEvents="none" style={styles.barPattern} />}
    {(t.pattern === 'foliage' || t.pattern === 'diamonds' || t.pattern === 'water') && <View pointerEvents="none" style={styles.crossPattern}><View style={styles.diagonal} /><View style={[styles.diagonal, styles.diagonalReverse]} /></View>}
    {t.pattern === 'sand' && <View pointerEvents="none" style={styles.camo}><View style={styles.blobOne}/><View style={styles.blobTwo}/><View style={styles.blobThree}/></View>}
    {t.pattern === 'wood' && <View pointerEvents="none" style={styles.stablePattern}><View style={styles.stableRail}/><View style={[styles.stableRail,{left:'66%'}]}/></View>}
    {children}
  </View>;
}
interface ButtonProps extends Omit<PressableProps, 'children'> { label: string; children?: ReactNode; compact?: boolean; }
function ButtonBase({ label, children, compact, style, accessibilityRole, ...props }: ButtonProps & { outlined?: boolean }): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  const outlined = (props as ButtonProps & { outlined?: boolean }).outlined === true;
  return <Pressable {...props} accessibilityRole={accessibilityRole ?? 'button'} accessibilityLabel={label} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.button, compact && styles.compactButton, outlined ? styles.outlineButton : styles.primaryButton, pressed && styles.pressed, focused && styles.focused, typeof style === 'function' ? style({ pressed }) : style]}>
    {outlined ? <Text style={[styles.buttonText, styles.outlineText]}>{children ?? label}</Text> : <LinearGradient colors={designTokens.gradient.goldButton} style={styles.buttonGradient}><Text style={styles.buttonText}>{children ?? label}</Text></LinearGradient>}
  </Pressable>;
}
export function PrimaryButton(props: ButtonProps): React.JSX.Element { return <ButtonBase {...props} />; }
export function OutlineButton(props: ButtonProps): React.JSX.Element { return <ButtonBase {...props} outlined />; }
export interface TextFieldProps extends TextInputProps { label: string; }
export function TextField({ label, style, onFocus, onBlur, ...props }: TextFieldProps): React.JSX.Element {
  const [focused, setFocused] = useState(false);
  return <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} placeholderTextColor={props.placeholderTextColor ?? designTokens.colors.gold} onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }} style={[styles.field, focused && styles.fieldFocused, style]} />;
}
export function ScreenHeader({ title, onBack, right, theme = 'casino' }: { title: string; onBack?: () => void; right?: ReactNode; theme?: ThemeKey }): React.JSX.Element {
  const t = themeTokens[theme];
  return <View style={styles.header}>{onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={({pressed})=>[styles.backButton,{borderColor:t.accent},pressed&&styles.pressed]}><Text style={{color:t.accent,fontSize:designTokens.typography.size.display}}>‹</Text></Pressable> : <View style={styles.headerSpacer}/>}<Text numberOfLines={1} style={[styles.headerTitle,{color:t.accent}]}>{title}</Text><View style={styles.headerRight}>{right}</View></View>;
}
export function CoinPill({ amount, label = 'Coins' }: { amount: string | number; label?: string }): React.JSX.Element {
  return <View accessibilityRole="text" accessibilityLabel={`${amount} ${label}`} style={styles.coin}><View style={styles.coinDot}/><Text style={styles.coinText}>{amount}</Text></View>;
}
export function Avatar({ label, color = designTokens.colors.goldLight, size = designTokens.dimensions.avatar, theme = 'casino', accessibilityLabel }: { label: string; color?: string; size?: number; theme?: ThemeKey; accessibilityLabel?: string }): React.JSX.Element {
  const shape = themeTokens[theme].seatShape;
  return <View accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? label} style={[styles.avatar,{width:size,height:size,backgroundColor:color,borderRadius:shape==='square'?designTokens.radius.small:shape==='rounded'?size*0.3:size/2}]}><Text style={styles.avatarText}>{label}</Text></View>;
}
export function EllipseTable({ theme, style, children }: PropsWithChildren<{ theme: ThemeKey; style?: ViewProps['style'] }>): React.JSX.Element {
  const t = themeTokens[theme];
  return <View accessibilityRole="image" accessibilityLabel={`${theme} game table`} style={[styles.tableOuter,{shadowColor:designTokens.shadow.color},style]}>
    <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Ellipse cx="50%" cy="50%" rx="49%" ry="49%" fill={t.accent} />
      <Ellipse cx="50%" cy="50%" rx="46.5%" ry="45.5%" fill={t.rail} />
      <Ellipse cx="50%" cy="50%" rx="40.5%" ry="36.5%" fill={t.felt} />
    </Svg>
    <Text accessibilityElementsHidden style={styles.tableMotif}>{({spade:'♠',diamond:'◇',star:'☆',wave:'〰',leaf:'♣',horseshoe:'∩'} as const)[t.motif]}</Text>
    <View style={styles.tableChildren}>{children}</View>
  </View>;
}
export function ThemeCardBack({ theme, width = designTokens.dimensions.cardBackWidth }: { theme: ThemeKey; width?: number }): React.JSX.Element {
  const t = themeTokens[theme];
  return <View accessibilityRole="image" accessibilityLabel={`${theme} card back`} style={[styles.cardBack,{width,height:width*designTokens.dimensions.cardAspectRatio,backgroundColor:t.cardBack,borderColor:t.cardBackAccent}]}><Text style={[styles.cardMotif,{color:t.cardBackAccent}]}>{({spade:'♠',diamond:'◇',star:'☆',wave:'〰',leaf:'♣',horseshoe:'∩'} as const)[t.motif]}</Text></View>;
}

const c = designTokens.colors, sp = designTokens.spacing, r = designTokens.radius, d = designTokens.dimensions, ty = designTokens.typography, b = designTokens.border, sh = designTokens.shadow;
const styles = StyleSheet.create({
  frame:{flex:1,minHeight:'100%',overflow:'hidden',backgroundColor:c.menuBackground},webFrame:{width:'100%',maxWidth:d.webPhoneWidth,alignSelf:'center'},screenBackground:{flex:1,overflow:'hidden',paddingHorizontal:d.screenGutter,paddingTop:sp.xxxlarge,paddingBottom:sp.xlarge},glow:{position:'absolute',top:-sp.xxxlarge * 2,left:'-15%',width:'130%',height:sp.xxxlarge * 8,borderRadius:r.panel * 12,opacity:.62},watermark:{position:'absolute',right:-36,top:sp.xxxlarge * 3,fontSize:ty.size.hero * 6,lineHeight:ty.lineHeight.display * 7.5,color:c.white,opacity:designTokens.opacity.watermark},roomBackground:{flex:1,overflow:'hidden'},barPattern:{position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:'transparent',borderLeftWidth:0,borderRightWidth:0},crossPattern:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:designTokens.opacity.subdued * .2,overflow:'hidden'},diagonal:{position:'absolute',width:'180%',height:b.strong,backgroundColor:c.white,top:'48%',left:'-40%',transform:[{rotate:'35deg'}]},diagonalReverse:{transform:[{rotate:'-35deg'}]},camo:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:designTokens.opacity.subdued * .44},blobOne:{position:'absolute',top:'22%',left:'10%',width:sp.xxxlarge * 3,height:sp.xxxlarge + sp.xlarge,borderRadius:r.large * 4,backgroundColor:c.forestHud},blobTwo:{position:'absolute',top:'55%',right:'4%',width:sp.xxxlarge * 2 + sp.xlarge,height:sp.xxxlarge + sp.xlarge,borderRadius:r.large * 4,backgroundColor:c.forestFelt},blobThree:{position:'absolute',bottom:'5%',left:'24%',width:sp.xxxlarge * 2 + sp.xlarge,height:sp.xxxlarge + sp.small,borderRadius:r.large * 4,backgroundColor:c.modeGreen},stablePattern:{position:'absolute',top:0,right:0,bottom:0,left:0,opacity:designTokens.opacity.subdued * .31},stableRail:{position:'absolute',top:0,bottom:0,left:'30%',width:b.strong,backgroundColor:c.ink},button:{minHeight:d.control,borderRadius:r.medium,justifyContent:'center',alignItems:'center',paddingHorizontal:sp.xlarge,overflow:'hidden'},buttonGradient:{...StyleSheet.absoluteFill,justifyContent:'center',alignItems:'center'},compactButton:{minHeight:d.touchTarget,alignSelf:'flex-start'},primaryButton:{backgroundColor:c.goldLight,borderBottomWidth:b.buttonEdge,borderBottomColor:c.gold},outlineButton:{backgroundColor:'transparent',borderWidth:b.standard,borderStyle:'dashed',borderColor:c.gold},pressed:{opacity:designTokens.opacity.pressed,transform:[{scale:.985}]},focused:{borderWidth:b.strong,borderColor:c.goldLight},buttonText:{fontFamily:ty.family.display,fontSize:ty.size.control,fontWeight:ty.weight.black,color:c.ink},outlineText:{color:c.white},field:{height:d.field,borderRadius:r.card,borderWidth:b.standard,borderStyle:'dashed',borderColor:c.gold,backgroundColor:withAlpha(c.white,'14'),color:c.white,paddingHorizontal:sp.large,fontSize:ty.size.control,fontFamily:ty.family.body},fieldFocused:{borderStyle:'solid',borderColor:c.goldLight,borderWidth:b.strong},header:{minHeight:d.header,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:sp.small},backButton:{width:d.touchTarget,height:d.touchTarget,borderRadius:r.capsule,borderWidth:b.standard,alignItems:'center',justifyContent:'center'},headerSpacer:{width:d.touchTarget,height:d.touchTarget},headerTitle:{flex:1,textAlign:'center',fontSize:ty.size.title,fontFamily:ty.family.display,fontWeight:ty.weight.black},headerRight:{minWidth:d.touchTarget,alignItems:'flex-end'},coin:{minHeight:d.compactControl,flexDirection:'row',alignItems:'center',gap:sp.xsmall,borderRadius:r.capsule,borderWidth:b.standard,borderColor:withAlpha(c.goldLight,'66'),backgroundColor:withAlpha(c.white,'1A'),paddingHorizontal:sp.medium,paddingVertical:sp.xsmall},coinDot:{width:sp.large,height:sp.large,borderRadius:r.capsule,backgroundColor:c.goldLight,borderWidth:b.raised,borderColor:c.gold},coinText:{color:c.goldLight,fontFamily:ty.family.display,fontWeight:ty.weight.black},avatar:{alignItems:'center',justifyContent:'center'},avatarText:{color:c.ink,fontSize:ty.size.control,fontFamily:ty.family.display,fontWeight:ty.weight.black},tableOuter:{width:'100%',aspectRatio:d.tableAspectRatio,justifyContent:'center',alignItems:'center',overflow:'hidden',shadowOffset:sh.card.shadowOffset,shadowOpacity:sh.card.shadowOpacity,shadowRadius:sh.card.shadowRadius,elevation:sh.card.elevation},tableChildren:{...StyleSheet.absoluteFill,justifyContent:'center',alignItems:'center'},tableMotif:{position:'absolute',fontSize:ty.size.hero,color:withAlpha(c.white,'33')},cardBack:{borderRadius:r.medium,borderWidth:b.strong,padding:sp.small,alignItems:'center',justifyContent:'center',shadowColor:sh.color,shadowOffset:sh.card.shadowOffset,shadowOpacity:sh.card.shadowOpacity,shadowRadius:sh.card.shadowRadius,elevation:sh.card.elevation},cardMotif:{fontSize:ty.size.display,fontFamily:ty.family.card,fontWeight:ty.weight.black},
});
