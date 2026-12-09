import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import {
  AVATAR_STATE_LABELS_ES,
  EMOTION_LABELS_ES,
  getAvatarStyleMeta,
  getExpressionGeometry,
} from '../domain/avatarConfig';
import type {
  AvatarState,
  AvatarStyle,
  TutorEmotion,
} from '../domain/types';
import {
  useAppTheme,
  useThemedStyles,
  type ThemeColors,
} from '../theme/colors';

const AVATAR_PORTRAIT: Record<AvatarStyle, ImageSourcePropType> = {
  alex: require('../../assets/avatars/alex.png'),
  maya: require('../../assets/avatars/maya.png'),
  nova: require('../../assets/avatars/nova.png'),
};

interface TutorAvatarProps {
  style: AvatarStyle;
  state: AvatarState;
  emotion: TutorEmotion;
  audioLevel?: number;
  size?: 'compact' | 'preview' | 'hero';
  showMeta?: boolean;
}

/**
 * Stitch 3D-clay Tutor Avatar with live reactive frame for idle, listening, thinking & speaking states.
 */
export function TutorAvatar({
  style,
  state,
  emotion,
  audioLevel = 0,
  size = 'compact',
  showMeta = true,
}: TutorAvatarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const [waveTick, setWaveTick] = useState(0);

  useEffect(() => {
    if (state === 'idle') {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);
      return;
    }

    const targetScale =
      state === 'speaking' ? 1.045 : state === 'listening' ? 1.055 : 1.025;
    const period = state === 'speaking' ? 280 : 620;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: targetScale,
          duration: period,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: period,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim, state]);

  useEffect(() => {
    if (state !== 'speaking') {
      setWaveTick(0);
      return;
    }
    const timer = setInterval(() => {
      setWaveTick((prev) => (prev + 1) % 6);
    }, 150);
    return () => clearInterval(timer);
  }, [state]);

  const meta = getAvatarStyleMeta(style);
  const effectiveEmotion: TutorEmotion =
    state === 'thinking' ? 'thinking' : emotion;
  const expr = getExpressionGeometry(state, effectiveEmotion, false, waveTick);

  const pxSize = size === 'hero' ? 86 : size === 'preview' ? 78 : 48;
  const radius = size === 'hero' ? 22 : size === 'preview' ? 20 : 14;

  const pillBg =
    effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
      ? colors.warningSoft
      : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
        ? colors.successSoft
        : colors.accentSoft;
  const pillColor =
    effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
      ? colors.warningText
      : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
        ? colors.successText
        : colors.accentText;

  const barHeights = [0.45, 0.8, 1.0, 0.72, 0.5].map((base, idx) => {
    const wave = ((waveTick + idx) % 3) * 0.16;
    const boost = Math.min(0.4, audioLevel * 0.6);
    return Math.max(4, Math.round(Math.min(1, base * 0.65 + wave + boost) * 12));
  });

  if (size === 'hero') {
    return (
      <Animated.View
        style={[
          styles.frameOuter,
          {
            width: pxSize,
            height: pxSize,
            borderRadius: radius,
            borderColor: state === 'idle' ? 'rgba(255,255,255,0.28)' : expr.ringColor,
            transform: [{ scale: pulseAnim }],
          },
        ]}
      >
        <Image
          source={AVATAR_PORTRAIT[style] ?? AVATAR_PORTRAIT.alex}
          style={[styles.portraitImg, { borderRadius: radius - 2 }]}
          resizeMode="cover"
          accessibilityLabel={`Avatar ${meta.name}`}
        />
        {state === 'speaking' ? (
          <View style={styles.wavePill}>
            {barHeights.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  { height: h, backgroundColor: colors.successSoft },
                ]}
              />
            ))}
          </View>
        ) : null}
      </Animated.View>
    );
  }

  return (
    <View
      style={[
        styles.wrapper,
        size === 'preview' ? styles.wrapperPreview : styles.wrapperCompact,
      ]}
    >
      <Animated.View
        style={[
          styles.frameOuter,
          {
            width: pxSize,
            height: pxSize,
            borderRadius: radius,
            borderColor:
              state === 'idle' ? colors.border : expr.ringColor,
            transform: [{ scale: pulseAnim }],
          },
        ]}
      >
        <Image
          source={AVATAR_PORTRAIT[style] ?? AVATAR_PORTRAIT.alex}
          style={[styles.portraitImg, { borderRadius: radius - 2 }]}
          resizeMode="cover"
          accessibilityLabel={`Avatar ${meta.name}`}
        />
        {state === 'speaking' ? (
          <View style={styles.wavePill}>
            {barHeights.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  { height: h, backgroundColor: colors.success },
                ]}
              />
            ))}
          </View>
        ) : null}
        {state === 'listening' ? (
          <View style={[styles.liveDot, { backgroundColor: colors.danger }]} />
        ) : null}
      </Animated.View>

      {showMeta ? (
        size === 'compact' ? (
          <View style={styles.compactMetaRow}>
            <Text style={styles.nameText}>{meta.name}</Text>
            <View style={[styles.emotionPill, { backgroundColor: pillBg }]}>
              <Text style={[styles.emotionText, { color: pillColor }]}>
                {EMOTION_LABELS_ES[effectiveEmotion]}
              </Text>
            </View>
            <Text style={styles.compactStateText} numberOfLines={1}>
              {AVATAR_STATE_LABELS_ES[state]}
            </Text>
          </View>
        ) : (
          <View style={[styles.metaCol, styles.metaColCentered]}>
            <View style={styles.nameRow}>
              <Text style={styles.nameText}>{meta.name}</Text>
              <View style={[styles.emotionPill, { backgroundColor: pillBg }]}>
                <Text style={[styles.emotionText, { color: pillColor }]}>
                  {EMOTION_LABELS_ES[effectiveEmotion]}
                </Text>
              </View>
            </View>
            <Text style={styles.stateText}>
              {AVATAR_STATE_LABELS_ES[state]}
            </Text>
          </View>
        )
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      backgroundColor: colors.surface1,
    },
    wrapperCompact: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
    },
    wrapperPreview: {
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 18,
    },
    frameOuter: {
      borderWidth: 2,
      overflow: 'hidden',
      backgroundColor: '#6B21A8',
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
    },
    portraitImg: {
      width: '100%',
      height: '100%',
    },
    wavePill: {
      position: 'absolute',
      bottom: 4,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 2,
      backgroundColor: 'rgba(16, 20, 21, 0.72)',
      borderRadius: 999,
      paddingHorizontal: 6,
      paddingVertical: 3,
    },
    waveBar: {
      width: 2.5,
      borderRadius: 999,
    },
    liveDot: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 9,
      height: 9,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: '#FFFFFF',
    },
    compactMetaRow: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    compactStateText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      flex: 1,
    },
    metaCol: {
      flex: 1,
      gap: 2,
    },
    metaColCentered: {
      flex: 0,
      alignItems: 'center',
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    nameText: {
      color: colors.textPrimary,
      fontSize: 13.5,
      fontWeight: '800',
    },
    emotionPill: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    emotionText: {
      fontSize: 10.5,
      fontWeight: '800',
    },
    stateText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
  });
