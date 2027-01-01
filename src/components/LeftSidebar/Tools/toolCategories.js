// Groups the tool registry into categories people can scan and filter by.
// Tools listed in ID_CATEGORY (and any id containing "image") are grouped by id,
// theme tools go with the design tokens, and the rest by their registry `group`
// when it names a category. Anything left over is "Other". Display only.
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
  DocumentDuplicateIcon,
  ViewfinderCircleIcon,
  PuzzlePieceIcon,
  BuildingLibraryIcon,
  PaintBrushIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  ArrowUpOnSquareIcon,
} from '@heroicons/react/24/outline';

export const CATEGORY_ORDER = [
  'code',
  'query',
  'pages',
  'view',
  'shapes',
  'modify',
  'compound',
  'layout',
  'reorder',
  'components',
  'library',
  'designSystem',
  'tokens',
  'interactions',
  'flows',
  'media',
  'comments',
  'review',
  'versions',
  'export',
  'knowledge',
  'other',
];

export const CATEGORY_LABELS = {
  code: 'Code mode',
  query: 'Read the file',
  pages: 'Pages',
  view: 'View & navigation',
  shapes: 'Create shapes',
  modify: 'Edit shapes',
  compound: 'Compound shapes',
  layout: 'Layout',
  reorder: 'Order & arrange',
  components: 'Components',
  library: 'Libraries & styles',
  designSystem: 'Design system',
  tokens: 'Design tokens',
  interactions: 'Interactions',
  flows: 'Flows',
  media: 'Images & icons',
  comments: 'Comments',
  review: 'Design review',
  versions: 'Versions',
  export: 'Export & code',
  knowledge: 'Knowledge',
  other: 'Other',
};

export const CATEGORY_ICONS = {
  code: CommandLineIcon,
  query: EyeIcon,
  pages: DocumentDuplicateIcon,
  view: ViewfinderCircleIcon,
  shapes: SquaresPlusIcon,
  modify: PencilSquareIcon,
  compound: Square3Stack3DIcon,
  layout: ViewColumnsIcon,
  reorder: ArrowsUpDownIcon,
  components: PuzzlePieceIcon,
  library: BuildingLibraryIcon,
  designSystem: PaintBrushIcon,
  tokens: SwatchIcon,
  interactions: CursorArrowRaysIcon,
  flows: PlayCircleIcon,
  media: PhotoIcon,
  comments: ChatBubbleLeftRightIcon,
  review: ClipboardDocumentCheckIcon,
  versions: ClockIcon,
  export: ArrowUpOnSquareIcon,
  knowledge: BookOpenIcon,
  other: WrenchScrewdriverIcon,
};

const ID_CATEGORY = new Map(
  Object.entries({
    code: ['run-script', 'describe-api'],
    knowledge: ['penpot-user-guide-rag', 'design-styles-rag'],
    media: ['get-icon-list', 'draw-icon', 'render-preview', 'look-at'],
    query: ['get-user-data', 'get-active-users'],
    comments: ['add-comment', 'list-comments', 'reply-comment', 'resolve-comment', 'delete-comment', 'comment-issues'],
    review: ['beauty-check', 'beauty-judge', 'dismiss-suggestion', 'validate-file'],
    versions: ['list-versions', 'save-version', 'pin-version', 'restore-version'],
    view: ['open-page', 'focus-shapes', 'set-viewport', 'open-prototype'],
    export: ['export-shapes', 'generate-code'],
    designSystem: ['get-design-system-home', 'audit-design-system', 'plan-relocation'],
    pages: ['delete-page'],
    components: ['delete-component'],
    tokens: ['remove-tokens-set', 'delete-token-theme'],
  }).flatMap(([category, ids]) => ids.map((id) => [id, category]))
);

export function getToolCategory(tool) {
  const byId = ID_CATEGORY.get(tool.id);
  if (byId) return byId;
  if (/image/i.test(tool.id)) return 'media';
  if (tool.group === 'themes') return 'tokens';
  if (tool.group && Object.hasOwn(CATEGORY_LABELS, tool.group)) return tool.group;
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
