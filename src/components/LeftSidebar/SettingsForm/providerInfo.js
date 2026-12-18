// What each provider card and key field says (SRS-4 FR-1.2).
export const PROVIDER_INFO = {
  openai: {
    name: "OpenAI",
    pitch: "One key for text and images, straight from OpenAI.",
    capabilities: ["Text", "Images"],
    keyPlaceholder: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  openrouter: {
    name: "OpenRouter",
    pitch: "One key for many models from many labs, OpenAI's included.",
    capabilities: ["Text", "Images"],
    keyPlaceholder: "sk-or-…",
    keyUrl: "https://openrouter.ai/keys",
  },
};

export const otherProvider = (p) => (p === "openai" ? "openrouter" : "openai");
