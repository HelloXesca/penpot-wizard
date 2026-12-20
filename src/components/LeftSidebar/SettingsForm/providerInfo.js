// What each provider card and key field says (SRS-4 FR-1.2), and the icons used across the setup.
import {
  CpuChipIcon,
  GlobeAltIcon,
  ChatBubbleLeftRightIcon,
  PhotoIcon,
  ScaleIcon,
} from "@heroicons/react/24/outline";

export const CAPABILITY_ICONS = {
  Text: ChatBubbleLeftRightIcon,
  Images: PhotoIcon,
  Decisions: ScaleIcon,
};

export const PROVIDER_INFO = {
  openai: {
    name: "OpenAI",
    Icon: CpuChipIcon,
    pitch: "One key for text and images, straight from OpenAI.",
    capabilities: ["Text", "Images", "Decisions"],
    keyPlaceholder: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  openrouter: {
    name: "OpenRouter",
    Icon: GlobeAltIcon,
    pitch: "One key for many models from many labs, OpenAI's included.",
    capabilities: ["Text", "Images", "Decisions"],
    keyPlaceholder: "sk-or-…",
    keyUrl: "https://openrouter.ai/keys",
  },
};

export const otherProvider = (p) => (p === "openai" ? "openrouter" : "openai");
