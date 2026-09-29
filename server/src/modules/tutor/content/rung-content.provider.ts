import type { DiagnosisPacketV0, PreparedRungContent } from '../tutor.types';

export interface RungContentRequest {
  packet: DiagnosisPacketV0;
  finalAnswer: string | null;
}

export interface RungContentProvider {
  get(request: RungContentRequest): PreparedRungContent;
}
