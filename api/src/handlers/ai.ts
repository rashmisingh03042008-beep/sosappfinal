import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { z } from 'zod';
import { AppError, handleError, ok, parseJsonBody, requireUserId } from '../lib/http.js';
import { logger } from '../lib/logger.js';

const chatSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string }>;
  };
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    message?: string;
  };
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  try {
    requireUserId(event);
    const method = event.requestContext.http.method.toUpperCase();
    if (method !== 'POST') {
      throw new AppError(405, 'BAD_REQUEST', 'Method not allowed');
    }

    const { message } = chatSchema.parse(parseJsonBody(event));
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new AppError(503, 'INTERNAL_ERROR', 'Gemini is not configured');
    }

    const model = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [
              {
                text: 'You are a concise, calm safety assistant. Never present AI guidance as emergency services. For immediate danger, tell the user to contact local emergency services.',
              },
            ],
          },
          contents: [{ role: 'user', parts: [{ text: message }] }],
        }),
        signal: AbortSignal.timeout(60000),
      },
    );

    const result = (await response.json()) as GeminiResponse;
    if (!response.ok) {
      throw new AppError(
        502,
        'INTERNAL_ERROR',
        `Gemini request failed: ${result.error?.message || response.statusText}`,
      );
    }

    const reply = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text)
      .filter((text): text is string => Boolean(text))
      .join('')
      .trim();

    if (!reply) {
      throw new AppError(502, 'INTERNAL_ERROR', 'Gemini returned no text');
    }

    logger.info('Gemini chat completed', { action: 'ai_chat' });
    return ok({ reply });
  } catch (error) {
    return handleError(error);
  }
}
