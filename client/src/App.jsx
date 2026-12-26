import { useState, useCallback, useEffect } from 'react';
import { Activity, Target, Trophy, MessageSquare, Sparkles } from 'lucide-react';
import { useMatchSocket } from './lib/useMatchSocket.js';
import Header from './components/Header.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import InningsSummaryCard from './components/InningsSummaryCard.jsx';
import BallFeed from './components/BallFeed.jsx';
import PredictionsPanel from './components/PredictionsPanel.jsx';
import LeaderboardPanel from './components/LeaderboardPanel.jsx';
import FanChatPanel from './components/FanChatPanel.jsx';
import AskMatchPanel from './components/AskMatchPanel.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import AuthModal from './components/AuthModal.jsx';
import WicketToast from './components/WicketToast.jsx';

const MATCH_ID = 'demo';

const MOBILE_TABS = [
  { id: 'feed', label: 'Feed', icon: Activity },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'board', label: 'Board', icon: Trophy },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

export default function App() {
  const [authOpen, setAuthOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('feed');
  const [wicketEvent, setWicketEvent] = useState(null);
  const [lastScoredEvent, setLastScoredEvent] = useState(null);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);

  const handleWicket = useCallback(
    (ball, updatedScorecard) => {
      setWicketEvent({ ball, ts: Date.now() });

      // Bonus: browser / PWA push notification on wickets
      if (wicketAlertsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const title = `WICKET! ${updatedScorecard?.score?.battingTeam || ''} ${updatedScorecard?.score?.runs || ''}/${updatedScorecard?.score?.wickets || ''}`;
        const body = `${ball.dismissedBatter || ball.batter} (${ball.wicketType}) b ${ball.bowler} at ${ball.displayBall} ov`;

        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(title, {
                body,
                icon: '/icon.svg',
                tag: `wicket-${ball.seq}`,
              })
            )
            .catch(() => {
              // Fallback to standard Notification
              try { new Notification(title, { body, icon: '/icon.svg' }); } catch { /* ignore */ }
            });
        } else {
          try { new Notification(title, { body, icon: '/icon.svg' }); } catch { /* ignore */ }
        }
      }
    },
    [wicketAlertsEnabled]
  );

  // Auto-dismiss in-app wicket toast
  useEffect(() => {
    if (!wicketEvent) return;
    const t = setTimeout(() => setWicketEvent(null), 5500);
    return () => clearTimeout(t);
  }, [wicketEvent]);

  const handlePredictionScored = useCallback((evt) => {
    setLastScoredEvent({ ...evt, ts: Date.now() });
  }, []);

  const {
    status,
    isOnline,
    scorecard,
    cachedAt,
    balls,
    leaderboard,
    chatMessages,
    summaries,
    lastSeq,
    replayBanner,
    error,
    forceReconnect,
  } = useMatchSocket(MATCH_ID, {
    onWicket: handleWicket,
    onPredictionScored: handlePredictionScored,
  });

  async function toggleWicketAlerts() {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (typeof Notification === 'undefined') {
      setWicketAlertsEnabled(true); // still enables in-app alerts
      return;
    }
    if (Notification.permission === 'granted') {
      setWicketAlertsEnabled(true);
      return;
    }
    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      setWicketAlertsEnabled(permission === 'granted');
    }
  }

  return (
    <div className="min-h-screen bg-stadium-bg text-slate-900 pb-20 lg:pb-10">
      <Header
        status={status}
        lastSeq={lastSeq}
        wicketAlertsEnabled={wicketAlertsEnabled}
        onToggleWicketAlerts={toggleWicketAlerts}
        onOpenAuth={() => setAuthOpen(true)}
        onReconnect={forceReconnect}
      />

      <main id="main-content" className="mx-auto max-w-7xl space-y-4 px-3 pt-4 sm:px-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
          >
            {error}
          </div>
        )}

        <Scoreboard
          scorecard={scorecard}
          isOffline={!isOnline || status === 'offline'}
          cachedAt={cachedAt}
        />

        <AdminPanel matchId={MATCH_ID} />

        <InningsSummaryCard summaries={summaries} />

        {/* Desktop 3-column command centre */}
        <div className="hidden gap-4 lg:grid lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <BallFeed balls={balls} replayBanner={replayBanner} />
          </div>

          <div className="space-y-4 lg:col-span-4">
            <PredictionsPanel
              matchId={MATCH_ID}
              scorecard={scorecard}
              lastScoredEvent={lastScoredEvent}
              onOpenAuth={() => setAuthOpen(true)}
            />
            <LeaderboardPanel leaderboard={leaderboard} />
          </div>

          <div className="space-y-4 lg:col-span-3">
            <FanChatPanel
              matchId={MATCH_ID}
              messages={chatMessages}
              onOpenAuth={() => setAuthOpen(true)}
            />
            <AskMatchPanel matchId={MATCH_ID} />
          </div>
        </div>

        {/* Mobile-first tabbed view */}
        <div className="lg:hidden">
          {mobileTab === 'feed' && <BallFeed balls={balls} replayBanner={replayBanner} />}
          {mobileTab === 'predict' && (
            <PredictionsPanel
              matchId={MATCH_ID}
              scorecard={scorecard}
              lastScoredEvent={lastScoredEvent}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {mobileTab === 'board' && <LeaderboardPanel leaderboard={leaderboard} />}
          {mobileTab === 'chat' && (
            <FanChatPanel
              matchId={MATCH_ID}
              messages={chatMessages}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {mobileTab === 'ask' && <AskMatchPanel matchId={MATCH_ID} />}
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Match centre sections"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-stadium-border bg-white/95 backdrop-blur-md shadow-[0_-1px_12px_rgba(15,23,42,0.06)] lg:hidden"
      >
        <div className="grid grid-cols-5" role="tablist">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-600' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'scale-110' : ''}`} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <WicketToast event={wicketEvent} onDismiss={() => setWicketEvent(null)} />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
