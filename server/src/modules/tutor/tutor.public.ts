import type {
  DiagnosisPacketV0,
  PublicTutorSession,
  PublicTutorTurn,
  TutorSessionState,
} from './tutor.types';
import { RUNG_INDEX } from './tutor.types';

/**
 * The only session shape returned by the API. Server-only fields (content,
 * diagnosis internals, source hash) are not copied.
 */
export function toPublicSession(row: {
  id: string;
  status: string;
  outcome: string | null;
  channel: string;
  policyVersion: string;
  version: number;
  state: unknown;
  diagnosis: unknown;
}): PublicTutorSession {
  const state = row.state as TutorSessionState;
  const diagnosis = row.diagnosis as DiagnosisPacketV0;
  const quote = diagnosis?.quoteMatched ? (diagnosis.target?.quote ?? null) : null;
  return {
    id: row.id,
    status: row.status,
    outcome: row.outcome,
    channel: row.channel === 'voice' ? 'voice' : 'text',
    phase: state.phase,
    currentRung: state.currentRung,
    rungIndex: RUNG_INDEX[state.currentRung],
    targetQuote: quote,
    version: row.version,
    policyVersion: row.policyVersion,
  };
}

export function toPublicTurns(
  turns: Array<{ speaker: string; text: string | null; latex: string | null; rung: string | null }>,
): PublicTutorTurn[] {
  return turns.map((turn) => ({
    speaker: turn.speaker === 'TUTOR' || turn.speaker === 'SYSTEM' ? turn.speaker : 'STUDENT',
    text: turn.text ?? null,
    latex: turn.latex ?? null,
    rung: turn.rung ?? null,
  }));
}
