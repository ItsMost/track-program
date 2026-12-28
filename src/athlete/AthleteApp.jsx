import { useCallback, useEffect, useState } from 'react';
import { Activity, Apple, CalendarDays, ClipboardCheck, LineChart, Loader2, LogOut } from 'lucide-react';
import { getMyProfile, PortalError, saveForOffline, sendOutbox } from './api';
import { getConnection, resetConnection } from './connection';
import { clearCopies, readCopy } from './offlineCopy';
import SyncBanner, { useConnection, useOutbox } from './SyncBanner.jsx';
import { weekStartOf } from './cairoDate';
import WeekView from './WeekView.jsx';
import CheckInForm from './CheckInForm.jsx';
import GymTimer from './GymTimer.jsx';
import ProgressView from './ProgressView.jsx';
import NutritionView from './NutritionView.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const CODE_KEY = 'tracklab_athlete_code';
const readSavedCode = () => {
  try { return localStorage.getItem(CODE_KEY) || ''; } catch { return ''; }
};
const saveCode = (code) => {
  try { code ? localStorage.setItem(CODE_KEY, code) : localStorage.removeItem(CODE_KEY); } catch { /* storage blocked */ }
};

const RETRY_MS = 20000;
const KEPT_TEXT = "Saved on this phone. It will be sent when you're online.";

export default function AthleteApp() {
  const [code, setCode] = useState(readSavedCode);
  const [profile, setProfile] = useState(null);
  const [checking, setChecking] = useState(!!readSavedCode());
  const [loginError, setLoginError] = useState('');
  const [tab, setTab] = useState('week');
  const [session, setSession] = useState(null); // { date, drills } for the gym timer
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }, []);

  const signIn = useCallback(async (candidate) => {
    setChecking(true);
    setLoginError('');
    try {
      const data = await getMyProfile(candidate);
      setProfile(data);
      setCode(candidate);
      saveCode(candidate);
    } catch (e) {
      setProfile(null);
      if (e instanceof PortalError && e.code === 'invalid_code') saveCode('');
      setLoginError(e.message);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const saved = readSavedCode();
    if (saved) signIn(saved);
  }, [signIn]);

  // Send what is waiting, then show the newest program. Quiet: nothing on screen is reset.
  const [version, setVersion] = useState(0);
  const sync = useCallback(async () => {
    if (!code) return;
    await sendOutbox(code);
    try {
      const data = await getMyProfile(code);
      setProfile((prev) => {
        if (!prev) return prev;
        const same = JSON.stringify(prev.athlete) === JSON.stringify(data.athlete);
        if (same && prev.today === data.today) return prev;
        return { ...data, athlete: same ? prev.athlete : data.athlete };
      });
      if (!data.offline) {
        await saveForOffline(code, data);
        setVersion((v) => v + 1);
      }
    } catch { /* the next try or the next opening shows the problem */ }
  }, [code]);

  const signedIn = !!profile;
  const athleteId = profile?.athlete.id;
  const { offline } = useConnection();
  const { waiting } = useOutbox(athleteId);
  useEffect(() => {
    if (!signedIn) return undefined;
    sync();
    const now = () => { resetConnection(); sync(); };
    const onVisible = () => { if (document.visibilityState === 'visible') now(); };
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn, sync]);

  // Weak signal gives no "online" event: keep trying while something is missing.
  const needsRetry = signedIn && (offline || waiting.length > 0);
  useEffect(() => {
    if (!needsRetry) return undefined;
    const t = setInterval(sync, RETRY_MS);
    return () => clearInterval(t);
  }, [needsRetry, sync]);

  const drillTitle = (date, drillId) => {
    const days = readCopy(code, `week:${weekStartOf(date)}`)?.data?.workouts || [];
    return days.find((w) => w.workout_date === date)?.drills?.find((d) => d.id === drillId)?.title || 'Exercise';
  };

  const signOut = () => {
    const warnings = [
      waiting.length > 0 && `${waiting.length} not sent yet. They stay on this phone and are sent when you sign in here again.`,
      getConnection().offline && "You have no internet, so you can't open your program again until you are online.",
    ].filter(Boolean);
    if (warnings.length && !window.confirm(`${warnings.join('\n\n')}\n\nChange code anyway?`)) return;
    clearCopies(code);
    saveCode('');
    setCode('');
    setProfile(null);
    setSession(null);
  };

  if (!profile) {
    return <CodeLogin busy={checking} error={loginError} onSubmit={signIn} initial={code} />;
  }

  if (session) {
    return (
      <GymTimer
        code={code}
        date={session.date}
        today={profile.today}
        drills={session.drills}
        athlete={profile.athlete}
        onExit={(saved) => {
          setSession(null);
          if (saved) showToast(saved === 'kept' ? KEPT_TEXT : 'Session saved');
        }}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-50 font-sans">
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-orange-500 flex items-center justify-center shrink-0">
              <Activity className="w-4.5 h-4.5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold leading-tight truncate">{profile.athlete.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Track Lab</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1.5 rounded-lg"
            >
              <LogOut className="w-4 h-4" /> Change code
            </button>
          </div>
        </div>
      </header>

      <SyncBanner athleteId={athleteId} drillTitle={drillTitle} onSend={() => { resetConnection(); return sync(); }} />

      <main className="max-w-md mx-auto px-4 pt-4 pb-28 break-words">
        {tab === 'week' ? (
          <WeekView
            key={profile.current_week_start}
            version={version}
            code={code}
            today={profile.today}
            currentWeekStart={profile.current_week_start}
            onStartSession={(date, drills) => setSession({ date, drills })}
          />
        ) : tab === 'checkin' ? (
          <CheckInForm code={code} today={profile.today} onSaved={(data) => showToast(data?.queued ? KEPT_TEXT : 'Check-in saved')} />
        ) : tab === 'fuel' ? (
          <NutritionView code={code} version={version} />
        ) : (
          <ProgressView code={code} today={profile.today} version={version} />
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-md mx-auto grid grid-cols-4">
          <TabButton active={tab === 'week'} onClick={() => setTab('week')} icon={CalendarDays} label="Program" />
          <TabButton active={tab === 'checkin'} onClick={() => setTab('checkin')} icon={ClipboardCheck} label="Check-in" />
          <TabButton active={tab === 'fuel'} onClick={() => setTab('fuel')} icon={Apple} label="Fuel" />
          <TabButton active={tab === 'progress'} onClick={() => setTab('progress')} icon={LineChart} label="Progress" />
        </div>
      </nav>

      {toast && (
        <div role="status" className="fixed bottom-20 inset-x-0 flex justify-center z-30 pointer-events-none">
          <span className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-sm font-medium shadow-lg mx-4 text-center">{toast}</span>
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, icon: Icon, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${active ? 'text-orange-600 dark:text-orange-400' : 'text-slate-500 dark:text-slate-400'}`}
    >
      <Icon className="w-5 h-5" />
      {label}
    </button>
  );
}

function CodeLogin({ busy, error, onSubmit, initial }) {
  const [value, setValue] = useState(initial || '');
  const clean = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8);
  return (
    <div className="relative min-h-[100dvh] flex items-center justify-center px-4 bg-slate-50 dark:bg-slate-950 font-sans">
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-3">
        <ThemeToggle />
      </div>
      <form
        onSubmit={(e) => { e.preventDefault(); if (clean.length === 8) onSubmit(clean); }}
        className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-tight text-slate-900 dark:text-slate-50">Track Lab</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Athlete sign-in</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="athlete-code" className="block text-sm font-medium text-slate-700 dark:text-slate-200">Your access code</label>
          <input
            id="athlete-code"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
            value={clean}
            onChange={(e) => setValue(e.target.value)}
            placeholder="8 characters"
            className="w-full px-3 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-50 text-xl tracking-[0.3em] font-semibold text-center outline-none focus:ring-2 focus:ring-orange-500"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">Your coach gives you this code. This phone remembers it.</p>
        </div>
        {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        <button
          type="submit"
          disabled={busy || clean.length !== 8}
          className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Open my program
        </button>
      </form>
    </div>
  );
}
