import type { Match, Player } from './types';
import { supabase } from './supabaseClient';

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function cleanInline(value: string, maximum: number, label: string) {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!cleaned || cleaned.length > maximum) {
    throw new Error(`${label} must contain 1 to ${maximum} characters.`);
  }
  return cleaned;
}

function validRecordId(value: string) {
  if (!value || value.length > 100 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('This record has an invalid identifier.');
  }
  return value;
}

function byteLength(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

async function allRows(table: 'analytics_players' | 'analytics_matches', userId: string) {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client().from(table).select('*')
      .eq('owner_id', userId).range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

export async function loadWorkspace(userId: string): Promise<{ players: Player[]; matches: Match[] }> {
  const [playerRows, matchRows] = await Promise.all([
    allRows('analytics_players', userId), allRows('analytics_matches', userId),
  ]);
  return {
    players: playerRows.map(row => ({
      id: row.id, name: row.name, team: row.team,
      hittingArm: row.hitting_arm, backhand: row.backhand,
      utrRating: Number(row.utr_rating), isSaved: row.is_saved,
    })),
    matches: matchRows.map(row => ({
      id: row.id, date: row.date, config: row.config,
      points: row.points, isCompleted: row.is_completed,
      finalScore: row.final_score, notes: row.notes,
    })).sort((a, b) => b.date.localeCompare(a.date)),
  };
}

export async function upsertPlayer(userId: string, player: Player) {
  const id = validRecordId(player.id);
  const name = cleanInline(player.name, 200, 'Player name');
  const team = player.team
    ? cleanInline(player.team, 200, 'Team')
    : '';
  if (!Number.isFinite(player.utrRating) || player.utrRating < 0 || player.utrRating > 30) {
    throw new Error('UTR rating must be between 0 and 30.');
  }
  const { error } = await client().from('analytics_players').upsert({
    owner_id: userId, id, name, team,
    hitting_arm: player.hittingArm, backhand: player.backhand,
    utr_rating: player.utrRating, is_saved: player.isSaved,
  }, { onConflict: 'owner_id,id' });
  if (error) throw error;
}

export async function removePlayer(userId: string, id: string) {
  validRecordId(id);
  const { error } = await client().from('analytics_players')
    .delete().eq('owner_id', userId).eq('id', id);
  if (error) throw error;
}

export async function upsertMatch(userId: string, match: Match) {
  const id = validRecordId(match.id);
  const finalScore = (match.finalScore || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  const notes = (match.notes || '').replace(/\u0000/g, '');
  if (finalScore.length > 500) throw new Error('The final score is too long.');
  if (notes.length > 10000) throw new Error('Match notes must be 10,000 characters or fewer.');
  if (byteLength(match.config) > 65536) throw new Error('The match setup is too large.');
  if (byteLength(match.points) > 5 * 1024 * 1024) throw new Error('This match contains too much point data.');
  const { error } = await client().from('analytics_matches').upsert({
    owner_id: userId, id, date: match.date,
    config: match.config, points: match.points,
    is_completed: match.isCompleted, final_score: finalScore,
    notes,
  }, { onConflict: 'owner_id,id' });
  if (error) throw error;
}

export async function removeMatch(userId: string, id: string) {
  validRecordId(id);
  const { error } = await client().from('analytics_matches')
    .delete().eq('owner_id', userId).eq('id', id);
  if (error) throw error;
}
