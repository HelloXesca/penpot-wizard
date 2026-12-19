// SRS-10 FR-3.2, FR-3.3, FR-3.5, FR-3.6: connected libraries, library colours and typographies.
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';

const hex = z.string().describe('Hex colour such as #1E66F5.');
const gradient = z.object({
  type: z.enum(['linear', 'radial']),
  startX: z.number(), startY: z.number(), endX: z.number(), endY: z.number(), width: z.number(),
  stops: z.array(z.object({ color: hex, opacity: z.number().min(0).max(1).optional(), offset: z.number().min(0).max(1) })).min(2),
}).describe('Gradient instead of a solid colour.');

const colorSpec = z.object({
  name: z.string().min(1).describe('Colour name, such as "Primary".'),
  path: z.string().optional().describe('Group path in the Assets panel, such as "Brand / Blue".'),
  color: hex.optional(),
  opacity: z.number().min(0).max(1).optional().describe('0 to 1 (default 1).'),
  gradient: gradient.optional(),
});

const typographySpec = z.object({
  name: z.string().min(1).describe('Typography name, such as "Heading 1".'),
  path: z.string().optional().describe('Group path in the Assets panel.'),
  fontFamily: z.string().min(1).describe('Font family; check it with get-fonts.'),
  fontWeight: z.union([z.string(), z.number()]).optional().describe('400, 700... (default 400).'),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  fontSize: z.union([z.string(), z.number()]).describe('Font size in px.'),
  lineHeight: z.union([z.string(), z.number()]).optional().describe('Line height as a multiplier, such as 1.4.'),
  letterSpacing: z.union([z.string(), z.number()]).optional().describe('Letter spacing in px.'),
  textTransform: z.enum(['uppercase', 'capitalize', 'lowercase']).optional(),
});

export const toolsLibrary = [
  pluginTool({
    id: 'get-available-libraries',
    name: 'GetAvailableLibrariesTool',
    type: T.GET_AVAILABLE_LIBRARIES,
    description: 'Lists the shared libraries this file can use, with counts, and marks the ones already connected.',
    inputSchema: z.object({}),
  }),
  pluginTool({
    id: 'connect-library',
    name: 'ConnectLibraryTool',
    type: T.CONNECT_LIBRARY,
    long: true,
    description: `Connects a shared library to this file (id from get-available-libraries) so its colours,
      typographies and components can be used. Returns its summary.`,
    inputSchema: z.object({ libraryId: z.string().min(1) }),
  }),
  pluginTool({
    id: 'create-library-colors',
    name: 'CreateLibraryColorsTool',
    type: T.CREATE_LIBRARY_COLORS,
    long: true,
    description: `Creates up to 50 colours in the file's library (Assets panel). A colour with the same path and
      name is reused, not duplicated; replaceExisting: true updates it. Library colours cannot be deleted by
      tools, so every colour is checked first and nothing is created if one is invalid.`,
    inputSchema: z.object({
      colors: z.array(colorSpec).min(1).max(50),
      replaceExisting: z.boolean().optional().default(false),
    }),
  }),
  pluginTool({
    id: 'modify-library-color',
    name: 'ModifyLibraryColorTool',
    type: T.MODIFY_LIBRARY_COLOR,
    description: 'Changes a local library colour (name, path, colour, opacity or gradient). Shapes linked to it update too.',
    inputSchema: colorSpec.partial().extend({ colorId: z.string().min(1).describe('Library colour id from get-library.') }),
  }),
  pluginTool({
    id: 'create-library-typographies',
    name: 'CreateLibraryTypographiesTool',
    type: T.CREATE_LIBRARY_TYPOGRAPHIES,
    long: true,
    description: `Creates up to 50 typographies (text styles) in the file's library. The font must exist (an
      unknown font is refused with close matches) and have the weight and style asked for. Same path and name
      is reused; replaceExisting: true updates it. Nothing is created if any item is invalid.`,
    inputSchema: z.object({
      typographies: z.array(typographySpec).min(1).max(50),
      replaceExisting: z.boolean().optional().default(false),
    }),
  }),
  pluginTool({
    id: 'modify-library-typography',
    name: 'ModifyLibraryTypographyTool',
    type: T.MODIFY_LIBRARY_TYPOGRAPHY,
    description: 'Changes a local library typography: name, path, font, weight, style, size, line height, letter spacing or case.',
    inputSchema: typographySpec.partial().extend({ typographyId: z.string().min(1).describe('Typography id from get-library.') }),
  }),
  pluginTool({
    id: 'apply-typography',
    name: 'ApplyTypographyTool',
    type: T.APPLY_TYPOGRAPHY,
    description: `Applies a library typography to whole texts (shapeIds) or to character ranges of texts
      (ranges). The texts stay linked to the typography. Texts must be on the open page.`,
    inputSchema: z.object({
      typographyId: z.string().min(1),
      libraryId: z.string().optional().describe('For a typography of a connected library.'),
      shapeIds: z.array(z.string()).max(200).optional(),
      ranges: z.array(z.object({
        shapeId: z.string(),
        start: z.number().int().min(0),
        end: z.number().int().min(1).describe('End index, exclusive.'),
      })).max(100).optional(),
    }),
  }),
];
