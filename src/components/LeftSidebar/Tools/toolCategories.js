// Groups the tool registry into categories people can scan and filter by.
// Scriptable tools carry a `group`; the others are grouped by id.
import {
  CommandLineIcon,
  EyeIcon,
  SquaresPlusIcon,
  PencilSquareIcon,
  Square3Stack3DIcon,
  ViewColumnsIcon,
  ArrowsUpDownIcon,
  CursorArrowRaysIcon,
  PlayCircleIcon,
  SwatchIcon,
  PhotoIcon,
  BookOpenIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

export const CATEGORY_ORDER = [
  'code',
  'query',
  'shapes',
  'modify',
  'compound',
  'layout',
  'reorder',
  'interactions',
  'flows',
  'tokens',
  'media',
  'knowledge',
  'other',
];

export const CATEGORY_LABELS = {
  code: 'Code mode',
  query: 'Read the file',
  shapes: 'Create shapes',
  modify: 'Edit shapes',
  compound: 'Compound shapes',
  layout: 'Layout',
  reorder: 'Order & arrange',
  interactions: 'Interactions',
  flows: 'Flows',
  tokens: 'Design tokens',
  media: 'Images & icons',
  knowledge: 'Knowledge',
  other: 'Other',
};

export const CATEGORY_ICONS = {
  code: CommandLineIcon,
  query: EyeIcon,
  shapes: SquaresPlusIcon,
  modify: PencilSquareIcon,
  compound: Square3Stack3DIcon,
  layout: ViewColumnsIcon,
  reorder: ArrowsUpDownIcon,
  interactions: CursorArrowRaysIcon,
  flows: PlayCircleIcon,
  tokens: SwatchIcon,
  media: PhotoIcon,
  knowledge: BookOpenIcon,
  other: WrenchScrewdriverIcon,
};

const CODE_IDS = new Set(['run-script', 'describe-api']);
const KNOWLEDGE_IDS = new Set(['penpot-user-guide-rag', 'design-styles-rag']);
const MEDIA_IDS = new Set(['get-icon-list', 'draw-icon', 'render-preview', 'look-at']);

export function getToolCategory(tool) {
  if (CODE_IDS.has(tool.id)) return 'code';
  if (KNOWLEDGE_IDS.has(tool.id)) return 'knowledge';
  if (MEDIA_IDS.has(tool.id) || /image/i.test(tool.id)) return 'media';
  if (tool.group && CATEGORY_LABELS[tool.group]) return tool.group;
  return 'other';
}

/** First sentence of a description, whitespace collapsed, capped at `max` characters. */
export function summarize(description = '', max = 140) {
  const text = String(description).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const end = text.search(/[.!?](\s|$)/);
  const first = end > 0 ? text.slice(0, end + 1) : text;
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
}

export function matchesQuery(tool, summary, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return q.split(/\s+/).every((word) =>
    `${tool.name} ${tool.id} ${tool.description || ''}`.toLowerCase().includes(word) ||
    summary.toLowerCase().includes(word)
  );
}
