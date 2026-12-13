// Coach-side speed tests (track_athlete_tests; RLS: coach only).
import { supabase } from '../../supabaseClient';

const COLS = 'id, athlete_id, test_date, test_key, value, timing, valid, note, created_at, updated_at';

export async function fetchAthleteTests(athleteId) {
  const { data, error } = await supabase
    .from('track_athlete_tests')
    .select(COLS)
    .eq('athlete_id', athleteId)
    .order('test_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function addAthleteTest(athleteId, { test_date, test_key, value, timing, valid, note }) {
  const { data, error } = await supabase
    .from('track_athlete_tests')
    .insert({ athlete_id: athleteId, test_date, test_key, value, timing, valid, note: note?.trim() || null })
    .select(COLS)
    .single();
  if (error) throw error;
  return data;
}

export async function updateAthleteTest(id, patch) {
  const { data, error } = await supabase
    .from('track_athlete_tests')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(COLS)
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAthleteTest(id) {
  const { error } = await supabase.from('track_athlete_tests').delete().eq('id', id);
  if (error) throw error;
}
