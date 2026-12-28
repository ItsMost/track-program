import React, { useState, memo } from 'react';
import {
  Edit2,
  Trash2,
  Copy,
  ChevronUp,
  ChevronDown,
  Percent,
  Clock,
  Info,
  Zap,
  Dumbbell,
  Target,
  Activity
} from 'lucide-react';
import { calculateRunningLoad, getBuildUpMeters, getBuildUpIntensity, PACE_SEGMENTS, SEGMENT_STRUCTURE, isCoreOrAccessory, getHold } from '../../data/loadModel.js';
import { holdText } from '../../data/holds.js';
import { kneeLabel } from '../../athlete/gymTimer.js';
import { resolveLiftMax } from '../../data/liftMapping';
import { paceSources, describeSource } from '../../data/speedTests.js';

const CATEGORY_META = {
  speed: {
    icon: Zap,
    color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/30 border-amber-500/20',
    labelColor: 'text-amber-600 dark:text-amber-400',
    label: 'Speed'
  },
  tempo: {
    icon: Activity,
    color: 'text-cyan-500 bg-cyan-50 dark:bg-cyan-950/30 border-cyan-500/20',
    labelColor: 'text-cyan-600 dark:text-cyan-400',
    label: 'Tempo'
  },
  plyometrics: {
    icon: Zap,
    color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/30 border-amber-500/20',
    labelColor: 'text-amber-600 dark:text-amber-400',
    label: 'Plyos'
  },
  long_jump: {
    icon: Zap,
    color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500/20',
    labelColor: 'text-emerald-600 dark:text-emerald-400',
    label: 'Long Jump'
  },
  triple_jump: {
    icon: Zap,
    color: 'text-teal-500 bg-teal-50 dark:bg-teal-950/30 border-teal-500/20',
    labelColor: 'text-teal-600 dark:text-teal-400',
    label: 'Triple Jump'
  },
  endurance: {
    icon: Activity,
    color: 'text-rose-500 bg-rose-50 dark:bg-rose-950/30 border-rose-500/20',
    labelColor: 'text-rose-600 dark:text-rose-400',
    label: 'Endurance'
  },
  anaerobic: {
    icon: Activity,
    color: 'text-red-500 bg-red-50 dark:bg-red-950/30 border-red-500/20',
    labelColor: 'text-red-600 dark:text-red-400',
    label: 'Anaerobic'
  },
  power: {
    icon: Dumbbell,
    color: 'text-sky-500 bg-sky-50 dark:bg-sky-950/30 border-sky-500/20',
    labelColor: 'text-sky-600 dark:text-sky-400',
    label: 'Power'
  },
  strength: {
    icon: Dumbbell,
    color: 'text-sky-500 bg-sky-50 dark:bg-sky-950/30 border-sky-500/20',
    labelColor: 'text-sky-600 dark:text-sky-400',
    label: 'Strength'
  },
  isometric: {
    icon: Target,
    color: 'text-orange-500 bg-orange-50 dark:bg-orange-950/30 border-orange-500/20',
    labelColor: 'text-orange-600 dark:text-orange-400',
    label: 'Isometric'
  },
  mobility: {
    icon: Target,
    color: 'text-orange-500 bg-orange-50 dark:bg-orange-950/30 border-orange-500/20',
    labelColor: 'text-orange-600 dark:text-orange-400',
    label: 'Mobility'
  },
  core: {
    icon: Target,
    color: 'text-purple-500 bg-purple-50 dark:bg-purple-950/30 border-purple-500/20',
    labelColor: 'text-purple-600 dark:text-purple-400',
    label: 'Core'
  },
  physical: {
    icon: Activity,
    color: 'text-slate-500 bg-slate-50 dark:bg-slate-900 border-slate-200',
    labelColor: 'text-slate-600 dark:text-slate-400',
    label: 'Physical'
  }
};

const getBaseCategory = (type) => {
  if (!type) return 'speed';
  const lower = type.toLowerCase();
  if (lower.startsWith('speed')) return 'speed';
  if (lower.startsWith('tempo')) return 'tempo';
  if (lower.startsWith('endurance')) return 'endurance';
  if (lower.startsWith('anaerobic')) return 'anaerobic';
  if (lower.startsWith('power')) return 'power';
  if (lower.startsWith('strength')) return 'strength';
  if (lower.startsWith('isometric')) return 'isometric';
  if (lower.startsWith('plyo')) return 'plyometrics';
  if (lower.startsWith('core')) return 'core';
  if (lower.startsWith('mobility')) return 'mobility';
  if (lower.startsWith('long_jump')) return 'long_jump';
  if (lower.startsWith('triple_jump')) return 'triple_jump';
  return lower;
};

const SUBCATEGORIES = {
  speed: {
    speed_acceleration: 'Acceleration (10-30m)',
    speed_max_velocity: 'Max Velocity / Flys',
    speed_resisted: 'Resisted Sleds (%Vdec)',
    speed_assisted: 'Assisted / Wickets',
    speed_endurance: 'Speed Endurance',
    tempo_extensive: 'Extensive Tempo',
    tempo_intensive: 'Intensive Tempo'
  },
  tempo: {
    tempo_extensive: 'Extensive Tempo',
    tempo_intensive: 'Intensive Tempo'
  },
  endurance: {
    endurance_400: '400m',
    endurance_800: '800m',
    endurance_easy: 'Easy Run',
    endurance_vo2max: 'VO2 Max',
    tempo_extensive: 'Extensive Tempo',
    tempo_intensive: 'Intensive Tempo',
    anaerobic_capacity: 'Anaerobic Capacity',
    anaerobic_lactic_power: 'Lactic Power'
  },
  anaerobic: {
    anaerobic_capacity: 'Anaerobic Capacity',
    anaerobic_lactic_power: 'Lactic Power'
  },
  power: {
    power_speed_strength: 'Speed-Strength (1.0-1.3 m/s)',
    power_strength_speed: 'Strength-Speed (0.75-1.0 m/s)',
    power_starting_strength: 'Starting Strength (>1.3 m/s)',
    power_olympic: 'Olympic Lifts'
  },
  isometric: {
    isometric_yielding: 'Yielding Isometrics',
    isometric_overcoming: 'Overcoming Isometrics (IMTP)',
    isometric_switch: 'Quasi-Iso / Rapid Switches'
  },
  plyometrics: {
    plyo_fast_ssc: 'Fast-SSC (<250ms)',
    plyo_slow_ssc: 'Slow-SSC (>250ms)'
  },
  core: {
    core_rotation: 'Rotation',
    core_anti_rotation: 'Anti-Rotation',
    core_extension: 'Extension',
    core_anti_extension: 'Anti-Extension'
  },
  strength: {
    strength_accelerative: 'Accelerative Strength (0.5-0.75 m/s)',
    strength_maximal: 'Maximal Strength (<0.5 m/s)',
    strength_hamstrings_hip: 'Hamstrings (Hip-Dominant / RDL)',
    strength_hamstrings_knee: 'Hamstrings (Knee-Flexion / Nordic)',
    strength_single_leg: 'Single Leg',
    strength_double_leg: 'Double Leg',
    strength_upper: 'Upper Body'
  },
  mobility: {
    mobility_warmup: 'RAMP Warm-up',
    mobility_recovery: 'Recovery & Flexibility'
  }
};

const getCategoryDisplayName = (type) => {
  const base = getBaseCategory(type);
  const meta = CATEGORY_META[base] || CATEGORY_META.speed;
  const baseLabel = meta.label || base;
  if (SUBCATEGORIES[base] && type !== base) {
    const subLabel = SUBCATEGORIES[base][type];
    if (subLabel) {
      return `${baseLabel} (${subLabel})`;
    }
  }
  return baseLabel;
};

// Short, sentence-case label for the card ("Acceleration", "Resisted sleds")
// instead of "SPEED (ACCELERATION (10-30M))" in tiny capitals.
const getShortCategoryLabel = (type) => {
  const base = getBaseCategory(type);
  const meta = CATEGORY_META[base] || CATEGORY_META.speed;
  const baseLabel = meta.label || base;
  const sub = SUBCATEGORIES[base] && type !== base ? SUBCATEGORIES[base][type] : null;
  const label = (sub || baseLabel).replace(/\s*\(.*?\)\s*/g, ' ').trim();
  // Sentence case, but keep acronyms such as SSC / VBT / RAMP.
  const words = label.split(' ').map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase()));
  const out = words.join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
};

const TimelineCard = memo(function TimelineCard({
  drill,
  day,
  athleteResult,
  paceSources: paceSourcesProp,
  index,
  isLast,
  isPreviewMode,
  athlete,
  onEdit,
  onDelete,
  onCopy,
  onMoveUp,
  onMoveDown,
  onDragStart,
  onDragOver,
  onDrop
}) {
  const [showNotes, setShowNotes] = useState(false);

  const isCore = isCoreOrAccessory(drill);
  const type = (drill.type || 'speed').toLowerCase();
  const baseCategory = isCore ? 'core' : getBaseCategory(type);
  const meta = CATEGORY_META[baseCategory] || CATEGORY_META.speed;
  const IconComponent = meta.icon;

  const calculateSinglePace = (dist, pct) => {
    if (!dist || !pct || dist <= 0 || pct <= 0) return null;

    // Latest valid dated test per distance, else the profile PB (speedTests.js).
    const speedTests = (paceSourcesProp || paceSources(athlete, [])).map((t) => ({ dist: t.dist, time: t.time }));

    if (speedTests.length === 0) return { error: 'No PBs set in Profile' };

    speedTests.sort((a, b) => a.dist - b.dist);

    let time100 = null;
    let exact = speedTests.find(t => t.dist === dist);
    
    if (exact) {
      time100 = exact.time;
    } else {
      // Find bounding tests for interpolation
      let lower = null;
      let higher = null;
      for (const t of speedTests) {
        if (t.dist < dist) {
          if (!lower || t.dist > lower.dist) lower = t;
        }
        if (t.dist > dist) {
          if (!higher || t.dist < higher.dist) higher = t;
        }
      }

      if (lower && higher) {
        const vLower = lower.dist / lower.time;
        const vHigher = higher.dist / higher.time;
        const vDist = vLower + (vHigher - vLower) * ((dist - lower.dist) / (higher.dist - lower.dist));
        time100 = dist / vDist;
      } else if (lower) {
        const vLower = lower.dist / lower.time;
        time100 = dist / vLower;
      } else if (higher) {
        const vHigher = higher.dist / higher.time;
        time100 = dist / vHigher;
      }
    }

    if (!time100) return null;
    
    let adjustedTime = time100;
    if (dist < 100) {
      let scaleFactor = 1.0;
      if (dist <= 10) {
        scaleFactor = 0.55;
      } else if (dist <= 20) {
        scaleFactor = 0.55 + ((dist - 10) / 10) * 0.15;
      } else if (dist <= 30) {
        scaleFactor = 0.70 + ((dist - 20) / 10) * 0.10;
      } else if (dist <= 60) {
        scaleFactor = 0.80 + ((dist - 30) / 30) * 0.13;
      } else {
        scaleFactor = 0.93 + ((dist - 60) / 40) * 0.07;
      }
      adjustedTime = time100 / scaleFactor;
    }

    // Targets are expressed in the same timing as the athlete's PBs.
    // (The old code subtracted 0.24 s from every target, making all targets,
    // tempo included, faster than the athlete's own records support.
    // The 0.24 s hand-to-electronic convention goes the other way: it is
    // ADDED to a hand time, and only for 100/200 m.)
    const targetTime = adjustedTime / (pct / 100);
    return { time: targetTime.toFixed(2), exact: !!exact };
  };

  const calculateTargetPace = () => {
    if (isCore) return null;
    if ((baseCategory !== 'speed' && baseCategory !== 'tempo' && baseCategory !== 'endurance' && baseCategory !== 'anaerobic') || !drill.percentage) return null;

    // Check if this drill has multi-segment distances (Pyramid, Ladder, Double Wave, Combo)
    const segments = PACE_SEGMENTS[drill.title];
    if (segments && segments.length > 0) {
      const results = segments.map((seg) => {
        const p = calculateSinglePace(seg.dist, seg.pct);
        return {
          dist: seg.dist,
          pct: seg.pct,
          time: p?.time || null,
          error: p?.error || null,
        };
      });
      return { segments: results };
    }

    if (!drill.distance) return null;
    const pct = parseFloat(drill.percentage);
    const dist = parseFloat(drill.distance);
    if (isNaN(pct) || isNaN(dist) || dist <= 0 || pct <= 0) return null;
    return calculateSinglePace(dist, pct);
  };

  const calculateTargetLoad = () => {
    if (isCore) return null;
    const isStrengthOrPower = baseCategory === 'strength' || baseCategory === 'power';
    if (!isStrengthOrPower || !drill.percentage) return null;
    const pct = parseFloat(drill.percentage);
    if (isNaN(pct) || pct <= 0) return null;

    const isBW = drill.intensityUnit === 'x BW' || drill.unit === 'x BW';
    const { liftMax, liftName } = resolveLiftMax(drill.title, athlete);

    if (isBW) {
      const bwVal = parseFloat(athlete?.weight) || 70;
      const targetWeight = pct * bwVal;
      if (liftMax) {
        const maxVal = parseFloat(liftMax);
        if (maxVal > 0) {
          const pct1RM = Math.round((targetWeight / maxVal) * 100);
          return { name: liftName || 'BW Load', weight: targetWeight.toFixed(1), pct1RM };
        }
      }
      return { name: liftName || 'BW Load', weight: targetWeight.toFixed(1) };
    }

    if (!liftName) return null; // No match found
    if (!liftMax) return { name: liftName, error: 'No 1RM set' };

    const maxVal = parseFloat(liftMax);
    if (isNaN(maxVal) || maxVal <= 0) return { name: liftName, error: 'Invalid 1RM' };

    const targetWeight = maxVal * (pct / 100);
    return { name: liftName, weight: targetWeight.toFixed(1) };
  };

  const calculateTargetVBT = () => {
    if (isCore) return null;
    const isStrengthOrPower = baseCategory === 'strength' || baseCategory === 'power';
    if (!isStrengthOrPower) return null;

    // Check if drill has explicit custom VBT attributes
    if (drill.targetVelocity || drill.peakVelocity || drill.velocityLoss || drill.velocityLossCutoff || drill.vbtZone) {
      return {
        mean: drill.targetVelocity ? `${drill.targetVelocity} m/s` : null,
        peak: drill.peakVelocity ? `${drill.peakVelocity} m/s` : null,
        loss: drill.velocityLossCutoff ? `${drill.velocityLossCutoff} Cutoff` : (drill.velocityLoss ? `${drill.velocityLoss} Cutoff` : null),
        zone: drill.vbtZone || null,
        isCustom: true
      };
    }

    // Auto-calculate estimation from % 1RM
    const pct = parseFloat(drill.percentage);
    if (isNaN(pct) || pct <= 0) return null;

    const titleLower = (drill.title || '').toLowerCase();
    let meanVel = null;
    let peakVel = null;
    let zone = '';
    let lossCutoff = '10%'; // Default 10% cutoff for sprint/explosive athletes

    if (titleLower.includes('clean') || titleLower.includes('snatch') || titleLower.includes('high pull') || titleLower.includes('jerk')) {
      // Olympic Lift VBT Formulas
      meanVel = Math.max(0.70, (1.65 - (0.007 * pct))).toFixed(2);
      peakVel = Math.max(1.10, (2.30 - (0.010 * pct))).toFixed(2);
      lossCutoff = '10%';
    } else if (titleLower.includes('squat') || titleLower.includes('leg press') || titleLower.includes('deadlift')) {
      // Squat / Lower Body VBT Formulas
      meanVel = Math.max(0.30, (1.40 - (0.011 * pct))).toFixed(2);
      peakVel = (parseFloat(meanVel) * 1.55).toFixed(2);
      lossCutoff = pct >= 80 ? '15%' : '10%';
    } else if (titleLower.includes('bench') || titleLower.includes('press') || titleLower.includes('row')) {
      // Upper Body Pressing VBT Formulas
      meanVel = Math.max(0.25, (1.35 - (0.0115 * pct))).toFixed(2);
      peakVel = (parseFloat(meanVel) * 1.45).toFixed(2);
      lossCutoff = pct >= 80 ? '15%' : '10%';
    } else {
      return null;
    }

    // Determine Zone
    const v = parseFloat(meanVel);
    if (v >= 1.30) zone = 'Speed (>1.3 m/s)';
    else if (v >= 1.00) zone = 'Speed-Strength (1.0-1.3 m/s)';
    else if (v >= 0.75) zone = 'Strength-Speed (0.75-1.0 m/s)';
    else if (v >= 0.50) zone = 'Accelerative (0.50-0.75 m/s)';
    else zone = 'Absolute Strength (<0.50 m/s)';

    return {
      mean: `${meanVel} m/s`,
      peak: `${peakVel} m/s`,
      loss: `${lossCutoff} Cutoff`,
      zone,
      isCustom: false
    };
  };

  const handleEditClick = (e) => {
    e.stopPropagation();
    onEdit(day, drill);
  };

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${drill.title || 'exercise'}"? You can bring it back with Undo.`)) return;
    onDelete(day, drill.id);
  };

  const handleCopyClick = (e) => {
    e.stopPropagation();
    onCopy(drill);
  };

  const hold = getHold(drill);

  const renderParameters = () => {
    if (SEGMENT_STRUCTURE[drill.title]) {
      return SEGMENT_STRUCTURE[drill.title];
    }
    if (hold) return [[drill.sets, holdText(hold)].filter(Boolean).join(' × '), kneeLabel(drill)].filter(Boolean).join(' · ');
    const params = [];
    if (baseCategory === 'speed' || baseCategory === 'endurance' || baseCategory === 'tempo' || baseCategory === 'anaerobic') {
      const parts = [];
      if (drill.sets) parts.push(drill.sets);
      
      const repsNum = parseFloat(drill.reps);
      if (drill.reps && (!drill.sets || isNaN(repsNum) || repsNum > 1)) {
        parts.push(drill.reps);
      }
      
      if (drill.distance) {
        parts.push(`${drill.distance} m`);
      }
      const buildUp = getBuildUpMeters(drill);
      params.push(parts.join(' × ') + (buildUp > 0 ? ` (+${buildUp} m build)` : ''));
    } else {
      if (drill.sets) {
        if (drill.reps) {
          params.push(`${drill.sets} × ${drill.reps}${drill.unit === 'sec' ? ' s' : ''}`);
        } else {
          params.push(`${drill.sets} Sets`);
        }
      } else if (drill.reps) {
        params.push(`${drill.reps} ${drill.unit || 'Reps'}`);
      }
    }
    return params.join(' ');
  };

  return (
    <div
      draggable={!isPreviewMode}
      onDragStart={(e) => onDragStart(e, day, drill, index)}
      onDragOver={onDragOver}
      onDrop={(e) => onDrop(e, day, index)}
      onClick={isPreviewMode ? null : handleEditClick}
      className={`group relative flex items-stretch gap-2 py-1.5 pl-2 pr-1.5 rounded-xl hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-all select-none cursor-pointer ${
        drill.superSetNext 
          ? 'border-b-0 pb-3' 
          : 'border-b border-slate-200 dark:border-slate-800/40 last:border-b-0'
      } print:border-slate-200`}
    >
      {/* Dynamic Left Colored Indicator Stripe */}
      <div className="flex shrink-0 w-1 relative rounded-full overflow-hidden my-0.5">
        <div className={`w-full h-full rounded-full ${
          drill.type === 'tempo_intensive' ? 'bg-cyan-400' :
          baseCategory === 'tempo' ? 'bg-cyan-500' :
          baseCategory === 'speed' || baseCategory === 'plyometrics' ? 'bg-amber-500' :
          baseCategory === 'endurance' ? 'bg-rose-500' :
          baseCategory === 'long_jump' ? 'bg-emerald-500' :
          baseCategory === 'triple_jump' ? 'bg-teal-500' :
          baseCategory === 'power' || baseCategory === 'strength' ? 'bg-sky-500' :
          baseCategory === 'isometric' || baseCategory === 'mobility' ? 'bg-orange-500' :
          baseCategory === 'core' ? 'bg-purple-500' : 'bg-slate-400'
        }`} />
      </div>

      {/* Super Set Vertical Connector Bridge */}
      {drill.superSetNext && (
        <div className="absolute left-[9px] top-[70%] bottom-[-10px] w-0.5 bg-indigo-500 dark:bg-indigo-400 z-20 flex flex-col justify-end items-center">
          <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400 absolute bottom-[-2px]" />
        </div>
      )}

      {/* Info Content Column */}
      <div className="flex-1 min-w-0 z-10 flex flex-col justify-center">
        {/* Drill Title & Quick Action Hover Tray */}
        <div className="flex items-start gap-1">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {drill.type === 'tempo_intensive' ? (
                <span className="text-[11px] font-semibold flex items-center gap-1 text-cyan-600 dark:text-cyan-300 min-w-0">
                  <Activity className="w-3 h-3 shrink-0" />
                  <span className="truncate">Intensive tempo</span>
                </span>
              ) : (
                <span className={`text-[11px] font-semibold flex items-center gap-1 min-w-0 ${meta.labelColor || 'text-slate-500'}`} title={getCategoryDisplayName(drill.type)}>
                  <IconComponent className="w-3 h-3 shrink-0" />
                  <span className="truncate">{getShortCategoryLabel(drill.type)}</span>
                </span>
              )}
              {isCore ? null : drill.percentage ? (
                <span className="tl-num px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
                  {drill.percentage}{(drill.intensityUnit === 'x BW' || drill.unit === 'x BW') ? 'x BW' : '%'} {(baseCategory === 'speed' || baseCategory === 'endurance' || baseCategory === 'tempo' || baseCategory === 'anaerobic') ? 'Vmax' : (baseCategory === 'strength' || baseCategory === 'power') ? '1RM' : 'Effort'}
                </span>
              ) : (drill.intensityUnit === 'BW' || drill.unit === 'BW') ? (
                <span className="px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-300">
                  Bodyweight
                </span>
              ) : null}
            </div>
            <h4 dir="auto" className="text-[14px] font-semibold text-slate-900 dark:text-slate-50 leading-[1.3] tracking-[-0.005em] mt-0.5 pr-1 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
              {drill.title}
            </h4>
          </div>
          
          <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 print:hidden bg-white/95 dark:bg-slate-900/95 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 shadow-sm opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all duration-150 z-20">
            {!isPreviewMode && (
              <>
                <button
                  onClick={(e) => { e.stopPropagation(); onMoveUp(); }}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors"
                  title="Move Up"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onMoveDown(); }}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors"
                  title="Move Down"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
                <button
                  onClick={handleCopyClick}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded transition-colors"
                  title="Copy Exercise"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  onClick={handleEditClick}
                  className="p-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-blue-500 rounded transition-colors"
                  title="Edit Parameters"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
                <button
                  onClick={handleDeleteClick}
                  className="p-0.5 hover:bg-red-50 dark:hover:bg-red-950/20 text-slate-500 dark:text-slate-400 hover:text-red-500 rounded transition-colors"
                  title="Delete Exercise"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Dynamic Inline Parameter Details & Mini Badges */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 select-none">
          {renderParameters() && (
            <span className="tl-num text-[13px] leading-[1.35] text-slate-700 dark:text-slate-200 font-semibold">
              {renderParameters()}
            </span>
          )}

          {hold?.missing && !isPreviewMode && (
            <span className="px-1.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] leading-[1.6] font-semibold">
              Hold seconds missing
            </span>
          )}

          {drill.superSetNext && (
            <span className="px-1.5 rounded-md bg-indigo-500 dark:bg-indigo-600 text-white text-[11px] leading-[1.6] font-semibold">
              Superset
            </span>
          )}

          {drill.rest ? (
            <span className="tl-num text-[12px] text-sky-700 dark:text-sky-400 flex items-center gap-0.5 font-semibold" title="Rest between reps / sets">
              <Clock className="w-3 h-3 text-sky-500" />
              {drill.rest.includes('/') ? (() => {
                // Show only the parts that were filled ("4m / " used to render a dangling "/ set").
                const repRest = drill.rest.split('/')[0].trim();
                const setRest = drill.rest.split('/')[1].trim();
                return (
                  <>
                    {repRest && <span className="text-sky-500 dark:text-sky-400">{repRest}<span className="text-[10px] font-medium opacity-70 ml-0.5">rep</span></span>}
                    {repRest && setRest && <span className="text-slate-350 dark:text-slate-650 mx-0.5">/</span>}
                    {setRest && <span className="text-sky-600 dark:text-sky-400">{setRest}<span className="text-[10px] font-medium opacity-70 ml-0.5">set</span></span>}
                  </>
                );
              })() : (
                drill.rest
              )}
            </span>
          ) : null}

          {/* Running Volume & Estimated Load Badge */}
          {(() => {
            const isRun = !isCore && (baseCategory === 'speed' || baseCategory === 'tempo' || baseCategory === 'endurance' || baseCategory === 'anaerobic');
            if (!isRun) return null;
            let s = parseFloat(String(drill.sets).replace(/[^\d.]/g, '')) || 0;
            let r = parseFloat(String(drill.reps).replace(/[^\d.]/g, '')) || 0;
            let dist = parseFloat(String(drill.distance).replace(/[^\d.]/g, '')) || 0;
            if (dist <= 0) return null;
            const setsMult = s > 0 ? s : 1;
            const repsMult = r > 0 ? r : 1;
            // Build-up meters add to volume but are loaded at a sub-max %.
            const buildUpM = setsMult * repsMult * getBuildUpMeters(drill);
            const mainM = setsMult * repsMult * dist;
            const totalM = mainM + buildUpM;
            const estLoad = Math.round(
              calculateRunningLoad(drill.type, mainM, drill.percentage) +
              calculateRunningLoad(drill.type, buildUpM, getBuildUpIntensity(drill.percentage))
            );
            
            const isIntensive = drill.type === 'tempo_intensive';
            return (
              <span 
                className={`tl-num px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold flex items-center gap-1.5 ${
                  isIntensive 
                    ? 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/10' 
                    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
                }`}
                title={`Total volume: ${totalM} m${buildUpM > 0 ? ` (${mainM} m @${drill.percentage || '--'}% + ${buildUpM} m build-up, sub-max)` : ''} | Estimated load: ~${estLoad} AU`}
              >
                <span>{totalM} m</span>
                {estLoad > 0 && <span className="opacity-70 font-medium">{estLoad} AU</span>}
              </span>
            );
          })()}

          {/* Speed / Tempo Target Pace Calculator Badge */}
          {(() => {
            const pace = calculateTargetPace();
            if (!pace) return null;
            const sources = paceSourcesProp || paceSources(athlete, []);
            const paceBasis = sources.map(describeSource).join('; ');
            const timings = [...new Set(sources.filter((x) => x.source === 'test').map((x) => x.timing))];
            const paceTiming = timings.length === 1 && sources.every((x) => x.source === 'test') ? `(${timings[0]})` : '';
            // No PBs in the profile: show nothing rather than an empty "Target: --" chip.
            if (pace.error) return null;
            if (pace.segments) {
              const isIntensive = drill.type === 'tempo_intensive';
              return (
                <span 
                  className={`tl-num px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold flex items-center gap-1 ${
                    isIntensive 
                      ? 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/10' 
                      : 'text-amber-700 dark:text-amber-400 bg-amber-500/10'
                  }`}
                  title={`Target times per segment. Based on: ${paceBasis}`}
                >
                  Targets {pace.segments.map(s => `${s.dist} m ${s.time ? s.time + ' s' : '--'}`).join(', ')}
                </span>
              );
            }
            const isIntensive = drill.type === 'tempo_intensive';
            return (
              <span 
                className={`tl-num px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold ${
                  isIntensive 
                    ? 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/10' 
                    : 'text-amber-700 dark:text-amber-400 bg-amber-500/10'
                }`}
                title={`Target for ${drill.distance} m at ${drill.percentage}%. Based on: ${paceBasis}`}
              >
                Target {pace.time} s{paceTiming ? ` ${paceTiming}` : ''}
              </span>
            );
          })()}

          {/* Gym Load Calculator Badge */}
          {(() => {
            const load = calculateTargetLoad();
            if (!load) return null;
            if (load.error) {
              return (
                <span className="px-1.5 rounded-md text-[11px] leading-[1.6] font-medium text-slate-500 bg-slate-100 dark:bg-slate-800" title={load.error}>
                  {load.name}: set 1RM in profile
                </span>
              );
            }
            const isBW = drill.intensityUnit === 'x BW' || drill.unit === 'x BW';
            const titleStr = isBW 
              ? `Calculated load for ${load.name} at ${drill.percentage}x Body Weight.`
              : `Calculated load for ${load.name} at ${drill.percentage}% 1RM.`;
            return (
              <span className="tl-num px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold text-sky-700 dark:text-sky-400 bg-sky-500/10" title={titleStr}>
                {load.name} {load.weight} kg{load.pct1RM ? ` (${load.pct1RM}% 1RM)` : ''}
              </span>
            );
          })()}

          {/* VBT Barbell Velocity & Loss Cutoff Badge */}
          {(() => {
            const vbt = calculateTargetVBT();
            if (!vbt) return null;
            return (
              <span 
                className="tl-num text-violet-700 dark:text-violet-400 bg-violet-500/10 px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold flex items-center gap-1.5"
                title={`VBT Target: Mean ${vbt.mean || '--'}, Peak ${vbt.peak || '--'}${vbt.zone ? ` (${vbt.zone})` : ''}. Stop set at ${vbt.loss || '10% Cutoff'}.`}
              >
                {vbt.mean && <span>Mean {vbt.mean}</span>}
                {vbt.peak && <span className="opacity-75 font-medium">Peak {vbt.peak}</span>}
                {vbt.loss && <span className="text-rose-600 dark:text-rose-400">Stop at {vbt.loss}</span>}
              </span>
            );
          })()}

          {/* Research-Grade Scientific Tags */}
          {drill.forceVector && (
            <span className="px-1.5 rounded-md text-[11px] leading-[1.6] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" title={`Force vector: ${drill.forceVector}`}>
              {drill.forceVector}
            </span>
          )}
          {drill.sscType && (
            <span className="px-1.5 rounded-md text-[11px] leading-[1.6] font-medium bg-blue-500/10 text-blue-700 dark:text-blue-400" title={`SSC type: ${drill.sscType}`}>
              {drill.sscType}
            </span>
          )}
          {drill.cnsDemand && !isCore && (
            <span className={`px-1.5 rounded-md text-[11px] leading-[1.6] font-semibold border ${
              drill.cnsDemand === 'High' 
                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30' 
                : drill.cnsDemand === 'Medium'
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
            }`} title={`CNS Demand: ${drill.cnsDemand}`}>
              CNS {drill.cnsDemand.toLowerCase()}
            </span>
          )}

          {drill.details && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowNotes(!showNotes);
              }}
              className="p-0.5 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded print:hidden"
              title="Coaching notes" aria-label="Show coaching notes"
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Expandable Technical Coaching notes */}
        {(showNotes || isPreviewMode) && drill.details ? (
          <p dir="auto" className="mt-1.5 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed pl-2 border-l-2 border-orange-300 dark:border-orange-700 py-0.5">
            {drill.details}
          </p>
        ) : null}

        {/* What was actually done: coach's record + what the athlete logged */}
        {(drill.actual || athleteResult) && (
          <div className="mt-1 space-y-0.5 text-[12px] leading-snug">
            {drill.actual && (
              <p dir="auto" className={`tl-num font-semibold ${/\binvalid\b/i.test(drill.actual) ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`} title="Actual result (coach)">
                ✓ {drill.actual}
              </p>
            )}
            {athleteResult && (athleteResult.result || athleteResult.rpe != null) && (
              <p dir="auto" className="tl-num text-teal-700 dark:text-teal-300" title={`Logged by the athlete${athleteResult.updated_at ? ` on ${new Date(athleteResult.updated_at).toLocaleString('en-GB')}` : ''}`}>
                Athlete: {athleteResult.result || '—'}{athleteResult.rpe != null ? ` · RPE ${athleteResult.rpe}` : ''}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export default TimelineCard;
