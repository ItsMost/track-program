// Isometric holds: writing, editing and showing them. A hold keeps its own
// fields: reps (per set), holdSec, rest ("between reps / between sets"),
// percentage (effort), kneeAngle and perSide. getHold also reads older days,
// where the seconds were typed into reps.
import { getHold, parseCount } from './loadModel.js';

// "4 × 3 s", or "30 s" for one long hold.
export const holdText = (hold) => {
  if (!hold) return '';
  if (hold.missing) return String(hold.reps);
  const text = hold.reps > 1 ? `${hold.reps} × ${hold.secText} s` : `${hold.secText} s`;
  return hold.showSides ? `${text} each side` : text;
};

// Time under tension of the whole drill.
export const holdTotalSec = (drill) => {
  const hold = getHold(drill);
  return hold ? (parseCount(drill.sets) || 1) * hold.reps * hold.sec * hold.sides : 0;
};

// Move an older hold to the separate fields. Same work, same load.
export const toHoldDrill = (drill) => {
  if (drill.holdSec != null) return drill;
  const hold = getHold(drill);
  return {
    ...drill,
    reps: hold ? String(hold.reps) : String(drill.reps ?? ''),
    holdSec: hold && !hold.missing ? hold.secText : '',
    unit: 'sec',
  };
};

// The drill is no longer a hold: drop the hold fields.
export const toRepsDrill = (drill, unit) => {
  const next = { ...drill, unit };
  delete next.holdSec;
  delete next.kneeAngle;
  return next;
};

// The library table has no seconds column, so both numbers share reps ("4x3s").
export const toLibraryReps = ({ reps, holdSec }) => {
  if (!holdSec) return reps || '';
  return (parseCount(reps) || 1) > 1 ? `${reps}x${holdSec}s` : String(holdSec);
};
export const fromLibraryReps = (drill) => (getHold(drill) ? toHoldDrill(drill) : drill);

export const splitRest = (rest) => {
  const parts = String(rest ?? '').split('/').map((p) => p.trim());
  return parts.length > 1 ? { rep: parts[0], set: parts[1] } : { rep: '', set: parts[0] };
};
export const joinRest = (rep, set) => (rep ? `${rep} / ${set}` : set);
