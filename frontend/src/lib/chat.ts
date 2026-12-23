import type { components } from "./api-types";

type Message = components["schemas"]["ChatMessage"];

/** One finished exchange. Kept in page memory only. */
export interface Turn {
  question: string;
  answer: string;
  truncated: boolean;
  ms: number;
}

// The server accepts 41 messages and 60,000 characters in total.
const MAX_TURNS = 20;
const MAX_TOTAL = 60_000;
export const MAX_QUESTION = 20_000;
const MAX_ANSWER = 30_000;

/** The messages to send. When a conversation grows too long, the oldest turns are left out. */
export function toMessages(
  turns: Turn[],
  question: string,
): { messages: Message[]; dropped: number } {
  let left = MAX_TOTAL - question.length;
  const kept: Message[] = [];
  let count = 0;
  for (const turn of [...turns].reverse()) {
    const answer = turn.answer.slice(0, MAX_ANSWER);
    left -= turn.question.length + answer.length;
    if (left < 0 || count === MAX_TURNS) break;
    kept.unshift({ role: "user", text: turn.question }, { role: "model", text: answer });
    count += 1;
  }
  return {
    messages: [...kept, { role: "user", text: question }],
    dropped: turns.length - count,
  };
}

export const asText = (turns: Turn[]) =>
  turns.map((turn) => `You: ${turn.question}\n\nModel: ${turn.answer}`).join("\n\n");
