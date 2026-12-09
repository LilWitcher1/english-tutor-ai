import { Captions } from 'lucide-react';

interface TurnSubtitlesBarProps {
  enabled: boolean;
  speakerLabel: string;
  tutorLabel?: string;
  lastUserText: string | null;
  lastBotText: string | null;
  lastBotTranslationEs?: string | null;
  isRecording: boolean;
  isTranscribing: boolean;
  isBotSpeaking: boolean;
  onToggleEnabled: () => void;
}

/**
 * Accessible turn-based subtitle bar clearly separating what the learner said from the tutor/character reply.
 * Displays real transcripts when each turn finishes (does not simulate live streaming captions).
 */
export function TurnSubtitlesBar({
  enabled,
  speakerLabel,
  tutorLabel = 'Tutor',
  lastUserText,
  lastBotText,
  lastBotTranslationEs,
  isRecording,
  isTranscribing,
  isBotSpeaking,
  onToggleEnabled,
}: TurnSubtitlesBarProps) {
  if (!enabled) {
    return null;
  }

  return (
    <div
      className="subtitles-dock"
      role="region"
      aria-label="Subtítulos por turno"
    >
      <div className="row-between gap-sm">
        <div className="row gap-xs">
          <Captions size={14} color="var(--accent-text)" />
          <span className="tiny" style={{ fontWeight: 700, color: 'var(--accent-text)' }}>
            Subtítulos por turno
          </span>
          <span className="muted tiny">
            · {isRecording
              ? 'Grabando tu intervención (solo mientras pulsas/activas el micro)'
              : isTranscribing
                ? 'Transcribiendo tu audio al finalizar el turno...'
                : isBotSpeaking
                  ? `${speakerLabel} hablando ahora`
                  : 'Transcripción del último turno'}
          </span>
        </div>

        <button
          type="button"
          className="btn-ghost-sm"
          style={{ padding: '2px 8px', fontSize: 11 }}
          onClick={onToggleEnabled}
        >
          Ocultar subtítulos
        </button>
      </div>

      <div className="subtitles-lines">
        {lastUserText ? (
          <div className="subtitle-row subtitle-user">
            <span className="subtitle-speaker">Tú:</span>
            <span className="subtitle-text">{lastUserText}</span>
          </div>
        ) : null}

        {lastBotText ? (
          <div className="subtitle-row subtitle-bot">
            <span className="subtitle-speaker">{tutorLabel}:</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="subtitle-text">{lastBotText}</div>
              {lastBotTranslationEs ? (
                <div className="muted tiny" style={{ marginTop: 2 }}>
                  {lastBotTranslationEs}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
