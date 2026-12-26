import { useState, useRef } from 'react';
import { Sparkles, Send, Mic, MicOff, Volume2, VolumeX, Loader2 } from 'lucide-react';
import { api } from '../lib/api.js';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who is the best bowler?',
  'What happened last over?',
];

export default function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakAnswers, setSpeakAnswers] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);

  const SpeechRecognitionAPI =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  async function submitQuestion(qText) {
    const cleaned = qText.trim();
    if (!cleaned || loading) return;

    setLoading(true);
    setQuestion('');
    setVoiceError('');
    try {
      const res = await api.askMatch(matchId, cleaned);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: cleaned,
          answer: res.answer,
          grounded: res.grounded,
          source: res.source,
        },
        ...prev,
      ]);

      if (speakAnswers && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: cleaned,
          answer: err.message || 'Unable to answer right now.',
          grounded: false,
          source: 'error',
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceToggle() {
    if (!SpeechRecognitionAPI) {
      setVoiceError('Voice input is not supported in this browser (try Chrome or Edge).');
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    setVoiceError('');
    const recognition = new SpeechRecognitionAPI();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };

    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Could not capture audio. Check microphone permissions.');
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <section
      aria-label="Ask the match AI assistant"
      className="flex flex-col rounded-2xl border border-stadium-border bg-stadium-card p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900">Ask the Match</h2>
        </div>
        <button
          type="button"
          onClick={() => setSpeakAnswers((v) => !v)}
          aria-pressed={speakAnswers}
          aria-label={speakAnswers ? 'Mute spoken answers' : 'Read answers aloud'}
          title={speakAnswers ? 'Voice replies ON' : 'Read answers aloud'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
            speakAnswers
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
              : 'border-stadium-border bg-stadium-bg text-slate-500 hover:text-slate-800'
          }`}
        >
          {speakAnswers ? (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <p className="mt-1 text-[11px] text-slate-500">
        Grounded strictly in stored ball-by-ball stats — never invents a number.
      </p>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => submitQuestion(s)}
            className="rounded-full border border-stadium-border bg-stadium-bg px-2.5 py-1 text-[11px] text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="mt-3 flex items-center gap-1.5"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask stats, players, target..."
          className="min-w-0 flex-1 rounded-xl border border-stadium-border bg-stadium-bg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
        />
        <button
          type="button"
          onClick={handleVoiceToggle}
          aria-pressed={listening}
          aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
          title="Voice Ask the match"
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'border-rose-400 bg-rose-50 text-rose-600 animate-pulse'
              : 'border-stadium-border bg-stadium-elevated text-slate-600 hover:border-emerald-400 hover:text-emerald-700'
          }`}
        >
          {listening ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </form>

      {voiceError && (
        <p role="alert" className="mt-2 text-[11px] text-amber-700">
          {voiceError}
        </p>
      )}

      <div className="custom-scroll mt-3 max-h-56 space-y-2 overflow-y-auto">
        {history.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-stadium-border bg-stadium-bg/70 p-2.5 text-xs"
          >
            <p className="font-semibold text-slate-900">Q: {item.question}</p>
            <p className="mt-1 leading-relaxed text-emerald-900">{item.answer}</p>
            <span className="mt-1 inline-block text-[10px] uppercase tracking-wider text-slate-500">
              {item.grounded ? 'Grounded in match DB' : 'Refused — no match data'} • {item.source}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
