import { AlertTriangle, ChevronDown, Info } from 'lucide-react';

const STYLE = {
  over: 'text-rose-700 dark:text-rose-400',
  under: 'text-amber-700 dark:text-amber-400',
  note: 'text-slate-600 dark:text-slate-300',
};

// Coach-only list of things to look at in this week (src/data/weekChecks.js).
export default function ProgramChecks({ warnings, dose, defaultOpen = true }) {
  if (!warnings.length) return null;
  return (
    <section aria-label="Program checks" className="print:hidden sticky left-0 px-2 md:px-4 pt-2 md:pt-3">
      <details open={defaultOpen} className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
        <summary className="flex items-center gap-2 cursor-pointer list-none text-[13px] font-semibold text-slate-800 dark:text-slate-100">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
          <span className="flex-1">
            Program checks: {warnings.length}
            <span className="ml-2 font-normal text-slate-500 dark:text-slate-400" title="Heavy holds and heavy slow raises, seconds per leg this week">
              Heavy calf work {dose.seconds} s per leg
            </span>
          </span>
          <ChevronDown className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <ul className="mt-1.5 space-y-1.5 text-[13px] leading-snug">
          {warnings.map((w) => (
            <li key={w.key} className={`flex gap-2 ${STYLE[w.level]}`}>
              {w.level === 'note' ? <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
              <div className="min-w-0">
                <p>{w.text}</p>
                {w.items && (
                  <ul className="mt-0.5 list-disc pl-4 text-slate-600 dark:text-slate-300">
                    {w.items.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">Only you see this. Nothing in the program is changed.</p>
      </details>
    </section>
  );
}
