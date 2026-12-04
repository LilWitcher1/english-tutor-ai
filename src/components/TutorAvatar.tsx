import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
} from 'react-native-svg';
import {
  AVATAR_STATE_LABELS_ES,
  EMOTION_LABELS_ES,
  getAvatarStyleMeta,
  getExpressionGeometry,
  type EyeShape,
  type MouthShape,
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

interface TutorAvatarProps {
  style: AvatarStyle;
  state: AvatarState;
  emotion: TutorEmotion;
  audioLevel?: number;
  size?: 'compact' | 'preview';
  showMeta?: boolean;
}

function renderEye(
  cx: number,
  cy: number,
  shape: EyeShape,
  isBot: boolean,
  accentColor: string,
  browOffset: number,
  tiltDeg: number
) {
  const eyeStroke = isBot ? accentColor : '#0F172A';
  const browY = cy - 11 + browOffset;

  return (
    <G>
      {!isBot ? (
        <G transform={`rotate(${tiltDeg}, ${cx}, ${browY})`}>
          <Path
            d={`M ${cx - 8} ${browY} Q ${cx} ${browY - 3} ${cx + 8} ${browY}`}
            stroke="#1E293B"
            strokeWidth={2.5}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      ) : null}

      {shape === 'closed' ? (
        <Path
          d={`M ${cx - 7} ${cy + 1} Q ${cx} ${cy + 5} ${cx + 7} ${cy + 1}`}
          stroke={eyeStroke}
          strokeWidth={2.6}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'wink' ? (
        <Path
          d={`M ${cx - 7} ${cy + 1} Q ${cx} ${cy - 4} ${cx + 7} ${cy + 1}`}
          stroke={eyeStroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'happyArc' ? (
        <Path
          d={`M ${cx - 7.5} ${cy + 2} Q ${cx} ${cy - 6} ${cx + 7.5} ${cy + 2}`}
          stroke={eyeStroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <G>
          <Circle
            cx={cx}
            cy={cy}
            r={shape === 'wide' ? 6.4 : 5.2}
            fill={eyeStroke}
          />
          <Circle
            cx={cx - 1.6}
            cy={cy - 1.8}
            r={shape === 'wide' ? 2.1 : 1.7}
            fill="#FFFFFF"
          />
        </G>
      )}
    </G>
  );
}

function renderMouth(
  shape: MouthShape,
  isBot: boolean,
  accentColor: string
) {
  const stroke = isBot ? accentColor : '#0F172A';
  const innerFill = isBot ? '#022C22' : '#7F1D1D';
  const tongueFill = isBot ? accentColor : '#FB7185';

  switch (shape) {
    case 'flat':
      return (
        <Path
          d="M 49 77 Q 60 76 71 77"
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'gentleSmile':
      return (
        <Path
          d="M 48 75 Q 60 83 72 75"
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'bigSmile':
      return (
        <Path
          d="M 45 73 Q 60 88 75 73"
          stroke={stroke}
          strokeWidth={3.1}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'smirk':
      return (
        <Path
          d="M 49 77 Q 63 83 74 71"
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'laughOpen':
      return (
        <G>
          <Path
            d="M 45 72 Q 60 72 75 72 Q 73 89 60 89 Q 47 89 45 72 Z"
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.2}
          />
          <Ellipse cx={60} cy={84} rx={7} ry={3.5} fill={tongueFill} />
        </G>
      );
    case 'surprisedO':
      return (
        <Ellipse
          cx={60}
          cy={78}
          rx={5.5}
          ry={7.5}
          fill={innerFill}
          stroke={stroke}
          strokeWidth={2.4}
        />
      );
    case 'speakSmall':
      return (
        <Ellipse
          cx={60}
          cy={77}
          rx={6}
          ry={3.2}
          fill={innerFill}
          stroke={stroke}
          strokeWidth={2.2}
        />
      );
    case 'speakMedium':
      return (
        <G>
          <Ellipse
            cx={60}
            cy={77}
            rx={8.5}
            ry={5.5}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.2}
          />
          <Ellipse cx={60} cy={80.5} rx={4.5} ry={2} fill={tongueFill} />
        </G>
      );
    case 'speakWide':
      return (
        <G>
          <Ellipse
            cx={60}
            cy={77}
            rx={10.5}
            ry={7.2}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.2}
          />
          <Ellipse cx={60} cy={81.5} rx={6} ry={2.6} fill={tongueFill} />
        </G>
      );
  }
}

export function TutorAvatar({
  style: avatarStyle,
  state,
  emotion,
  audioLevel = 0,
  size = 'compact',
  showMeta = true,
}: TutorAvatarProps) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(createStyles);
  const [isBlinking, setIsBlinking] = useState(false);
  const [mouthPhase, setMouthPhase] = useState(0);

  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Periodic natural blink timer in idle/speaking/listening/thinking
  useEffect(() => {
    let blinkTimeout: ReturnType<typeof setTimeout> | null = null;
    let loopTimer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    const scheduleBlink = () => {
      const delayMs = 2400 + Math.round(Math.random() * 1800);
      loopTimer = setTimeout(() => {
        if (!active) return;
        setIsBlinking(true);
        blinkTimeout = setTimeout(() => {
          if (!active) return;
          setIsBlinking(false);
          scheduleBlink();
        }, 140);
      }, delayMs);
    };

    scheduleBlink();
    return () => {
      active = false;
      if (loopTimer) clearTimeout(loopTimer);
      if (blinkTimeout) clearTimeout(blinkTimeout);
    };
  }, []);

  // Mouth sync cycling while tutor is actively speaking
  useEffect(() => {
    if (state !== 'speaking') {
      setMouthPhase(0);
      return;
    }

    setMouthPhase(1);
    const seq = [1, 2, 1, 3, 2, 0];
    let idx = 0;
    const interval = setInterval(() => {
      idx = (idx + 1) % seq.length;
      setMouthPhase(seq[idx]);
    }, 115);

    return () => clearInterval(interval);
  }, [state]);

  // Subtle floating breath / sway animation
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: state === 'thinking' ? -3 : -2,
          duration: state === 'speaking' ? 420 : 1200,
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: state === 'speaking' ? 420 : 1200,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim, state]);

  // Smooth ring pulse for listening (mic audio level) & speaking
  useEffect(() => {
    const targetScale =
      state === 'listening'
        ? 1 + Math.max(0.03, Math.min(0.12, audioLevel * 0.12))
        : state === 'speaking'
          ? 1.04
          : 1;

    Animated.spring(pulseAnim, {
      toValue: targetScale,
      useNativeDriver: true,
      speed: 22,
      bounciness: 4,
    }).start();
  }, [audioLevel, pulseAnim, state]);

  const isCompact = size === 'compact';
  const meta = getAvatarStyleMeta(avatarStyle);
  const geometry = getExpressionGeometry(state, emotion, isBlinking, mouthPhase);
  const svgSize = isCompact ? 36 : 96;

  const isPositiveEmotion =
    emotion === 'happy' || emotion === 'proud' || state === 'speaking';
  const pillBg =
    state === 'listening'
      ? colors.dangerSoft
      : state === 'thinking' ||
          emotion === 'playful' ||
          emotion === 'laughing' ||
          emotion === 'surprised'
        ? colors.warningSoft
        : isPositiveEmotion
          ? colors.successSoft
          : colors.accentSoft;
  const pillColor =
    state === 'listening'
      ? colors.danger
      : state === 'thinking' ||
          emotion === 'playful' ||
          emotion === 'laughing' ||
          emotion === 'surprised'
        ? colors.warning
        : isPositiveEmotion
          ? colors.success
          : colors.accentText;

  return (
    <View
      style={[
        styles.wrapper,
        isCompact ? styles.wrapperCompact : styles.wrapperPreview,
      ]}
    >
      <Animated.View
        style={[
          styles.avatarBox,
          {
            width: svgSize,
            height: svgSize,
            transform: [{ translateY: floatAnim }, { scale: pulseAnim }],
          },
        ]}
      >
        <Svg width={svgSize} height={svgSize} viewBox="0 0 120 120">
          {/* Status halo */}
          <Circle
            cx={60}
            cy={60}
            r={55}
            fill={colors.bg}
            stroke={geometry.ringColor}
            strokeWidth={state === 'idle' ? 2.5 : 4}
          />

          {/* Style artwork */}
          {meta.isBot ? (
            <G>
              {/* Antenna */}
              <Line
                x1={60}
                y1={12}
                x2={60}
                y2={22}
                stroke={meta.secondaryColor}
                strokeWidth={3}
                strokeLinecap="round"
              />
              <Circle cx={60} cy={10} r={4.5} fill={geometry.ringColor} />
              {/* Side ear pods */}
              <Rect
                x={16}
                y={50}
                width={9}
                height={22}
                rx={4}
                fill={meta.primaryColor}
              />
              <Rect
                x={95}
                y={50}
                width={9}
                height={22}
                rx={4}
                fill={meta.primaryColor}
              />
              {/* Bot chassis & screen visor */}
              <Rect
                x={23}
                y={24}
                width={74}
                height={70}
                rx={24}
                fill="#1E293B"
                stroke={meta.secondaryColor}
                strokeWidth={3}
              />
              <Rect
                x={30}
                y={33}
                width={60}
                height={54}
                rx={16}
                fill="#091322"
                stroke="#334155"
                strokeWidth={1.5}
              />
            </G>
          ) : (
            <G>
              {/* Shoulders / collar */}
              <Path
                d="M 25 106 Q 60 88 95 106 Z"
                fill={meta.primaryColor}
              />
              {/* Back hair for Maya */}
              {avatarStyle === 'maya' ? (
                <Ellipse
                  cx={60}
                  cy={58}
                  rx={37}
                  ry={38}
                  fill={meta.hairColor}
                />
              ) : null}
              {/* Neck */}
              <Rect
                x={52}
                y={82}
                width={16}
                height={14}
                rx={6}
                fill={meta.skinTone}
              />
              {/* Ears */}
              <Circle cx={28} cy={60} r={6.5} fill={meta.skinTone} />
              <Circle cx={92} cy={60} r={6.5} fill={meta.skinTone} />
              {/* Head */}
              <Ellipse
                cx={60}
                cy={58}
                rx={31}
                ry={34}
                fill={meta.skinTone}
              />
              {/* Hair top */}
              {avatarStyle === 'alex' ? (
                <Path
                  d="M 29 52 Q 29 22 60 22 Q 91 22 91 52 Q 82 36 62 39 Q 42 35 29 52 Z"
                  fill={meta.hairColor}
                />
              ) : (
                <Path
                  d="M 27 54 Q 29 20 60 20 Q 91 20 93 54 Q 76 33 56 38 Q 38 35 27 54 Z"
                  fill={meta.hairColor}
                />
              )}
              {/* Subtle frames for Alex */}
              {avatarStyle === 'alex' ? (
                <G opacity={0.55}>
                  <Rect
                    x={36}
                    y={49}
                    width={19}
                    height={14}
                    rx={5}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                  <Rect
                    x={65}
                    y={49}
                    width={19}
                    height={14}
                    rx={5}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                  <Line
                    x1={55}
                    y1={56}
                    x2={65}
                    y2={56}
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                </G>
              ) : null}
            </G>
          )}

          {/* Cheek blush */}
          {geometry.blushOpacity > 0 ? (
            <G opacity={geometry.blushOpacity}>
              <Ellipse cx={39} cy={67} rx={5.5} ry={3} fill="#FB7185" />
              <Ellipse cx={81} cy={67} rx={5.5} ry={3} fill="#FB7185" />
            </G>
          ) : null}

          {/* Eyes + Brows */}
          {renderEye(
            45,
            56,
            geometry.leftEye,
            Boolean(meta.isBot),
            meta.primaryColor,
            geometry.leftBrowOffset,
            geometry.browTilt
          )}
          {renderEye(
            75,
            56,
            geometry.rightEye,
            Boolean(meta.isBot),
            meta.primaryColor,
            geometry.rightBrowOffset,
            -geometry.browTilt
          )}

          {/* Mouth */}
          {renderMouth(
            geometry.mouthShape,
            Boolean(meta.isBot),
            meta.primaryColor
          )}

          {/* Proud / Laughing sparkle */}
          {geometry.sparkleVisible ? (
            <Polygon
              points="99,18 101,24 107,26 101,28 99,34 97,28 91,26 97,24"
              fill={colors.warning}
            />
          ) : null}

          {/* Thinking dots */}
          {geometry.thoughtDotsVisible ? (
            <G>
              <Circle cx={94} cy={29} r={2.5} fill={colors.accent} />
              <Circle cx={101} cy={23} r={3.2} fill={colors.accent} />
              <Circle cx={108} cy={17} r={4} fill={colors.accent} />
            </G>
          ) : null}
        </Svg>
      </Animated.View>

      {showMeta ? (
        isCompact ? (
          <View style={styles.compactMetaRow}>
            <Text style={styles.nameText}>{meta.name}</Text>
            <View style={[styles.emotionPill, { backgroundColor: pillBg }]}>
              <Text style={[styles.emotionText, { color: pillColor }]}>
                {EMOTION_LABELS_ES[emotion]}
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
                  {EMOTION_LABELS_ES[emotion]}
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
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 5,
      borderBottomColor: colors.border,
      borderBottomWidth: 1,
    },
    wrapperPreview: {
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
    },
    avatarBox: {
      alignItems: 'center',
      justifyContent: 'center',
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
      fontSize: 13,
      fontWeight: '800',
    },
    emotionPill: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    emotionText: {
      fontSize: 10,
      fontWeight: '800',
    },
    stateText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
  });
