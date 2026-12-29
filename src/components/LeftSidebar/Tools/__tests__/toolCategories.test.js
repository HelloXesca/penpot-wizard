import { describe, expect, it } from 'vitest';
import { $userSelectableTools } from '@/stores/toolsStore';
import { CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_ORDER, getToolCategory } from '../toolCategories';

const tools = $userSelectableTools.get();
const registryIds = tools.map((tool) => tool.id);

const NEWLY_MAPPED = {
  query: ['get-user-data', 'get-active-users'],
  comments: ['add-comment', 'list-comments', 'reply-comment', 'resolve-comment', 'delete-comment', 'comment-issues'],
  review: ['beauty-check', 'beauty-judge', 'dismiss-suggestion', 'validate-file'],
  versions: ['list-versions', 'save-version', 'pin-version', 'restore-version'],
  view: ['open-page', 'focus-shapes', 'set-viewport', 'open-prototype'],
  export: ['export-shapes', 'generate-code'],
};

const toRows = (table) =>
  Object.entries(table).flatMap(([category, ids]) => ids.map((id) => [id, category]));

describe('tool categories', () => {
  it('leaves no registry tool in "other"', () => {
    const uncategorised = tools.filter((tool) => getToolCategory(tool) === 'other').map((tool) => tool.id);
    expect(uncategorised, `tools in "other": ${uncategorised.join(', ')}`).toEqual([]);
  });

  it('has a unique order ending in "other", with a label and a distinct icon for each', () => {
    expect(new Set(CATEGORY_ORDER).size).toBe(CATEGORY_ORDER.length);
    expect(CATEGORY_ORDER.at(-1)).toBe('other');
    expect(Object.keys(CATEGORY_LABELS).sort()).toEqual([...CATEGORY_ORDER].sort());
    expect(Object.keys(CATEGORY_ICONS).sort()).toEqual([...CATEGORY_ORDER].sort());
    const icons = Object.values(CATEGORY_ICONS);
    icons.forEach((icon) => expect(icon).toBeDefined());
    expect(new Set(icons).size).toBe(icons.length);
  });

  it.each(toRows(NEWLY_MAPPED))('puts %s in %s', (id, category) => {
    expect(registryIds).toContain(id);
    expect(getToolCategory({ id })).toBe(category);
  });

  it.each([
    ['components', 'components'],
    ['library', 'library'],
    ['designSystem', 'designSystem'],
    ['pages', 'pages'],
    ['themes', 'tokens'],
  ])('puts the tools of group %s in %s', (group, category) => {
    const members = tools.filter((tool) => tool.group === group);
    expect(members.length).toBeGreaterThan(0);
    members.forEach((tool) => expect(getToolCategory(tool), tool.id).toBe(category));
  });

  it.each(
    toRows({
      code: ['run-script', 'describe-api'],
      knowledge: ['penpot-user-guide-rag', 'design-styles-rag'],
      media: ['get-icon-list', 'draw-icon', 'render-preview', 'look-at', 'generate-image', 'set-image-from-url'],
    })
  )('keeps %s in %s', (id, category) => {
    expect(getToolCategory({ id })).toBe(category);
  });

  it.each([
    { id: 'nope' },
    { id: 'constructor' },
    { id: 'x', group: 'constructor' },
    { id: 'x', group: 'nope' },
  ])('falls back to "other" for %o', (tool) => {
    expect(getToolCategory(tool)).toBe('other');
  });
});
