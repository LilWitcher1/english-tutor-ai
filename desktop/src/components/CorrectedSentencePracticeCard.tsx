import { Loader2, Mic, Sparkles, Square, Volume2 } from 'lucide-react';

interface CorrectedSentencePracticeCardProps {
  sentence: string;
  isSpeaking?: boolean;
  isLoadingTts?: boolean;
  disabled?: boolean;
  onListen: () => void;
  onPracticeVoice: () => void;
}

export function CorrectedSentencePracticeCard({
  sentence,
  isSpeaking = false,
  isLoadingTts = false,
  disabled = false,
  onListen,
  onPracticeVoice,
}: CorrectedSentencePracticeCardProps) {
  return (
    <div className="corrected-practice-card">
      <div className="corrected-practice-head">
        <Sparkles size={13} color="var(--accent-text)" />
        <span>Cómo se debería decir · practícala ahora</span>
      </div>
      <div className="corrected-practice-sentence">{sentence}</div>
      <div className="row gap-xs" style={{ marginTop: 4, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-ghost-sm"
          disabled={disabled}
          onClick={onListen}
        >
          {isLoadingTts ? (
            <Loader2 className="spin" size={13} />
          ) : isSpeaking ? (
            <Square size={13} />
          ) : (
            <Volume2 size={13} />
          )}
          {isLoadingTts ? 'Cargando...' : isSpeaking ? 'Detener' : 'Escuchar'}
        </button>

        <button
          type="button"
          className="btn btn-primary"
          style={{ padding: '5px 11px', fontSize: 12, borderRadius: 999 }}
          disabled={disabled}
          onClick={onPracticeVoice}
        >
          <Mic size={13} /> Repetir con voz
        </button>
      </div>
    </div>
  );
}
