// SRS-14 FR-3.7, FR-3.8: OpenAI prices that cannot be read at run time.
//
// OpenAI has no API for its prices. For most OpenAI models the panel reads them from OpenRouter's
// public model list (FR-3.1). This file holds the OpenAI models that list does not have:
// the image models and the specialized text models. Read by hand from
// https://developers.openai.com/api/docs/pricing (Standard tier) on CHECKED_ON.
// A test fails when CHECKED_ON is more than 90 days old (SRS-14 AC-10): read the page again,
// update the numbers and the date.
//
// All prices are USD per 1M tokens. `cachedInput: null` means the page lists no cached price
// (cached tokens are then charged at `input`). `long` applies when a request's input tokens are
// above `minPromptTokens` (272K on OpenAI's page; the Specialized table says only "long context",
// so the same threshold is assumed). `long: null` means no long-context price is listed.

export const CHECKED_ON = '2026-12-19';
export const SOURCE_URL = 'https://developers.openai.com/api/docs/pricing';

const LONG_CONTEXT_MIN_TOKENS = 272000;

const t = (input, cachedInput, output, cacheWrite, long) => ({
  input,
  cachedInput,
  output,
  cacheWrite, // 30-minute cache write; null when not listed
  long: long
    ? { minPromptTokens: LONG_CONTEXT_MIN_TOKENS, input: long[0], cachedInput: long[1], output: long[2], cacheWrite: long[3] }
    : null,
});

/**
 * Text models on OpenAI's page that OpenRouter's list does not have (checked on CHECKED_ON).
 * The general models (gpt-6.x, gpt-5.x, gpt-4.1, gpt-4o, gpt-5.3-codex, gpt-5.6-cyber…) are left
 * out on purpose: OpenRouter lists them at the same prices, and its list stays up to date.
 */
export const OPENAI_TEXT_PRICES = {
  // Cyber, Trusted Access: Daybreak
  'gpt-6-cyber': t(20.0, 2.0, 100.0, 25.0, [40.0, 4.0, 150.0, 50.0]),
  'gpt-5.5-cyber-preview': t(12.5, 1.25, 75.0, null, null),
  // Life Sciences, Trusted Access: Rosalind
  'gpt-6-rosalind': t(10.0, 1.0, 50.0, 12.5, [20.0, 2.0, 75.0, 25.0]),
  'gpt-rosalind-research': t(5.0, 0.5, 25.0, null, null),
  'gpt-rosalind-discovery': t(5.0, 0.5, 25.0, null, null),
  // Legal model configurations
  'gpt-6.2-astra-law': t(8.0, 0.4, 40.0, 10.0, [16.0, 0.8, 60.0, 20.0]),
  'gpt-6-astra-law': t(10.0, 1.0, 50.0, null, [20.0, 2.0, 75.0, null]),
  // Healthcare model configurations (OpenAI: promotional pricing at least through 2026-12-31)
  'gpt-6.3-astra-healthcare': t(8.0, 0.4, 40.0, 10.0, [16.0, 0.8, 60.0, 20.0]),
  'gpt-6.2-astra-healthcare': t(8.0, 0.4, 40.0, 10.0, [16.0, 0.8, 60.0, 20.0]),
  'gpt-6.2-sol-healthcare': t(2.0, 0.1, 10.0, 2.5, [4.0, 0.2, 15.0, 5.0]),
  'gpt-6-astra-healthcare': t(10.0, 1.0, 50.0, null, [20.0, 2.0, 75.0, null]),
  'gpt-6.1-sol-healthcare': t(2.0, 0.1, 10.0, null, [4.0, 0.2, 15.0, null]),
  'gpt-6.1-terra-healthcare': t(1.0, 0.05, 5.0, 1.25, [2.0, 0.1, 7.5, 2.5]),
  'gpt-6-luna-healthcare': t(0.1, 0.01, 0.5, 0.125, [0.2, 0.02, 0.75, 0.25]),
  // ChatGPT, Search (web search tool fees are not counted: the wizard does not use OpenAI's tools)
  'chat-latest': t(5.0, 0.5, 30.0, null, null),
  'gpt-5-search-api': t(1.25, 0.125, 10.0, null, null),
};

/**
 * Image models. OpenAI prices them per token, not per image: the same size and quality can use
 * different token counts, and quality `auto` depends on the image. OpenAI returns the tokens of
 * each call, so the cost is input tokens × textInput + output tokens × imageOutput.
 * Cached input does not apply to the Images API.
 */
export const OPENAI_IMAGE_PRICES = {
  'gpt-image-2.6-sunburst': { textInput: 5.0, imageInput: 8.0, imageOutput: 30.0 },
  'gpt-image-2.6-flare': { textInput: 5.0, imageInput: 8.0, imageOutput: 30.0 },
  'gpt-image-2.5-sunburst': { textInput: 5.0, imageInput: 8.0, imageOutput: 30.0 },
  'gpt-image-2.5-flare': { textInput: 5.0, imageInput: 8.0, imageOutput: 30.0 },
  'gpt-image-2': { textInput: 5.0, imageInput: 8.0, imageOutput: 30.0 },
};

/**
 * Shut down by OpenAI (the API no longer serves them), so they need no price: o1, o3, o3-mini,
 * o3-pro, o4-mini, gpt-4, gpt-4-turbo, gpt-3.5-turbo, dall-e-2, dall-e-3, gpt-image-1,
 * gpt-image-1-mini, gpt-image-1.5, chatgpt-image-latest. Listed so a reader does not add them back.
 */
export const OPENAI_SHUT_DOWN = [
  'o1', 'o3', 'o3-mini', 'o3-pro', 'o4-mini', 'gpt-4', 'gpt-4-turbo', 'gpt-3.5-turbo',
  'dall-e-2', 'dall-e-3', 'gpt-image-1', 'gpt-image-1-mini', 'gpt-image-1.5', 'chatgpt-image-latest',
];
