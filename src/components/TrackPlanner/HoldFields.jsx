import { useId } from 'react';
import { getHold, isPerSideDrill, parseCount } from '../../data/loadModel.js';
import { holdTotalSec, joinRest, splitRest, toHoldDrill } from '../../data/holds.js';

const INPUT = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white font-medium text-sm outline-none focus:ring-2 focus:ring-orange-500';

function Field({ label, ...input }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-slate-500 mb-1.5 uppercase">{label}</label>
      <input id={id} type="text" className={INPUT} {...input} />
    </div>
  );
}

// One isometric hold in separate fields. onChange gets the whole updated drill.
// `library`: the library table has no columns for the knee angle or per side.
export default function HoldFields({ drill, onChange, library = false }) {
  const hold = toHoldDrill(drill);
  const rest = splitRest(hold.rest);
  const set = (patch) => onChange({ ...hold, ...patch });
  const info = getHold(hold);
  const total = holdTotalSec(hold);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
        <Field label="Reps per set" inputMode="numeric" placeholder="e.g. 4" value={hold.reps ?? ''} onChange={(e) => set({ reps: e.target.value })} />
        <Field label="Hold (seconds)" inputMode="numeric" placeholder="e.g. 3" value={hold.holdSec} onChange={(e) => set({ holdSec: e.target.value })} />
        <Field
          label="Rest between reps (s)"
          inputMode="numeric"
          placeholder="e.g. 3"
          value={rest.rep.replace(/s$/i, '')}
          onChange={(e) => {
            const v = e.target.value.trim();
            set({ rest: joinRest(/^\d+(\.\d+)?$/.test(v) ? `${v}s` : v, rest.set) });
          }}
        />
        <Field label="Rest between sets" placeholder="e.g. 2m" value={rest.set} onChange={(e) => set({ rest: joinRest(rest.rep, e.target.value) })} />
        {!library && (
          <Field label="Knee angle (°)" placeholder="0 = straight" value={hold.kneeAngle ?? ''} onChange={(e) => set({ kneeAngle: e.target.value })} />
        )}
        {!library && (
          <label className="self-end flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 dark:text-white font-medium text-sm cursor-pointer">
            <input type="checkbox" checked={isPerSideDrill(hold)} onChange={(e) => set({ perSide: e.target.checked })} />
            Per side (x2)
          </label>
        )}
      </div>
      <p className={`text-xs font-semibold ${info?.missing ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {info?.missing
          ? 'Write the hold seconds: the timer and the load need them.'
          : `${parseCount(hold.sets) || 1} × ${info.reps} × ${info.secText} s${info.sides === 2 ? ' × 2 sides' : ''} = ${total} s under tension`}
      </p>
    </div>
  );
}
