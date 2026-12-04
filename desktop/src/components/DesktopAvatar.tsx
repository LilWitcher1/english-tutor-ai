import { useEffect, useState } from 'react';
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
  size?: 'compact' | 'preview';
}

function renderEye(cx: number, shape: EyeShape, isBot?: boolean) {
  const cy = 53;
  if (shape === 'closed' || shape === 'wink') {
    return (
      <path
        d={`M ${cx - 6} ${cy} Q ${cx} ${cy + 4} ${cx + 6} ${cy}`}
        stroke={isBot ? '#A5B4FC' : '#0E0F13'}
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
    );
  }
  if (shape === 'happyArc') {
    return (
      <path
        d={`M ${cx - 6} ${cy + 1} Q ${cx} ${cy - 5} ${cx + 6} ${cy + 1}`}
        stroke={isBot ? '#10B981' : '#0E0F13'}
        strokeWidth="2.8"
        strokeLinecap="round"
        fill="none"
      />
    );
  }

  const r = shape === 'wide' ? 5.2 : 4.2;
  const pupilR = shape === 'wide' ? 2.7 : 2.3;
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={isBot ? '#C7D2FE' : '#FFFFFF'} />
      <circle
        cx={cx}
        cy={cy}
        r={pupilR}
        fill={isBot ? '#4F46E5' : '#0E0F13'}
      />
    </>
  );
}

function renderMouth(shape: MouthShape, isBot?: boolean) {
  const strokeColor = isBot ? '#A5B4FC' : '#7C2D12';
  switch (shape) {
    case 'flat':
      return (
        <line
          x1="52"
          y1="70"
          x2="68"
          y2="70"
          stroke={strokeColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      );
    case 'gentleSmile':
      return (
        <path
          d="M 51 68 Q 60 74 69 68"
          stroke={strokeColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'bigSmile':
      return (
        <path
          d="M 49 67 Q 60 77 71 67"
          stroke={strokeColor}
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'smirk':
      return (
        <path
          d="M 52 70 Q 61 73 70 66"
          stroke={strokeColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'surprisedO':
      return (
        <ellipse
          cx="60"
          cy="70"
          rx="4.6"
          ry="5.8"
          fill="#7F1D1D"
          stroke={strokeColor}
          strokeWidth="1.6"
        />
      );
    case 'speakSmall':
      return <ellipse cx="60" cy="70" rx="5.5" ry="2.8" fill="#7F1D1D" />;
    case 'speakMedium':
      return <ellipse cx="60" cy="70" rx="7" ry="4.6" fill="#7F1D1D" />;
    case 'speakWide':
    case 'laughOpen':
      return (
        <>
          <ellipse cx="60" cy="70" rx="8.6" ry="6.2" fill="#7F1D1D" />
          <ellipse cx="60" cy="73" rx="4.6" ry="2.3" fill="#FB7185" />
        </>
      );
  }
}

export function DesktopAvatar({
  style,
  state,
  emotion,
  audioLevel = 0,
  size = 'compact',
}: DesktopAvatarProps) {
  const [blinking, setBlinking] = useState(false);
  const [mouthFrame, setMouthFrame] = useState(0);

  useEffect(() => {
    let timerA: ReturnType<typeof setTimeout> | null = null;
    let timerB: ReturnType<typeof setTimeout> | null = null;
    const scheduleBlink = () => {
      const delay = state === 'speaking' ? 3200 : 2800 + Math.random() * 1800;
      timerA = setTimeout(() => {
        setBlinking(true);
        timerB = setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 125);
      }, delay);
    };
    scheduleBlink();
    return () => {
      if (timerA) clearTimeout(timerA);
      if (timerB) clearTimeout(timerB);
    };
  }, [state]);

  useEffect(() => {
    if (state !== 'speaking') {
      setMouthFrame(0);
      return;
    }
    const id = setInterval(() => {
      setMouthFrame((prev) => (prev + 1) % 4);
    }, 115);
    return () => clearInterval(id);
  }, [state]);

  const meta = getAvatarStyleMeta(style);
  const effectiveEmotion: TutorEmotion =
    state === 'thinking' && emotion === 'neutral' ? 'thinking' : emotion;
  const expr = getExpressionGeometry(state, effectiveEmotion, blinking, mouthFrame);
  const svgDim = size === 'preview' ? 112 : 66;
  const ringScale =
    state === 'listening' ? 1 + Math.min(0.14, audioLevel * 0.14) : 1;

  const ringColor =
    state === 'idle' && effectiveEmotion === 'neutral'
      ? 'rgba(255, 255, 255, 0.14)'
      : expr.ringColor;

  const isPositiveEmotion =
    effectiveEmotion === 'happy' ||
    effectiveEmotion === 'proud' ||
    state === 'speaking';

  const pillBg =
    state === 'listening'
      ? 'var(--danger-soft)'
      : state === 'thinking' ||
          effectiveEmotion === 'playful' ||
          effectiveEmotion === 'laughing' ||
          effectiveEmotion === 'surprised'
        ? 'var(--warning-soft)'
        : isPositiveEmotion
          ? 'var(--success-soft)'
          : 'var(--accent-soft)';

  const pillColor =
    state === 'listening'
      ? 'var(--danger)'
      : state === 'thinking' ||
          effectiveEmotion === 'playful' ||
          effectiveEmotion === 'laughing' ||
          effectiveEmotion === 'surprised'
        ? 'var(--warning)'
        : isPositiveEmotion
          ? 'var(--success)'
          : 'var(--accent-text)';

  return (
    <div className={`avatar-bar ${size === 'preview' ? 'avatar-preview' : ''}`}>
      <div className="avatar-svg-wrap" style={{ width: svgDim, height: svgDim }}>
        <div
          className="avatar-ring"
          style={{
            borderColor: ringColor,
            transform: `scale(${ringScale})`,
            opacity: state === 'idle' ? 0.6 : 0.95,
          }}
        />
        <svg viewBox="0 0 120 120" width={svgDim} height={svgDim}>
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="#0E0F13"
            stroke={meta.primaryColor}
            strokeWidth="2.5"
          />
          <path d="M 24 108 Q 60 76 96 108 Z" fill={meta.secondaryColor} />
          <rect x="52" y="75" width="16" height="14" rx="6" fill={meta.skinTone} />

          {style === 'maya' ? (
            <path
              d="M 28 56 Q 28 20 60 20 Q 92 20 92 56 L 94 78 Q 84 68 78 52 L 42 52 Q 36 68 26 78 Z"
              fill={meta.hairColor}
            />
          ) : null}

          <circle cx="33" cy="56" r="5" fill={meta.skinTone} />
          <circle cx="87" cy="56" r="5" fill={meta.skinTone} />
          <rect
            x="33"
            y="27"
            width="54"
            height="58"
            rx={meta.isBot ? 18 : 26}
            fill={meta.skinTone}
            stroke={meta.isBot ? meta.primaryColor : 'none'}
            strokeWidth={meta.isBot ? 1.8 : 0}
          />

          {style === 'alex' ? (
            <path
              d="M 33 46 Q 36 22 60 22 Q 84 22 87 46 Q 74 34 60 36 Q 46 34 33 46 Z"
              fill={meta.hairColor}
            />
          ) : null}
          {style === 'maya' ? (
            <path
              d="M 33 45 Q 38 22 60 23 Q 82 22 87 45 Q 72 34 55 37 Q 42 35 33 45 Z"
              fill={meta.hairColor}
            />
          ) : null}
          {meta.isBot ? (
            <>
              <rect
                x="39"
                y="43"
                width="42"
                height="20"
                rx="9"
                fill="#0B1220"
                stroke={meta.primaryColor}
                strokeWidth="1.5"
              />
              <line
                x1="60"
                y1="27"
                x2="60"
                y2="17"
                stroke={meta.primaryColor}
                strokeWidth="2.5"
              />
              <circle cx="60" cy="15" r="3.5" fill={meta.primaryColor} />
            </>
          ) : null}

          {expr.blushOpacity > 0 ? (
            <>
              <circle cx="42" cy="61" r="4.5" fill="#FB7185" opacity={expr.blushOpacity} />
              <circle cx="78" cy="61" r="4.5" fill="#FB7185" opacity={expr.blushOpacity} />
            </>
          ) : null}

          {!meta.isBot ? (
            <g transform={`rotate(${expr.browTilt} 60 44)`}>
              <path
                d={`M 41 ${44 + expr.leftBrowOffset} Q 47 ${40 + expr.leftBrowOffset} 53 ${44 + expr.leftBrowOffset}`}
                stroke={meta.hairColor}
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={`M 67 ${44 + expr.rightBrowOffset} Q 73 ${40 + expr.rightBrowOffset} 79 ${44 + expr.rightBrowOffset}`}
                stroke={meta.hairColor}
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          ) : null}

          {renderEye(47, expr.leftEye, meta.isBot)}
          {renderEye(73, expr.rightEye, meta.isBot)}

          {style === 'alex' ? (
            <>
              <rect
                x="39"
                y="46"
                width="16"
                height="13"
                rx="4"
                stroke="#E2E8F0"
                strokeWidth="1.8"
                fill="none"
              />
              <rect
                x="65"
                y="46"
                width="16"
                height="13"
                rx="4"
                stroke="#E2E8F0"
                strokeWidth="1.8"
                fill="none"
              />
              <line x1="55" y1="52" x2="65" y2="52" stroke="#E2E8F0" strokeWidth="1.8" />
            </>
          ) : null}

          {renderMouth(expr.mouthShape, meta.isBot)}

          {expr.sparkleVisible ? (
            <>
              <circle cx="24" cy="28" r="2.8" fill="#FDE047" />
              <circle cx="96" cy="26" r="2.5" fill="#FDE047" />
            </>
          ) : null}

          {expr.thoughtDotsVisible ? (
            <>
              <circle cx="96" cy="24" r="3" fill={meta.primaryColor} />
              <circle cx="104" cy="17" r="4" fill={meta.primaryColor} />
            </>
          ) : null}
        </svg>
      </div>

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
