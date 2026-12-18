import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import type { Config } from '../config.js';
import { AppError } from '../errors.js';
export type AiMessage = Anthropic.Beta.BetaMessageParam;
export type AiTool = Anthropic.Beta.BetaTool;
export interface AiRequest {
  system: string;
  messages: AiMessage[];
  tools?: AiTool[];
  output: z.ZodType;
  maxTokens: number;
  signal: AbortSignal;
}
// The only place that talks to a model. It receives text that the caller has
// already filtered for the viewer, and makes no authorization decisions.
export interface AiProvider {
  timeoutMs: number;
  create(request: AiRequest): Promise<Anthropic.Beta.BetaMessage>;
}
export const unavailable = () =>
  new AppError(
    503,
    'AI_UNAVAILABLE',
    'AI isn’t available right now. Everything else in FRAME still works.',
  );
export function claudeProvider(
  config: Pick<Config, 'AI_MODEL' | 'AI_TIMEOUT_MS' | 'AI_DAILY_LIMIT'>,
  options: ConstructorParameters<typeof Anthropic>[0] = {},
): AiProvider {
  const client = new Anthropic({
    timeout: config.AI_TIMEOUT_MS,
    maxRetries: 1,
    ...options,
  });
  let day = '',
    used = 0;
  return {
    timeoutMs: config.AI_TIMEOUT_MS,
    async create({ system, messages, tools, output, maxTokens, signal }) {
      const today = new Date().toISOString().slice(0, 10);
      if (day !== today) [day, used] = [today, 0];
      if (++used > config.AI_DAILY_LIMIT) throw unavailable();
      return client.beta.messages.create(
        {
          model: config.AI_MODEL,
          max_tokens: maxTokens,
          system,
          messages,
          ...(tools ? { tools } : {}),
          output_config: {
            effort: 'low',
            format: betaZodOutputFormat(output),
          },
          // A request declined by a safety classifier is retried on the model
          // Anthropic recommends for it.
          fallbacks: 'default',
          betas: ['server-side-fallback-2026-07-01'],
        },
        { signal },
      );
    },
  };
}
// Reads a finished, schema-checked answer. Refusals, truncated output and
// malformed JSON all count as "no answer".
export function readOutput<T extends z.ZodType>(
  message: Anthropic.Beta.BetaMessage,
  schema: T,
): z.output<T> {
  if (message.stop_reason !== 'end_turn')
    throw new Error(`Model stopped: ${message.stop_reason}`);
  const text = message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('');
  return schema.parse(JSON.parse(text));
}
