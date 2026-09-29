import { Logger } from '@nestjs/common';
import type { TutorPolicyConfig } from '../policy/policy.v1';
import { ladderFor } from '../policy/policy.v1';
import type {
  DiagnosisPacketV0,
  InterventionDecision,
  RungName,
  TutorResponse,
  TutorSessionState,
} from '../tutor.types';

export interface RenderInput {
  decision: InterventionDecision;
  language: 'en' | 'hinglish';
  targetQuote: string | null;
  state: TutorSessionState;
  packet: DiagnosisPacketV0;
  config: TutorPolicyConfig;
  /** Parallel question text only. The parallel answer is never passed in. */
  parallelQuestion: string | null;
}

const FEELING = /\b(feel|feeling|worry|worried|proud|frustrated|sorry|anxious|sad|happy)\b/i;
const rendererLog = new Logger('TutorTextRenderer');

/**
 * Fixed templates. At most two sentences. The answer string is copied only when
 * the decision released the ANSWER rung.
 */
export function renderTutorResponse(input: RenderInput): TutorResponse {
  const { decision, language } = input;
  const releasedHelp = helpText(decision);
  const text = renderText(input, releasedHelp);
  const templateId = `tutor-text@1/${language}/${decision.intent}`;
  if (FEELING.test(text)) {
    rendererLog.warn(JSON.stringify({ event: 'tutor.template_violation', templateId }));
  }
  return {
    text,
    ...(releasedHelp?.latex ? { latex: releasedHelp.latex } : {}),
    targetQuote: input.targetQuote,
    source: 'template',
    templateId,
    allowAnswerButton: nextHelpIsAnswer(
      ladderFor(input.config, input.packet.errorType),
      input.state,
    ),
  };
}

export function nextHelpIsAnswer(ladder: readonly RungName[], state: TutorSessionState): boolean {
  if (state.phase === 'CLOSED' || state.phase === 'PARALLEL' || state.phase === 'RECAP')
    return false;
  const index = ladder.indexOf(state.currentRung);
  if (index < 0 || index + 1 >= ladder.length) return false;
  if (ladder[index + 1] !== 'ANSWER') return false;
  return state.releasedRungs.includes(ladder[index]);
}

function helpText(decision: InterventionDecision): { text: string; latex?: string } | null {
  const released = decision.released;
  if (!released) return null;
  if (released.rung === 'ANSWER') {
    return decision.intent === 'reveal_answer'
      ? { text: released.text, latex: released.latex }
      : null;
  }
  if (decision.intent === 'reveal_answer') return null;
  return { text: released.text, latex: released.latex };
}

function renderText(
  input: RenderInput,
  releasedHelp: { text: string; latex?: string } | null,
): string {
  const hi = input.language === 'hinglish';
  const quote = input.targetQuote?.trim() || '';
  switch (input.decision.intent) {
    case 'invite_explanation':
      return hi
        ? `Is line ko saath mein dekhte hain: "${quote}". Batao, yahan tumne kya kiya aur kyun?`
        : `Let's look at this line together: "${quote}". Can you tell me what you did here and why?`;
    case 'invite_walkthrough':
      return hi
        ? `Apna working mujhe walk through karke dikhao. Tumne kaise start kiya?`
        : `Walk me through your working. How did you start?`;
    case 'probe_explanation':
      return hi ? `Tumne yeh step kyun kiya?` : `What made you do that step?`;
    case 'note_explanation':
      return hi
        ? `Maine jo tumne likha woh note kar liya. Aage kya try karna chahte ho?`
        : `I noted what you wrote. What do you want to try next?`;
    case 'ask_targeted_question':
    case 'give_hint':
    case 'show_worked_step_ask_why':
      return releasedHelp?.text || (hi ? `Aage kya try karoge?` : `What do you want to try next?`);
    case 'reveal_answer': {
      const answer = releasedHelp?.text ?? '';
      const parallel = input.decision.toPhase === 'PARALLEL' ? input.parallelQuestion : null;
      if (hi) {
        return parallel ? `Jawab hai ${answer}. ${parallel}` : `Jawab hai ${answer}.`;
      }
      return parallel ? `The answer is ${answer}. ${parallel}` : `The answer is ${answer}.`;
    }
    case 'confirm_fixed':
      return hi
        ? `Tumne original question theek kar liya. Working mein kya badla?`
        : `You fixed the original question. What changed in your working?`;
    case 'encourage_retry':
      if (input.decision.reasons.some((reason) => reason.includes('unparseable'))) {
        return hi
          ? `Main yeh check nahi kar paya. Kaun sa answer tum check karna chahte ho?`
          : `I could not check that as written. What answer do you want me to check?`;
      }
      return hi
        ? `Yeh match nahi karta. Aage kya check karoge?`
        : `That does not match. What should you check next?`;
    case 'offer_hint_or_think':
      return hi
        ? `Tum sochte reh sakte ho, ya hint maang sakte ho. Kya karna chahte ho?`
        : `You can keep thinking, or ask for a hint. What do you want to do?`;
    case 'pause':
      return hi
        ? `Main rukta hoon. Ready hone par tum kis line ko dekhna chahte ho?`
        : `I'll wait. What do you want to look at when you are ready?`;
    case 'pose_parallel': {
      const question = input.parallelQuestion?.trim();
      if (!question) {
        return hi
          ? `Tumne original question theek kar liya. Working mein kya badla?`
          : `You fixed the original question. What changed in your working?`;
      }
      return hi
        ? `Tumne original theek kiya. ${question}`
        : `You fixed the original question. ${question}`;
    }
    case 'parallel_feedback': {
      const correct = input.decision.reasons.some((reason) => reason.includes('parallel_correct'));
      if (correct) {
        return hi
          ? `Similar question match ho gaya. Isme se kya yaad rakhoge?`
          : `That matches the similar question. What will you remember from this?`;
      }
      if (input.decision.terminal) {
        return hi
          ? `Similar question ke tries yahin khatam. Original line par kya dobara karoge?`
          : `That was the last try on the similar question. What will you redo on the original line?`;
      }
      return hi
        ? `Similar question se match nahi hua. Aage kya try karoge?`
        : `That does not match the similar question. What will you try next?`;
    }
    case 'redirect_to_help_button':
      return hi
        ? `Next step ke liye Hint dabao. Pehle batao, is line mein tumne kya kiya?`
        : `Tap Hint when you want the next step. First, tell me what you did in this line.`;
    case 'close':
      if (input.decision.outcome === 'disputed') {
        return hi
          ? `Maine note kar liya ki tum is grade se agree nahi karte. Grade change nahi hua.`
          : `I recorded that you disagree with this grade. The grade itself is unchanged.`;
      }
      return hi
        ? `Yahin rukte hain. Baad mein kis line par wapas aana chahte ho?`
        : `We'll stop here. What do you want to come back to later?`;
    default:
      return hi ? `Aage kya try karoge?` : `What do you want to try next?`;
  }
}
