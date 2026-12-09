import { useEffect, useState } from 'react';
import alexImg from '../../../assets/avatars/alex.png';
import mayaImg from '../../../assets/avatars/maya.png';
import novaImg from '../../../assets/avatars/nova.png';
import {
  AVATAR_STATE_LABELS_ES,
  EMOTION_LABELS_ES,
  getAvatarStyleMeta,
  getExpressionGeometry,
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
  size?: 'compact' | 'preview' | 'hero';
  showMeta?: boolean;
}

const AVATAR_PORTRAIT: Record<AvatarStyle, string> = {
  alex: alexImg,
  maya: mayaImg,
  nova: novaImg,
};

export function DesktopAvatar({
  style,
  state,
  emotion,
  audioLevel = 0,
  size = 'compact',
  showMeta = true,
}: DesktopAvatarProps) {
  const [pulsePhase, setPulsePhase] = useState(0);

  useEffect(() => {
    if (state !== 'speaking' && state !== 'listening') {
      setPulsePhase(0);
      return;
    }
    const timer = setInterval(() => {
      setPulsePhase((p) => (p + 1) % 6);
    }, 150);
    return () => clearInterval(timer);
  }, [state]);

  const meta = getAvatarStyleMeta(style);
  const effectiveEmotion: TutorEmotion =
    state === 'thinking' ? 'thinking' : emotion;
  const expr = getExpressionGeometry(state, effectiveEmotion, false, pulsePhase);

  const pxSize = size === 'hero' ? 148 : size === 'preview' ? 88 : 54;
  const borderRadius = size === 'hero' ? 28 : size === 'preview' ? 22 : 16;
  const ringScale =
    state === 'speaking'
      ? 1 + Math.min(0.055, audioLevel * 0.055)
      : state === 'listening'
        ? 1.035
        : 1;

  const pillBg =
    effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
      ? 'var(--warning-soft)'
      : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
        ? 'var(--success-soft)'
        : 'var(--accent-soft)';
  const pillColor =
    effectiveEmotion === 'playful' || effectiveEmotion === 'laughing'
      ? 'var(--warning-text)'
      : effectiveEmotion === 'happy' || effectiveEmotion === 'proud'
        ? 'var(--success-text)'
        : 'var(--accent-text)';

  const barHeights = [0.42, 0.78, 1.0, 0.68, 0.48].map((base, idx) => {
    const wave = ((pulsePhase + idx) % 3) * 0.18;
    const boost = Math.min(0.45, audioLevel * 0.65);
    return Math.round(Math.min(1, base * 0.7 + wave + boost) * 14);
  });

  const frameStyle = {
    width: pxSize,
    height: pxSize,
    borderRadius,
    transform: `scale(${ringScale})`,
    boxShadow:
      state === 'idle'
        ? '0 10px 26px -6px rgba(15, 23, 42, 0.25)'
        : `0 0 0 3px ${expr.ringColor}, 0 12px 28px -6px ${expr.ringColor}66`,
  };

  if (size === 'hero') {
    return (
      <div className="stitch-avatar-hero" aria-label={`Avatar ${meta.name}`}>
        <div className="stitch-avatar-frame" style={frameStyle}>
          <img
            src={AVATAR_PORTRAIT[style] ?? AVATAR_PORTRAIT.alex}
            alt={`${meta.name}, tu tutor IA`}
            className="stitch-avatar-img"
            style={{ borderRadius }}
          />
          {state === 'speaking' ? (
            <div className="stitch-avatar-wave" aria-hidden="true">
              {barHeights.map((h, i) => (
                <span key={i} style={{ height: Math.max(4, h) }} />
              ))}
            </div>
          ) : null}
          {state === 'listening' ? (
            <span className="stitch-avatar-status-dot is-listening" />
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        size === 'preview' ? 'avatar-bar avatar-preview' : 'avatar-bar stitch-avatar-bar'
      }
    >
      <div className="stitch-avatar-frame" style={frameStyle}>
        <img
          src={AVATAR_PORTRAIT[style] ?? AVATAR_PORTRAIT.alex}
          alt={`${meta.name}, tu tutor IA`}
          className="stitch-avatar-img"
          style={{ borderRadius }}
        />
        {state === 'speaking' ? (
          <div className="stitch-avatar-wave" aria-hidden="true">
            {barHeights.map((h, i) => (
              <span key={i} style={{ height: Math.max(4, h) }} />
            ))}
          </div>
        ) : null}
        {state === 'listening' ? (
          <span className="stitch-avatar-status-dot is-listening" />
        ) : state === 'thinking' ? (
          <span className="stitch-avatar-status-dot is-thinking" />
        ) : null}
      </div>

      {showMeta ? (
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
      ) : null}
    </div>
  );
}
