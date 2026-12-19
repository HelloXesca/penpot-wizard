// SRS-10 FR-11.2 to FR-11.4: focus, viewport, active users. Not scriptable (FR-13.1).
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';

export const toolsViewport = [
  pluginTool({
    id: 'focus-shapes',
    name: 'FocusShapesTool',
    type: T.FOCUS_SHAPES,
    description: `Shows shapes to the user: opens their page if needed, selects them and zooms to them.
      All shapes must be on one page.`,
    inputSchema: z.object({
      shapeIds: z.array(z.string().min(1)).min(1).max(200),
      select: z.boolean().optional().default(true),
      zoom: z.boolean().optional().default(true),
    }),
  }),
  pluginTool({
    id: 'set-viewport',
    name: 'SetViewportTool',
    type: T.SET_VIEWPORT,
    description: 'Changes the user\'s view: zoom (1 = 100%), or fit: "all" to fit everything, "reset" for 100%.',
    inputSchema: z.object({
      zoom: z.number().min(0.01).max(256).optional(),
      fit: z.enum(['all', 'reset']).optional(),
    }),
  }),
  pluginTool({
    id: 'get-active-users',
    name: 'GetActiveUsersTool',
    type: T.GET_ACTIVE_USERS,
    description: 'Lists the people in this file right now: name and colour.',
    inputSchema: z.object({}),
  }),
];
