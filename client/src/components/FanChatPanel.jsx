import { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, ShieldAlert, Loader2, Shield } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function FanChatPanel({ matchId, messages = [], onOpenAuth }) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listEndRef = useRef(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    if (!user) {
      onOpenAuth();
      return;
    }

    setError(null);
    setSending(true);
    try {
      await api.postChat(matchId, cleaned);
      setText('');
    } catch (err) {
      setError({
        status: err.status,
        message: err.message || 'Message could not be sent.',
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Live fan chat"
      className="flex flex-col rounded-2xl border border-stadium-border bg-stadium-card shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-stadium-border px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-sky-600" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-slate-900">Fan Chat</h2>
        </div>
        <span className="text-[10px] font-medium text-slate-500">
          AI moderated • 5 msg / 10s
        </span>
      </div>

      <div
        role="log"
        aria-live="polite"
        className="custom-scroll flex h-72 flex-col gap-2 overflow-y-auto px-3 py-3"
      >
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <MessageSquare className="h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="mt-1.5 text-xs text-slate-500">No messages yet. Kick off the banter!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user && msg.userId === user.id;
            return (
              <div
                key={msg.id}
                className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs ${
                  isMine
                    ? 'self-end bg-emerald-50 text-emerald-950 border border-emerald-200'
                    : 'self-start bg-stadium-bg text-slate-800 border border-stadium-border'
                }`}
              >
                <div className="mb-0.5 flex items-center gap-1.5">
                  <span className="font-semibold text-slate-700">{msg.userName}</span>
                  {msg.userRole === 'admin' && (
                    <Shield className="h-3 w-3 text-amber-600" aria-label="Admin" />
                  )}
                  <span className="text-[10px] text-slate-400">
                    {msg.createdAt
                      ? new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
                <p className="break-words leading-relaxed">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.status === 422
              ? 'border-rose-300 bg-rose-50 text-rose-800'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {error.status === 422 && <strong>Blocked by AI moderation: </strong>}
            {error.message}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="border-t border-stadium-border p-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            maxLength={400}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? 'Cheer your team...' : 'Sign in to chat live...'}
            className="min-w-0 flex-1 rounded-xl border border-stadium-border bg-stadium-bg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || (user && !text.trim())}
            aria-label="Send chat message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
