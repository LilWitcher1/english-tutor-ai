import { useEffect, useId, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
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
  size?: 'mini' | 'compact' | 'preview' | 'hero';
  showMeta?: boolean;
}

function renderEye(
  cx: number,
  cy: number,
  shape: EyeShape,
  isBot: boolean,
  isMaya: boolean,
  browOffset: number,
  tiltDeg: number
) {
  const eyeFill = isBot ? '#6CF8BB' : '#1E1B4B';
  const stroke = isBot ? '#6CF8BB' : '#1E1B4B';
  const browStroke = isMaya ? '#3B2314' : '#1E293B';
  const browY = cy - 11 + browOffset;

  return (
    <G>
      {!isBot ? (
        <G transform={`rotate(${tiltDeg}, ${cx}, ${browY})`}>
          <Path
            d={`M ${cx - 7.5} ${browY} Q ${cx} ${browY - 2.8} ${cx + 7.5} ${browY}`}
            stroke={browStroke}
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
        </G>
      ) : null}

      {shape === 'closed' ? (
        <Path
          d={`M ${cx - 6.5} ${cy + 1} Q ${cx} ${cy + 5.5} ${cx + 6.5} ${cy + 1}`}
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'wink' ? (
        <Path
          d={`M ${cx - 6.5} ${cy + 1.5} Q ${cx} ${cy - 4.5} ${cx + 6.5} ${cy + 1.5}`}
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'happyArc' ? (
        <Path
          d={`M ${cx - 7} ${cy + 2} Q ${cx} ${cy - 6} ${cx + 7} ${cy + 2}`}
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <G>
          {!isBot ? (
            <Ellipse
              cx={cx}
              cy={cy + 0.4}
              rx={shape === 'wide' ? 6.6 : 5.7}
              ry={shape === 'wide' ? 6.8 : 5.7}
              fill="#FFFFFF"
            />
          ) : null}
          <Circle
            cx={cx}
            cy={cy}
            r={isBot ? (shape === 'wide' ? 6 : 5) : shape === 'wide' ? 4.8 : 4.2}
            fill={eyeFill}
          />
          {!isBot ? (
            <Circle cx={cx} cy={cy} r={2.2} fill="#0F172A" />
          ) : null}
          <Circle
            cx={cx - 1.6}
            cy={cy - 1.7}
            r={shape === 'wide' ? 2 : 1.6}
            fill="#FFFFFF"
            opacity={0.95}
          />
          {isMaya && !isBot ? (
            <Path
              d={`M ${cx - 6.2} ${cy - 3.2} Q ${cx} ${cy - 6.4} ${cx + 6.4} ${cy - 2.6}`}
              stroke="#1E1B4B"
              strokeWidth={1.6}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
        </G>
      )}
    </G>
  );
}

function renderMouth(
  shape: MouthShape,
  isBot: boolean
) {
  const stroke = isBot ? '#6CF8BB' : '#7C2D12';
  const innerFill = isBot ? '#064E3B' : '#881337';
  const tongueFill = isBot ? '#34D399' : '#FB7185';
  const teethFill = '#FFFDF9';

  switch (shape) {
    case 'flat':
      return (
        <Path
          d="M 50 77 Q 60 76 70 77"
          stroke={stroke}
          strokeWidth={2.7}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'gentleSmile':
      return (
        <Path
          d="M 49 75 Q 60 82.5 71 75"
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'bigSmile':
      return (
        <G>
          <Path
            d="M 46 73.5 Q 60 87 74 73.5 Q 60 76 46 73.5 Z"
            fill={isBot ? '#6CF8BB' : teethFill}
            stroke={stroke}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        </G>
      );
    case 'smirk':
      return (
        <Path
          d="M 50 77.5 Q 63 82.5 73 71.5"
          stroke={stroke}
          strokeWidth={2.9}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'laughOpen':
      return (
        <G>
          <Path
            d="M 45.5 72.5 Q 60 72.5 74.5 72.5 Q 72.5 88.5 60 88.5 Q 47.5 88.5 45.5 72.5 Z"
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          {!isBot ? (
            <Path
              d="M 48.5 73 Q 60 75 71.5 73 L 70 76.2 Q 60 77.5 50 76.2 Z"
              fill={teethFill}
            />
          ) : null}
          <Ellipse cx={60} cy={83.8} rx={6.8} ry={3.2} fill={tongueFill} />
        </G>
      );
    case 'surprisedO':
      return (
        <Ellipse
          cx={60}
          cy={78}
          rx={5.2}
          ry={7}
          fill={innerFill}
          stroke={stroke}
          strokeWidth={2.3}
        />
      );
    case 'speakSmall':
      return (
        <Ellipse
          cx={60}
          cy={77}
          rx={5.8}
          ry={3.2}
          fill={innerFill}
          stroke={stroke}
          strokeWidth={2.1}
        />
      );
    case 'speakMedium':
      return (
        <G>
          <Ellipse
            cx={60}
            cy={77}
            rx={8}
            ry={5.2}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          <Ellipse cx={60} cy={80.2} rx={4.4} ry={1.9} fill={tongueFill} />
        </G>
      );
    case 'speakWide':
      return (
        <G>
          <Ellipse
            cx={60}
            cy={77}
            rx={10}
            ry={6.8}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          {!isBot ? (
            <Path
              d="M 52 72.2 Q 60 73.6 68 72.2 L 67 74.5 Q 60 75.5 53 74.5 Z"
              fill={teethFill}
            />
          ) : null}
          <Ellipse cx={60} cy={81.2} rx={5.8} ry={2.4} fill={tongueFill} />
        </G>
      );
  }
}

/**
 * Interactive Stitch 3D-clay animated avatar with live blink, eye expressions,
 * brow tilts, breathing motion, audio-reactive halo, and mouth lip-sync.
 */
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
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9]/g, '');

  const [isBlinking, setIsBlinking] = useState(false);
  const [mouthPhase, setMouthPhase] = useState(0);

  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Natural autonomous blinking loop across all states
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
        }, 145);
      }, delayMs);
    };

    scheduleBlink();
    return () => {
      active = false;
      if (loopTimer) clearTimeout(loopTimer);
      if (blinkTimeout) clearTimeout(blinkTimeout);
    };
  }, []);

  // Live mouth lip-sync & waveform tick while speaking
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

  // Subtle breathing / floating head-bob animation
  useEffect(() => {
    const amplitude = state === 'thinking' ? -2.8 : state === 'speaking' ? -2.4 : -1.6;
    const period = state === 'speaking' ? 360 : state === 'thinking' ? 750 : 1350;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: amplitude,
          duration: period,
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: period,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim, state]);

  // Smooth spring pulse reactive to mic audioLevel or speaking energy
  useEffect(() => {
    const targetScale =
      state === 'listening'
        ? 1 + Math.max(0.025, Math.min(0.09, audioLevel * 0.09))
        : state === 'speaking'
          ? 1.035
          : 1;

    Animated.spring(pulseAnim, {
      toValue: targetScale,
      useNativeDriver: true,
      speed: 22,
      bounciness: 4,
    }).start();
  }, [audioLevel, pulseAnim, state]);

  const meta = getAvatarStyleMeta(avatarStyle);
  const effectiveEmotion: TutorEmotion =
    state === 'thinking' ? 'thinking' : emotion;
  const geometry = getExpressionGeometry(
    state,
    effectiveEmotion,
    isBlinking,
    mouthPhase
  );

  const svgSize =
    size === 'hero'
      ? 86
      : size === 'preview'
        ? 96
        : size === 'mini'
          ? 44
          : 50;
  const isMiniOrHero = size === 'hero' || size === 'mini' || !showMeta;
  const isMaya = meta.id === 'maya';

  const bgGradId = `stBg_${uid}`;
  const skinGradId = `stSkin_${uid}`;
  const hairGradId = `stHair_${uid}`;
  const sweaterGradId = `stSweater_${uid}`;
  const botShellGradId = `stBot_${uid}`;
  const visorGradId = `stVisor_${uid}`;
  const clipSquircleId = `stClip_${uid}`;

  const pillBg =
    state === 'listening'
      ? colors.dangerSoft
      : effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
        ? colors.warningSoft
        : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
          ? colors.successSoft
          : colors.accentSoft;
  const pillColor =
    state === 'listening'
      ? colors.danger
      : effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
        ? colors.warningText
        : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
          ? colors.successText
          : colors.accentText;

  const waveAmp =
    state === 'speaking'
      ? 0.4 + ((mouthPhase % 3) + 1) * 0.2
      : state === 'listening'
        ? 0.3 + Math.min(0.6, audioLevel * 0.8)
        : 0.22;

  const svgNode = (
    <Animated.View
      style={[
        styles.avatarBox,
        {
          width: svgSize,
          height: svgSize,
          transform: [{ translateY: floatAnim }, { scale: pulseAnim }],
        },
      ]}
      accessibilityLabel={`Avatar ${meta.name}`}
    >
      <Svg width={svgSize} height={svgSize} viewBox="0 0 120 120">
        <Defs>
          <LinearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#A855F7" />
            <Stop offset="52%" stopColor="#7E22CE" />
            <Stop offset="100%" stopColor="#4C1D95" />
          </LinearGradient>
          <RadialGradient id={skinGradId} cx="42%" cy="35%" r="65%">
            <Stop offset="0%" stopColor={isMaya ? '#F9CEAA' : '#FFDCBE'} />
            <Stop offset="68%" stopColor={meta.skinTone} />
            <Stop offset="100%" stopColor={isMaya ? '#C8895C' : '#D99E76'} />
          </RadialGradient>
          <LinearGradient id={hairGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={isMaya ? '#6B3E26' : '#334155'} />
            <Stop offset="55%" stopColor={meta.hairColor} />
            <Stop offset="100%" stopColor={isMaya ? '#241208' : '#0F172A'} />
          </LinearGradient>
          <LinearGradient id={sweaterGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={isMaya ? '#FB923C' : '#2DD4BF'} />
            <Stop offset="100%" stopColor={isMaya ? '#C2410C' : '#0F766E'} />
          </LinearGradient>
          <RadialGradient id={botShellGradId} cx="35%" cy="28%" r="72%">
            <Stop offset="0%" stopColor="#FFFFFF" />
            <Stop offset="68%" stopColor="#EDE9FE" />
            <Stop offset="100%" stopColor="#C4B5FD" />
          </RadialGradient>
          <LinearGradient id={visorGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#1E293B" />
            <Stop offset="100%" stopColor="#090D16" />
          </LinearGradient>
          <ClipPath id={clipSquircleId}>
            <Rect x={4} y={4} width={112} height={112} rx={28} />
          </ClipPath>
        </Defs>

        {/* Stitch Berry-Plum Squircle Frame */}
        <Rect
          x={4}
          y={4}
          width={112}
          height={112}
          rx={28}
          fill={`url(#${bgGradId})`}
        />

        <G clipPath={`url(#${clipSquircleId})`}>
          {/* Soft 3D top-left studio glow */}
          <Ellipse
            cx={34}
            cy={20}
            rx={44}
            ry={24}
            fill="#FFFFFF"
            opacity={0.14}
          />

          {/* Mint soundwave bars flanking the character */}
          <G opacity={state === 'idle' ? 0.52 : 0.92}>
            <Line
              x1={14}
              y1={64 - 5 * waveAmp}
              x2={14}
              y2={64 + 5 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <Line
              x1={20}
              y1={64 - 9 * waveAmp}
              x2={20}
              y2={64 + 9 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <Line
              x1={100}
              y1={64 - 9 * waveAmp}
              x2={100}
              y2={64 + 9 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <Line
              x1={106}
              y1={64 - 5 * waveAmp}
              x2={106}
              y2={64 + 5 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
          </G>

          {meta.isBot ? (
            <G>
              {/* Nova Robot 3D Chassis */}
              <Rect
                x={30}
                y={88}
                width={60}
                height={32}
                rx={16}
                fill={`url(#${botShellGradId})`}
              />
              <Circle cx={60} cy={104} r={7.5} fill="#7E22CE" opacity={0.22} />
              <Circle cx={60} cy={104} r={4} fill="#6CF8BB" />

              {/* Glowing Antenna */}
              <Line
                x1={60}
                y1={14}
                x2={60}
                y2={26}
                stroke="#E9D5FF"
                strokeWidth={3.5}
                strokeLinecap="round"
              />
              <Circle
                cx={60}
                cy={13}
                r={5.5}
                fill={state === 'listening' ? '#FB7185' : '#6CF8BB'}
              />
              <Circle cx={58.4} cy={11.4} r={1.8} fill="#FFFFFF" opacity={0.85} />

              {/* Side headphone pods */}
              <Rect x={19} y={48} width={10} height={24} rx={5} fill="#F8FAFC" />
              <Rect x={91} y={48} width={10} height={24} rx={5} fill="#F8FAFC" />
              <Circle cx={24} cy={60} r={2.8} fill="#6CF8BB" />
              <Circle cx={96} cy={60} r={2.8} fill="#6CF8BB" />

              {/* Pearlescent Head */}
              <Rect
                x={25}
                y={25}
                width={70}
                height={66}
                rx={24}
                fill={`url(#${botShellGradId})`}
              />

              {/* Curved Dark Glass Visor */}
              <Rect
                x={32}
                y={35}
                width={56}
                height={48}
                rx={17}
                fill={`url(#${visorGradId})`}
              />
              {/* Glass reflection */}
              <Path
                d="M 38 41 Q 50 37 64 39"
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeLinecap="round"
                opacity={0.28}
                fill="none"
              />

              {/* Rosy digital blush */}
              {geometry.blushOpacity > 0 ? (
                <G opacity={geometry.blushOpacity}>
                  <Ellipse cx={41} cy={66} rx={4.5} ry={2.4} fill="#6CF8BB" />
                  <Ellipse cx={79} cy={66} rx={4.5} ry={2.4} fill="#6CF8BB" />
                </G>
              ) : null}

              {/* Animated Digital Eyes & Mouth inside Nova visor */}
              {renderEye(47, 55, geometry.leftEye, true, false, 0, 0)}
              {renderEye(73, 55, geometry.rightEye, true, false, 0, 0)}
              <G transform="translate(0, -4)">
                {renderMouth(geometry.mouthShape, true)}
              </G>
            </G>
          ) : (
            <G>
              {/* Maya Back Wavy Hair */}
              {isMaya ? (
                <Path
                  d="M 27 56 C 24 76 26 95 36 104 L 84 104 C 94 95 96 76 93 56 C 91 31 78 21 60 21 C 42 21 29 31 27 56 Z"
                  fill={`url(#${hairGradId})`}
                />
              ) : null}

              {/* Knit Sweater & Collar */}
              <Path
                d="M 24 118 C 25 97 38 89 60 89 C 82 89 95 97 96 118 Z"
                fill={`url(#${sweaterGradId})`}
              />
              <Path
                d="M 45 92 Q 60 101 75 92"
                stroke="#FFFBEB"
                strokeWidth={3.5}
                strokeLinecap="round"
                fill="none"
              />
              {/* Neck + chin shadow */}
              <Rect
                x={52}
                y={82}
                width={16}
                height={14}
                rx={6}
                fill={meta.skinTone}
              />
              <Ellipse cx={60} cy={87} rx={8} ry={3.2} fill="#9A5B3A" opacity={0.22} />

              {/* Stitch Headphones Band */}
              <Path
                d="M 29 58 C 28 24 92 24 91 58"
                stroke="#F8FAFC"
                strokeWidth={5.5}
                strokeLinecap="round"
                fill="none"
              />

              {/* Ears */}
              <Circle cx={33} cy={62} r={5.8} fill={meta.skinTone} />
              <Circle cx={87} cy={62} r={5.8} fill={meta.skinTone} />

              {/* Headphone Earcups */}
              <Rect
                x={23}
                y={49}
                width={10}
                height={24}
                rx={5}
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth={1.2}
              />
              <Rect
                x={87}
                y={49}
                width={10}
                height={24}
                rx={5}
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth={1.2}
              />
              <Circle cx={28} cy={61} r={2.5} fill="#6CF8BB" />
              <Circle cx={92} cy={61} r={2.5} fill="#6CF8BB" />

              {/* 3D Shaded Face */}
              <Ellipse
                cx={60}
                cy={60}
                rx={25}
                ry={28}
                fill={`url(#${skinGradId})`}
              />

              {/* Front Hair Sculpt */}
              {isMaya ? (
                <G>
                  <Path
                    d="M 34 55 C 34 32 47 24 61 24 C 75 24 86 33 86 55 C 80 42 71 39 62 43 C 51 47 41 44 34 55 Z"
                    fill={`url(#${hairGradId})`}
                  />
                  <Path
                    d="M 45 31 Q 60 26 73 32"
                    stroke="#A1623B"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    opacity={0.55}
                    fill="none"
                  />
                </G>
              ) : (
                <G>
                  <Path
                    d="M 35 53 C 34 31 46 23 61 23 C 76 23 86 31 85 52 C 79 40 67 39 58 41 C 48 43 40 43 35 53 Z"
                    fill={`url(#${hairGradId})`}
                  />
                  <Path
                    d="M 44 31 Q 59 26 74 31"
                    stroke="#64748B"
                    strokeWidth={2}
                    strokeLinecap="round"
                    opacity={0.45}
                    fill="none"
                  />
                </G>
              )}

              {/* Cheeks Blush */}
              {geometry.blushOpacity > 0 ? (
                <G opacity={geometry.blushOpacity}>
                  <Ellipse cx={43} cy={67} rx={5.2} ry={2.8} fill="#FB7185" />
                  <Ellipse cx={77} cy={67} rx={5.2} ry={2.8} fill="#FB7185" />
                </G>
              ) : null}

              {/* Animated Brows & Eyes */}
              {renderEye(
                48.5,
                57,
                geometry.leftEye,
                false,
                isMaya,
                geometry.leftBrowOffset,
                geometry.browTilt
              )}
              {renderEye(
                71.5,
                57,
                geometry.rightEye,
                false,
                isMaya,
                geometry.rightBrowOffset,
                -geometry.browTilt
              )}

              {/* Sculpted Nose */}
              <Path
                d="M 59.5 62 Q 61.5 66 59 68.5"
                stroke="#B4724E"
                strokeWidth={1.8}
                strokeLinecap="round"
                fill="none"
              />

              {/* Animated Lip-Sync Mouth */}
              {renderMouth(geometry.mouthShape, false)}
            </G>
          )}
        </G>

        {/* Outer Reactive State Halo */}
        <Rect
          x={4}
          y={4}
          width={112}
          height={112}
          rx={28}
          fill="none"
          stroke={state === 'idle' ? 'rgba(255,255,255,0.28)' : geometry.ringColor}
          strokeWidth={state === 'idle' ? 2 : 3.5}
        />

        {/* Animated Sparkles on Laughing / Proud */}
        {geometry.sparkleVisible ? (
          <G>
            <Polygon
              points="18,16 20,21 25,23 20,25 18,30 16,25 11,23 16,21"
              fill="#FDE047"
            />
            <Polygon
              points="102,18 103.5,22 107.5,23.5 103.5,25 102,29 100.5,25 96.5,23.5 100.5,22"
              fill="#6CF8BB"
            />
          </G>
        ) : null}

        {/* Thought Bubbles on Thinking */}
        {geometry.thoughtDotsVisible ? (
          <G>
            <Circle cx={95} cy={27} r={3} fill="#FDE68A" />
            <Circle cx={102} cy={19} r={4.2} fill="#FDE68A" />
            <Circle cx={109} cy={11} r={5.2} fill="#FFFFFF" />
          </G>
        ) : null}
      </Svg>
    </Animated.View>
  );

  if (isMiniOrHero) {
    return svgNode;
  }

  return (
    <View
      style={[
        styles.wrapper,
        size === 'preview' ? styles.wrapperPreview : styles.wrapperCompact,
      ]}
    >
      {svgNode}

      {size === 'compact' ? (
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
      )}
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
      paddingVertical: 14,
      backgroundColor: colors.bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 18,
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
      flex: 1,
      color: colors.textSecondary,
      fontSize: 12.5,
      fontWeight: '500',
    },
    metaCol: {
      flex: 1,
      gap: 3,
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
      fontSize: 15,
      fontWeight: '700',
    },
    emotionPill: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    emotionText: {
      fontSize: 11,
      fontWeight: '700',
    },
    stateText: {
      color: colors.textSecondary,
      fontSize: 12.5,
    },
  });
