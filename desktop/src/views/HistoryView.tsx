import { Calendar, Languages, Loader2, Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getLocalDayKey,
  parseHistoryCorrections,
} from '../../../src/db/repositories/chatHistoryRepo';
import type {
  ChatHistoryDaySummary,
  ChatHistoryEntry,
} from '../../../src/domain/types';
import { FeedbackCard } from '../components/FeedbackCard';
import { InteractiveBotText } from '../components/InteractiveBubbleText';
import {
  DEFAULT_GEMINI_TTS_VOICE,
  speakTutorText,
  stopTutorSpeech,
  subscribeTtsSpeaking,
} from '../services/webTtsService';
import type { DesktopBootstrapState } from '../types/ipc';

interface HistoryViewProps {
  bootstrap: DesktopBootstrapState;
}

function formatDayLabel(dayKey: string): string {
  const today = getLocalDayKey(new Date());
  if (dayKey === today) return `Hoy (${dayKey})`;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (dayKey === getLocalDayKey(y)) return `Ayer (${dayKey})`;
  return dayKey;
}

export function HistoryView({ bootstrap }: HistoryViewProps) {
  const [days, setDays] = useState<ChatHistoryDaySummary[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [entries, setEntries] = useState<ChatHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [translatedIds, setTranslatedIds] = useState<Record<number, boolean>>(
    {}
  );
  const [loadingTtsKey, setLoadingTtsKey] = useState<string | null>(null);
  const [playingTtsKey, setPlayingTtsKey] = useState<string | null>(null);

  useEffect(() => {
    return subscribeTtsSpeaking((speaking) => {
      if (!speaking) setPlayingTtsKey(null);
    });
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void window.tutorApi
      .listHistoryDays()
      .then(async (dayList) => {
        if (!active) return;
        setDays(dayList);
        const todayKey = getLocalDayKey(new Date());
        const targetDay =
          dayList.find((d) => d.day_key === todayKey)?.day_key ??
          dayList[0]?.day_key ??
          null;
        setSelectedDay(targetDay);
        if (targetDay) {
          const rows = await window.tutorApi.getHistoryByDay(targetDay);
          if (active) setEntries(rows);
        } else {
          setEntries([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bootstrap.todayHistory.length]);

  const handleSelectDay = async (dayKey: string) => {
    setSelectedDay(dayKey);
    setLoading(true);
    try {
      const rows = await window.tutorApi.getHistoryByDay(dayKey);
      setEntries(rows);
    } finally {
      setLoading(false);
    }
  };

  const handleSpeak = async (entry: ChatHistoryEntry) => {
    const key = `hist-${entry.id}`;
    if (playingTtsKey === key) {
      await stopTutorSpeech();
      setPlayingTtsKey(null);
      return;
    }
    if (loadingTtsKey !== null) return;
    setLoadingTtsKey(key);
    try {
      await speakTutorText(entry.text_en, {
        rate: bootstrap.profile.speech_rate,
        language: bootstrap.profile.base_accent,
        engine: bootstrap.profile.tts_engine,
        geminiVoice:
          bootstrap.profile.gemini_tts_voice ?? DEFAULT_GEMINI_TTS_VOICE,
        localVoiceId: bootstrap.profile.tts_voice_id,
        onStart: () => {
          setLoadingTtsKey(null);
          setPlayingTtsKey(key);
        },
        onDone: () => {
          setLoadingTtsKey(null);
          setPlayingTtsKey(null);
        },
        onError: () => {
          setLoadingTtsKey(null);
          setPlayingTtsKey(null);
        },
      });
    } finally {
      setLoadingTtsKey(null);
    }
  };

  const speakQuickPhrase = (phrase: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    setLoadingTtsKey(null);
    setPlayingTtsKey(null);
    void speakTutorText(clean, {
      rate: bootstrap.profile.speech_rate,
      language: bootstrap.profile.base_accent,
      engine: 'local_speech',
      localVoiceId: bootstrap.profile.tts_voice_id,
    });
  };

  return (
    <div className="view-scroll stack-md">
      <div className="row gap-sm">
        <Calendar size={20} color="var(--accent)" />
        <div>
          <h2>Historial completo por días</h2>
          <div className="muted small">
            Todas tus conversaciones, correcciones y traducciones guardadas en SQLite local.
          </div>
        </div>
      </div>

      {days.length > 0 ? (
        <div className="chips-row">
          {days.map((day) => (
            <button
              key={day.day_key}
              type="button"
              className={`filter-pill ${
                selectedDay === day.day_key ? 'active' : ''
              }`}
              onClick={() => void handleSelectDay(day.day_key)}
            >
              {formatDayLabel(day.day_key)} · {day.message_count}
            </button>
          ))}
        </div>
      ) : null}

      {loading ? (
        <div className="card row gap-sm">
          <Loader2 className="spin" size={18} /> Cargando conversaciones...
        </div>
      ) : entries.length === 0 ? (
        <div className="card muted small">
          Todavía no hay conversaciones guardadas. Habla con el tutor y aquí aparecerán por fecha.
        </div>
      ) : (
        <div className="stack-sm">
          {entries.map((entry) => {
            const corr = parseHistoryCorrections(entry.corrections_json);
            const showEs = Boolean(translatedIds[entry.id]);
            const ttsKey = `hist-${entry.id}`;
            return (
              <div key={entry.id} className="stack-xs">
                <div
                  className={`bubble ${
                    entry.role === 'user' ? 'bubble-user' : 'bubble-tutor'
                  }`}
                >
                  <div className="muted tiny">
                    {entry.role === 'user' ? 'Tú' : 'Tutor'} ·{' '}
                    {entry.unit_id ?? 'General'} ·{' '}
                    {entry.created_at.slice(11, 16)}
                  </div>
                  {entry.role === 'tutor' ? (
                    <InteractiveBotText
                      text={entry.text_en}
                      onSpeakPhrase={speakQuickPhrase}
                    />
                  ) : (
                    <div className="bubble-text">{entry.text_en}</div>
                  )}

                  {entry.role === 'tutor' && showEs && entry.text_es_hint ? (
                    <div className="translation-box">{entry.text_es_hint}</div>
                  ) : null}

                  {entry.role === 'tutor' ? (
                    <div className="row gap-sm" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        disabled={
                          loadingTtsKey !== null && loadingTtsKey !== ttsKey
                        }
                        onClick={() => void handleSpeak(entry)}
                      >
                        {loadingTtsKey === ttsKey ? (
                          <Loader2 className="spin" size={13} />
                        ) : playingTtsKey === ttsKey ? (
                          <Square size={13} />
                        ) : (
                          <Volume2 size={13} />
                        )}
                        {loadingTtsKey === ttsKey
                          ? 'Cargando...'
                          : playingTtsKey === ttsKey
                            ? 'Detener'
                            : 'Escuchar'}
                      </button>

                      {entry.text_es_hint ? (
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          onClick={() =>
                            setTranslatedIds((prev) => ({
                              ...prev,
                              [entry.id]: !prev[entry.id],
                            }))
                          }
                        >
                          <Languages size={13} />{' '}
                          {showEs ? 'Ocultar ES' : 'Traducir'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {entry.role === 'tutor' ? (
                  <FeedbackCard
                    corrections={corr}
                    pronunciationTip={entry.pronunciation_tip}
                    ukDifference={entry.uk_difference}
                    connectedSpeechTip={entry.connected_speech_tip}
                    turn8MiniSummary={entry.turn_8_mini_summary}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
