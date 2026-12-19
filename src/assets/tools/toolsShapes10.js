// SRS-10 FR-6.4 to FR-6.6 (masks, flatten, SVG import) and FR-7.5 (open-prototype).
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { createMaskSchema, removeMaskSchema, flattenShapesSchema, importSvgSchema } from '@/types/shapeTypes';
import { pluginTool } from './pluginTool';

export const toolsShapes10 = [
  pluginTool({
    id: 'create-mask',
    name: 'CreateMaskTool',
    type: T.CREATE_MASK,
    description: `Groups the shapes and turns the group into a mask: the bottom shape (lowest in the layer order)
      clips the others. Returns the group id.`,
    inputSchema: createMaskSchema,
  }),
  pluginTool({
    id: 'remove-mask',
    name: 'RemoveMaskTool',
    type: T.REMOVE_MASK,
    description: 'Turns a mask group back into a plain group. The shapes stay grouped.',
    inputSchema: removeMaskSchema,
  }),
  pluginTool({
    id: 'flatten-shapes',
    name: 'FlattenShapesTool',
    type: T.FLATTEN_SHAPES,
    description: `Converts shapes (rectangles, ellipses, texts, booleans, groups) into editable paths. Returns the
      new path ids; the original shapes are replaced.`,
    inputSchema: flattenShapesSchema,
  }),
  pluginTool({
    id: 'import-svg',
    name: 'ImportSvgTool',
    type: T.IMPORT_SVG,
    description: `Imports SVG markup (up to 256 KB) as editable shapes. Refused when the SVG has a <script>, event
      attributes (onload...), or links and url() references to anything but a local #id; the message lists
      what to remove. width scales it keeping the ratio.`,
    inputSchema: importSvgSchema,
  }),
];

/** Not scriptable (FR-13.1). */
export const toolsPrototype10 = [
  pluginTool({
    id: 'open-prototype',
    name: 'OpenPrototypeTool',
    type: T.OPEN_PROTOTYPE,
    description: `Opens Penpot's prototype viewer on the current page. Use it only when the user asks to see or
      try the prototype. It cannot start a chosen flow.`,
    inputSchema: z.object({}),
  }),
];
