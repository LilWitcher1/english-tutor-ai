import { useEffect, useId, useState } from 'react';
import {
  AVATAR_STATE_LABELS_ES,
  EMOTION_LABELS_ES,
  getAvatarStyleMeta,
  getExpressionGeometry,
  type EyeShape,
  type MouthShape,
} from '../../../src/domain/avatarConfig';
import type {
  AvatarState,
  AvatarStyle,
  TutorEmotion,
} from '../../../src/domain/types';

interface DesktopAvatarProps {
  style: AvatarStyle;
  state: AvatarState;
  emotion: TutorEmotion;
  audioLevel?: number;
  size?: 'mini' | 'compact' | 'preview' | 'hero';
  showMeta?: boolean;
}

function renderSvgEye(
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
    <g>
      {!isBot ? (
        <g transform={`rotate(${tiltDeg} ${cx} ${browY})`}>
          <path
            d={`M ${cx - 7.5} ${browY} Q ${cx} ${browY - 2.8} ${cx + 7.5} ${browY}`}
            stroke={browStroke}
            strokeWidth={2.4}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ) : null}

      {shape === 'closed' ? (
        <path
          d={`M ${cx - 6.5} ${cy + 1} Q ${cx} ${cy + 5.5} ${cx + 6.5} ${cy + 1}`}
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'wink' ? (
        <path
          d={`M ${cx - 6.5} ${cy + 1.5} Q ${cx} ${cy - 4.5} ${cx + 6.5} ${cy + 1.5}`}
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : shape === 'happyArc' ? (
        <path
          d={`M ${cx - 7} ${cy + 2} Q ${cx} ${cy - 6} ${cx + 7} ${cy + 2}`}
          stroke={stroke}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <g>
          {!isBot ? (
            <ellipse
              cx={cx}
              cy={cy + 0.4}
              rx={shape === 'wide' ? 6.6 : 5.7}
              ry={shape === 'wide' ? 6.8 : 5.7}
              fill="#FFFFFF"
            />
          ) : null}
          <circle
            cx={cx}
            cy={cy}
            r={isBot ? (shape === 'wide' ? 6 : 5) : shape === 'wide' ? 4.8 : 4.2}
            fill={eyeFill}
          />
          {!isBot ? <circle cx={cx} cy={cy} r={2.2} fill="#0F172A" /> : null}
          <circle
            cx={cx - 1.6}
            cy={cy - 1.7}
            r={shape === 'wide' ? 2 : 1.6}
            fill="#FFFFFF"
            opacity={0.95}
          />
          {isMaya && !isBot ? (
            <path
              d={`M ${cx - 6.2} ${cy - 3.2} Q ${cx} ${cy - 6.4} ${cx + 6.4} ${cy - 2.6}`}
              stroke="#1E1B4B"
              strokeWidth={1.6}
              strokeLinecap="round"
              fill="none"
            />
          ) : null}
        </g>
      )}
    </g>
  );
}

function renderSvgMouth(shape: MouthShape, isBot: boolean) {
  const stroke = isBot ? '#6CF8BB' : '#7C2D12';
  const innerFill = isBot ? '#064E3B' : '#881337';
  const tongueFill = isBot ? '#34D399' : '#FB7185';
  const teethFill = '#FFFDF9';

  switch (shape) {
    case 'flat':
      return (
        <path
          d="M 50 77 Q 60 76 70 77"
          stroke={stroke}
          strokeWidth={2.7}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'gentleSmile':
      return (
        <path
          d="M 49 75 Q 60 82.5 71 75"
          stroke={stroke}
          strokeWidth={2.8}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'bigSmile':
      return (
        <path
          d="M 46 73.5 Q 60 87 74 73.5 Q 60 76 46 73.5 Z"
          fill={isBot ? '#6CF8BB' : teethFill}
          stroke={stroke}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      );
    case 'smirk':
      return (
        <path
          d="M 50 77.5 Q 63 82.5 73 71.5"
          stroke={stroke}
          strokeWidth={2.9}
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'laughOpen':
      return (
        <g>
          <path
            d="M 45.5 72.5 Q 60 72.5 74.5 72.5 Q 72.5 88.5 60 88.5 Q 47.5 88.5 45.5 72.5 Z"
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          {!isBot ? (
            <path
              d="M 48.5 73 Q 60 75 71.5 73 L 70 76.2 Q 60 77.5 50 76.2 Z"
              fill={teethFill}
            />
          ) : null}
          <ellipse cx={60} cy={83.8} rx={6.8} ry={3.2} fill={tongueFill} />
        </g>
      );
    case 'surprisedO':
      return (
        <ellipse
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
        <ellipse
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
        <g>
          <ellipse
            cx={60}
            cy={77}
            rx={8}
            ry={5.2}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          <ellipse cx={60} cy={80.2} rx={4.4} ry={1.9} fill={tongueFill} />
        </g>
      );
    case 'speakWide':
      return (
        <g>
          <ellipse
            cx={60}
            cy={77}
            rx={10}
            ry={6.8}
            fill={innerFill}
            stroke={stroke}
            strokeWidth={2.1}
          />
          {!isBot ? (
            <path
              d="M 52 72.2 Q 60 73.6 68 72.2 L 67 74.5 Q 60 75.5 53 74.5 Z"
              fill={teethFill}
            />
          ) : null}
          <ellipse cx={60} cy={81.2} rx={5.8} ry={2.4} fill={tongueFill} />
        </g>
      );
  }
}

export function DesktopAvatar({
  style,
  state,
  emotion,
  audioLevel = 0,
  size = 'compact',
  showMeta = true,
}: DesktopAvatarProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9]/g, '');
  const [isBlinking, setIsBlinking] = useState(false);
  const [mouthPhase, setMouthPhase] = useState(0);

  // Natural autonomous blinking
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

  // Lip-sync mouth movement when speaking (and gentle meter movement when listening)
  useEffect(() => {
    if (state !== 'speaking' && state !== 'listening') {
      setMouthPhase(0);
      return;
    }
    const seq = [1, 2, 1, 3, 2, 0];
    let idx = 0;
    const interval = setInterval(() => {
      idx = (idx + 1) % seq.length;
      setMouthPhase(seq[idx]);
    }, 115);
    return () => clearInterval(interval);
  }, [state]);

  const meta = getAvatarStyleMeta(style);
  const effectiveEmotion: TutorEmotion =
    state === 'thinking' ? 'thinking' : emotion;
  const geometry = getExpressionGeometry(
    state,
    effectiveEmotion,
    isBlinking,
    mouthPhase
  );

  const pxSize =
    size === 'hero'
      ? 148
      : size === 'preview'
        ? 104
        : size === 'mini'
          ? 42
          : 54;
  const ringScale =
    state === 'listening'
      ? 1 + Math.max(0.025, Math.min(0.07, audioLevel * 0.07))
      : state === 'speaking'
        ? 1.035
        : 1;

  const isMaya = meta.id === 'maya';
  const bgGradId = `dBg_${uid}`;
  const skinGradId = `dSkin_${uid}`;
  const hairGradId = `dHair_${uid}`;
  const sweaterGradId = `dSweater_${uid}`;
  const botShellGradId = `dBot_${uid}`;
  const visorGradId = `dVisor_${uid}`;
  const clipSquircleId = `dClip_${uid}`;

  const pillBg =
    state === 'listening'
      ? 'var(--danger-soft)'
      : effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
        ? 'var(--warning-soft)'
        : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
          ? 'var(--success-soft)'
          : 'var(--accent-soft)';
  const pillColor =
    state === 'listening'
      ? 'var(--danger)'
      : effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
        ? 'var(--warning-text)'
        : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
          ? 'var(--success-text)'
          : 'var(--accent-text)';

  const waveAmp =
    state === 'speaking'
      ? 0.4 + ((mouthPhase % 3) + 1) * 0.2
      : state === 'listening'
        ? 0.3 + Math.min(0.6, audioLevel * 0.8)
        : 0.22;

  const svgElement = (
    <div
      className={`stitch-avatar-svg-wrap state-${state}`}
      style={{
        width: pxSize,
        height: pxSize,
        transform: `scale(${ringScale})`,
      }}
      aria-label={`Avatar ${meta.name}`}
    >
      <svg
        width={pxSize}
        height={pxSize}
        viewBox="0 0 120 120"
        className="stitch-avatar-svg"
      >
        <defs>
          <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#A855F7" />
            <stop offset="52%" stopColor="#7E22CE" />
            <stop offset="100%" stopColor="#4C1D95" />
          </linearGradient>
          <radialGradient id={skinGradId} cx="42%" cy="35%" r="65%">
            <stop offset="0%" stopColor={isMaya ? '#F9CEAA' : '#FFDCBE'} />
            <stop offset="68%" stopColor={meta.skinTone} />
            <stop offset="100%" stopColor={isMaya ? '#C8895C' : '#D99E76'} />
          </radialGradient>
          <linearGradient id={hairGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isMaya ? '#6B3E26' : '#334155'} />
            <stop offset="55%" stopColor={meta.hairColor} />
            <stop offset="100%" stopColor={isMaya ? '#241208' : '#0F172A'} />
          </linearGradient>
          <linearGradient id={sweaterGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isMaya ? '#FB923C' : '#2DD4BF'} />
            <stop offset="100%" stopColor={isMaya ? '#C2410C' : '#0F766E'} />
          </linearGradient>
          <radialGradient id={botShellGradId} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="68%" stopColor="#EDE9FE" />
            <stop offset="100%" stopColor="#C4B5FD" />
          </radialGradient>
          <linearGradient id={visorGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
          <clipPath id={clipSquircleId}>
            <rect x={4} y={4} width={112} height={112} rx={28} />
          </clipPath>
        </defs>

        <rect
          x={4}
          y={4}
          width={112}
          height={112}
          rx={28}
          fill={`url(#${bgGradId})`}
        />

        <g clipPath={`url(#${clipSquircleId})`}>
          <ellipse
            cx={34}
            cy={20}
            rx={44}
            ry={24}
            fill="#FFFFFF"
            opacity={0.14}
          />

          <g opacity={state === 'idle' ? 0.52 : 0.92}>
            <line
              x1={14}
              y1={64 - 5 * waveAmp}
              x2={14}
              y2={64 + 5 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <line
              x1={20}
              y1={64 - 9 * waveAmp}
              x2={20}
              y2={64 + 9 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <line
              x1={100}
              y1={64 - 9 * waveAmp}
              x2={100}
              y2={64 + 9 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <line
              x1={106}
              y1={64 - 5 * waveAmp}
              x2={106}
              y2={64 + 5 * waveAmp}
              stroke="#6CF8BB"
              strokeWidth={3}
              strokeLinecap="round"
            />
          </g>

          {meta.isBot ? (
            <g>
              <rect
                x={30}
                y={88}
                width={60}
                height={32}
                rx={16}
                fill={`url(#${botShellGradId})`}
              />
              <circle cx={60} cy={104} r={7.5} fill="#7E22CE" opacity={0.22} />
              <circle cx={60} cy={104} r={4} fill="#6CF8BB" />

              <line
                x1={60}
                y1={14}
                x2={60}
                y2={26}
                stroke="#E9D5FF"
                strokeWidth={3.5}
                strokeLinecap="round"
              />
              <circle
                cx={60}
                cy={13}
                r={5.5}
                fill={state === 'listening' ? '#FB7185' : '#6CF8BB'}
              />
              <circle cx={58.4} cy={11.4} r={1.8} fill="#FFFFFF" opacity={0.85} />

              <rect x={19} y={48} width={10} height={24} rx={5} fill="#F8FAFC" />
              <rect x={91} y={48} width={10} height={24} rx={5} fill="#F8FAFC" />
              <circle cx={24} cy={60} r={2.8} fill="#6CF8BB" />
              <circle cx={96} cy={60} r={2.8} fill="#6CF8BB" />

              <rect
                x={25}
                y={25}
                width={70}
                height={66}
                rx={24}
                fill={`url(#${botShellGradId})`}
              />
              <rect
                x={32}
                y={35}
                width={56}
                height={48}
                rx={17}
                fill={`url(#${visorGradId})`}
              />
              <path
                d="M 38 41 Q 50 37 64 39"
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeLinecap="round"
                opacity={0.28}
                fill="none"
              />

              {geometry.blushOpacity > 0 ? (
                <g opacity={geometry.blushOpacity}>
                  <ellipse cx={41} cy={66} rx={4.5} ry={2.4} fill="#6CF8BB" />
                  <ellipse cx={79} cy={66} rx={4.5} ry={2.4} fill="#6CF8BB" />
                </g>
              ) : null}

              {renderSvgEye(47, 55, geometry.leftEye, true, false, 0, 0)}
              {renderSvgEye(73, 55, geometry.rightEye, true, false, 0, 0)}
              <g transform="translate(0 -4)">
                {renderSvgMouth(geometry.mouthShape, true)}
              </g>
            </g>
          ) : (
            <g>
              {isMaya ? (
                <path
                  d="M 27 56 C 24 76 26 95 36 104 L 84 104 C 94 95 96 76 93 56 C 91 31 78 21 60 21 C 42 21 29 31 27 56 Z"
                  fill={`url(#${hairGradId})`}
                />
              ) : null}

              <path
                d="M 24 118 C 25 97 38 89 60 89 C 82 89 95 97 96 118 Z"
                fill={`url(#${sweaterGradId})`}
              />
              <path
                d="M 45 92 Q 60 101 75 92"
                stroke="#FFFBEB"
                strokeWidth={3.5}
                strokeLinecap="round"
                fill="none"
              />
              <rect
                x={52}
                y={82}
                width={16}
                height={14}
                rx={6}
                fill={meta.skinTone}
              />
              <ellipse cx={60} cy={87} rx={8} ry={3.2} fill="#9A5B3A" opacity={0.22} />

              <path
                d="M 29 58 C 28 24 92 24 91 58"
                stroke="#F8FAFC"
                strokeWidth={5.5}
                strokeLinecap="round"
                fill="none"
              />

              <circle cx={33} cy={62} r={5.8} fill={meta.skinTone} />
              <circle cx={87} cy={62} r={5.8} fill={meta.skinTone} />

              <rect
                x={23}
                y={49}
                width={10}
                height={24}
                rx={5}
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth={1.2}
              />
              <rect
                x={87}
                y={49}
                width={10}
                height={24}
                rx={5}
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth={1.2}
              />
              <circle cx={28} cy={61} r={2.5} fill="#6CF8BB" />
              <circle cx={92} cy={61} r={2.5} fill="#6CF8BB" />

              <ellipse
                cx={60}
                cy={60}
                rx={25}
                ry={28}
                fill={`url(#${skinGradId})`}
              />

              {isMaya ? (
                <g>
                  <path
                    d="M 34 55 C 34 32 47 24 61 24 C 75 24 86 33 86 55 C 80 42 71 39 62 43 C 51 47 41 44 34 55 Z"
                    fill={`url(#${hairGradId})`}
                  />
                  <path
                    d="M 45 31 Q 60 26 73 32"
                    stroke="#A1623B"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    opacity={0.55}
                    fill="none"
                  />
                </g>
              ) : (
                <g>
                  <path
                    d="M 35 53 C 34 31 46 23 61 23 C 76 23 86 31 85 52 C 79 40 67 39 58 41 C 48 43 40 43 35 53 Z"
                    fill={`url(#${hairGradId})`}
                  />
                  <path
                    d="M 44 31 Q 59 26 74 31"
                    stroke="#64748B"
                    strokeWidth={2}
                    strokeLinecap="round"
                    opacity={0.45}
                    fill="none"
                  />
                </g>
              )}

              {geometry.blushOpacity > 0 ? (
                <g opacity={geometry.blushOpacity}>
                  <ellipse cx={43} cy={67} rx={5.2} ry={2.8} fill="#FB7185" />
                  <ellipse cx={77} cy={67} rx={5.2} ry={2.8} fill="#FB7185" />
                </g>
              ) : null}

              {renderSvgEye(
                48.5,
                57,
                geometry.leftEye,
                false,
                isMaya,
                geometry.leftBrowOffset,
                geometry.browTilt
              )}
              {renderSvgEye(
                71.5,
                57,
                geometry.rightEye,
                false,
                isMaya,
                geometry.rightBrowOffset,
                -geometry.browTilt
              )}

              <path
                d="M 59.5 62 Q 61.5 66 59 68.5"
                stroke="#B4724E"
                strokeWidth={1.8}
                strokeLinecap="round"
                fill="none"
              />

              {renderSvgMouth(geometry.mouthShape, false)}
            </g>
          )}
        </g>

        <rect
          x={4}
          y={4}
          width={112}
          height={112}
          rx={28}
          fill="none"
          stroke={state === 'idle' ? 'rgba(255,255,255,0.28)' : geometry.ringColor}
          strokeWidth={state === 'idle' ? 2 : 3.5}
        />

        {geometry.sparkleVisible ? (
          <g>
            <polygon
              points="18,16 20,21 25,23 20,25 18,30 16,25 11,23 16,21"
              fill="#FDE047"
            />
            <polygon
              points="102,18 103.5,22 107.5,23.5 103.5,25 102,29 100.5,25 96.5,23.5 100.5,22"
              fill="#6CF8BB"
            />
          </g>
        ) : null}

        {geometry.thoughtDotsVisible ? (
          <g>
            <circle cx={95} cy={27} r={3} fill="#FDE68A" />
            <circle cx={102} cy={19} r={4.2} fill="#FDE68A" />
            <circle cx={109} cy={11} r={5.2} fill="#FFFFFF" />
          </g>
        ) : null}
      </svg>
    </div>
  );

  if (size === 'hero' || size === 'mini' || !showMeta) {
    return <div className="stitch-avatar-hero">{svgElement}</div>;
  }

  return (
    <div
      className={
        size === 'preview' ? 'avatar-bar avatar-preview' : 'avatar-bar stitch-avatar-bar'
      }
    >
      {svgElement}

      <div className="avatar-meta">
        <div className="avatar-title-row">
          <span className="avatar-name">{meta.name}</span>
          <span
            className="badge"
            style={{
              backgroundColor: pillBg,
              color: pillColor,
            }}
          >
            {EMOTION_LABELS_ES[effectiveEmotion]}
          </span>
        </div>
        <span className="muted small">{AVATAR_STATE_LABELS_ES[state]}</span>
      </div>
    </div>
  );
}
