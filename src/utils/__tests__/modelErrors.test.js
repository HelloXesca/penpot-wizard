import { describe, it, expect } from 'vitest';
import { classifyModelError, formatModelErrorForChat, redactProviderText, MODEL_ERROR_TYPES } from '../modelErrors.js';

const cls = (e) => classifyModelError(e).type;

describe('classifyModelError', () => {
  it('detects the OpenAI spend-limit message from the gallery run and keeps ids out', () => {
    const msg = 'Your API key has reached its configured spend limit. Update your limit at https://platform.openai.com/goto/api-keys/key_5dEMmeTgoXe8PSAY?target_org_id=org-KevIiCgfvNJJJHkrtUcI5T0R&target_project_id=proj_2laTKBg0o0i6VeKHaUO4aCWX.';
    const info = classifyModelError(new Error(msg));
    expect(info.type).toBe('SpendLimit');
    expect(info.retryable).toBe(false);
    expect(info.message).not.toMatch(/org-Kevi|proj_2la|key_5dEM/);
    expect(info.userMessage).toMatch(/spend limit/i);
  });
  it.each([
    [{ statusCode: 401, message: 'Incorrect API key provided: sk-abcdefghijkl' }, 'AuthError'],
    [{ statusCode: 429, message: 'Rate limit reached for requests' }, 'RateLimit'],
    [{ message: 'You exceeded your current quota, please check your plan and billing details' }, 'QuotaExceeded'],
    [{ data: { error: { code: 'insufficient_quota', message: 'x' } } }, 'QuotaExceeded'],
    [{ message: 'Your input exceeds the context window of this model.' }, 'ContextWindow'],
    [{ statusCode: 503, message: 'Service Unavailable' }, 'ProviderUnavailable'],
    [{ message: 'An error occurred while processing your request. You can retry your request' }, 'ProviderUnavailable'],
    [{ message: 'Failed to fetch' }, 'Network'],
    [{ name: 'AbortError', message: 'The operation was aborted' }, 'Aborted'],
    ['something odd', 'Unknown'],
    [undefined, 'Unknown'],
  ])('classifies %j as %s', (err, type) => {
    expect(cls(err)).toBe(type);
    expect(MODEL_ERROR_TYPES).toContain(type);
  });
  it('marks only transient types as retryable', () => {
    expect(classifyModelError({ statusCode: 429 }).retryable).toBe(true);
    expect(classifyModelError({ statusCode: 401 }).retryable).toBe(false);
  });
  it('redacts keys and bearer tokens', () => {
    expect(redactProviderText('key sk-proj-ABCDEFGH12345 and Bearer abcdefgh12345')).not.toMatch(/ABCDEFGH|abcdefgh1/);
  });
  it('shows provider detail in chat only for unknown errors', () => {
    expect(formatModelErrorForChat(classifyModelError({ statusCode: 429 }))).not.toMatch(/429/);
    expect(formatModelErrorForChat(classifyModelError('weird failure'))).toMatch(/weird failure/);
  });
});
