// SRS-10 FR-4 (design-system composites) and FR-11.1 (get-colors).
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { API_TOKEN_TYPES } from '@/types/tokensTypes';
import { pluginTool } from './pluginTool';

// strict: an unknown key must not be dropped, which would leave the whole page as the scope
const scope = z.strictObject({
  shapeIds: z.array(z.string()).max(2000).optional().describe('These shapes and their children.'),
  pageId: z.string().optional().describe('A whole page. Writes need the open page.'),
  selection: z.boolean().optional().describe('The shapes the user selected.'),
}).optional().describe('Which shapes: shapeIds, pageId or selection. Default: the open page. At most 2000 shapes.');

const colorRef = z.object({
  hex: z.string().optional().describe('A raw colour such as #1E66F5.'),
  libraryColorId: z.string().optional().describe('A library colour id from get-library.'),
  libraryId: z.string().optional().describe('For a colour of a connected library.'),
}).describe('Give hex or libraryColorId.');

const colorItem = z.object({
  name: z.string().min(1),
  path: z.string().optional(),
  color: z.string().describe('Hex colour.'),
  opacity: z.number().min(0).max(1).optional(),
});

const typographyItem = z.object({
  name: z.string().min(1),
  path: z.string().optional(),
  fontFamily: z.string().min(1),
  fontWeight: z.union([z.string(), z.number()]).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  fontSize: z.union([z.string(), z.number()]),
  lineHeight: z.union([z.string(), z.number()]).optional(),
  letterSpacing: z.union([z.string(), z.number()]).optional(),
  textTransform: z.enum(['uppercase', 'capitalize', 'lowercase']).optional(),
});

const token = z.object({
  type: z.enum(/** @type {[string, ...string[]]} */ ([...API_TOKEN_TYPES])),
  name: z.string().min(1).describe('Dotted name such as color.brand.500.'),
  value: z.union([z.string(), z.number(), z.array(z.string()), z.record(z.string(), z.any())])
    .describe('Value, or a reference such as {color.brand.500}. Shadow and typography take objects.'),
  description: z.string().optional(),
});

export const toolsDesignSystem = [
  pluginTool({
    id: 'get-colors',
    name: 'GetColorsTool',
    type: T.GET_COLORS,
    description: `Lists the colours used in a scope with how often, which shapes use them, and whether they are
      linked to a library colour. Not merged; extract-design-system merges near-identical colours.`,
    inputSchema: z.object({ scope, limit: z.number().int().min(1).max(500).optional() }),
  }),
  pluginTool({
    id: 'extract-design-system',
    name: 'ExtractDesignSystemTool',
    type: T.EXTRACT_DESIGN_SYSTEM,
    long: true,
    description: `Read-only. Finds what a scope already uses: a palette (colours closer than mergeDistance ΔE are
      merged), text styles, spacing (layout gaps and paddings) and corner radii, each with use counts, example
      shape ids and a proposed name. Use it before promote-to-library or create-design-system.`,
    inputSchema: z.object({
      scope,
      mergeDistance: z.number().min(0).max(20).optional().default(2).describe('ΔE2000 below which colours merge.'),
      minUses: z.number().int().min(1).optional().default(1),
    }),
  }),
  pluginTool({
    id: 'promote-to-library',
    name: 'PromoteToLibraryTool',
    type: T.PROMOTE_TO_LIBRARY,
    long: true,
    description: `Creates library colours and typographies from values used on the page and, with link: true,
      links the shapes that use those raw values to them. Equal library items are reused. Everything is checked
      first. Changing more than 50 shapes saves a version first.`,
    // strict, as replace-color: a shapeIds beside scope would link layers nobody named
    inputSchema: z.strictObject({
      scope,
      colors: z.array(colorItem).max(100).optional(),
      typographies: z.array(typographyItem).max(50).optional().describe('Texts with the same family, size (and weight if given) get linked.'),
      link: z.boolean().optional().default(true),
      replaceExisting: z.boolean().optional().default(false),
    }),
  }),
  pluginTool({
    id: 'replace-color',
    name: 'ReplaceColorTool',
    type: T.REPLACE_COLOR,
    long: true,
    description: `Replaces a colour in a scope (default: open page). from, to: hex or library colour; a library
      target links the shapes. Hex to hex also changes gradient stops, a library colour does not. Over 50
      shapes saves a version.`,
    // strict: a shapeIds beside scope would be dropped, and the whole page recoloured
    inputSchema: z.strictObject({ scope, from: colorRef, to: colorRef }),
  }),
  pluginTool({
    id: 'create-design-system',
    name: 'CreateDesignSystemTool',
    type: T.CREATE_DESIGN_SYSTEM,
    long: true,
    description: `Builds a design system in one call and one undo step: library colours and typographies (grouped
      under name), token sets, and themes. colorTokens: true also makes a colour token per library colour in the
      first token set. All input is checked first; on failure what can be removed is removed and the rest is
      reported. Returns the ids created.`,
    inputSchema: z.object({
      name: z.string().min(1).describe('System name; becomes the path prefix of library items.'),
      colors: z.array(colorItem).max(100).optional(),
      typographies: z.array(typographyItem).max(50).optional(),
      tokenSets: z.array(z.object({
        name: z.string().min(1),
        active: z.boolean().optional().default(true),
        tokens: z.array(token).max(300),
      })).max(20).optional(),
      themes: z.array(z.object({
        group: z.string().optional().default('').describe('Themes in a group exclude each other, such as "Mode".'),
        name: z.string().min(1),
        sets: z.array(z.string()).describe('Token set names this theme turns on.'),
        active: z.boolean().optional(),
      })).max(20).optional(),
      colorTokens: z.boolean().optional().default(false),
      replaceExisting: z.boolean().optional().default(false),
    }),
  }),
];
