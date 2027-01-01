// SRS-10 FR-2: pages.
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';

const pageId = z.string().min(1).describe('Page id from get-pages.');

export const toolsPages = [
  pluginTool({
    id: 'get-pages',
    name: 'GetPagesTool',
    type: T.GET_PAGES,
    description: `Lists every page of the file: id, name, isCurrent, shapeCount and its top-level boards.
      Counts as reading the page the user is on.`,
    inputSchema: z.object({}),
  }),
  pluginTool({
    id: 'get-page',
    name: 'GetPageTool',
    type: T.GET_PAGE,
    description: `Reads any page by id, like get-current-page: shapes (up to limit, truncated: true when cut),
      local components, flows and ruler guides. Reading other pages works; writing to them needs open-page first.`,
    inputSchema: z.object({
      pageId,
      limit: z.number().int().min(1).max(1000).optional().describe('Most shapes to return (default 200).'),
    }),
  }),
  pluginTool({
    id: 'create-page',
    name: 'CreatePageTool',
    type: T.CREATE_PAGE,
    description: `Creates a page and returns its pageId. With open: true the user is moved to it, so you can draw
      on it. Penpot only writes to the open page.`,
    inputSchema: z.object({
      name: z.string().min(1).max(120).describe('Page name.'),
      open: z.boolean().optional().default(false).describe('Move the user to the new page.'),
      forUser: z.boolean().optional().describe('true when the user asked to be taken there.'),
    }),
  }),
  pluginTool({
    id: 'modify-page',
    name: 'ModifyPageTool',
    type: T.MODIFY_PAGE,
    description: 'Renames a page.',
    inputSchema: z.object({ pageId, name: z.string().min(1).max(120).describe('New page name.') }),
  }),
  pluginTool({
    id: 'delete-page',
    name: 'DeletePageTool',
    type: T.DELETE_PAGE,
    description: `Deletes a page and everything on it. Refuses the file's last page. If it is the open page,
      the user is moved to a neighbouring page first. A version is saved first (checkpoint).`,
    inputSchema: z.object({ pageId }),
  }),
  pluginTool({
    id: 'open-page',
    name: 'OpenPageTool',
    type: T.OPEN_PAGE,
    description: `Moves the user to a page. Use it only when the user asks to see a page, or when a task needs
      to draw or edit on a page that is not open (Penpot writes only to the open page).`,
    inputSchema: z.object({ pageId, forUser: z.boolean().optional().describe('true when the user asked to see this page.') }),
  }),
  pluginTool({
    id: 'set-ruler-guides',
    name: 'SetRulerGuidesTool',
    type: T.SET_RULER_GUIDES,
    description: `Adds ruler guides to the open page, or to a board with boardId. removeAll: true removes the
      existing ones first. Orientation is horizontal or vertical; value is the position in px.`,
    inputSchema: z.object({
      pageId: z.string().optional().describe('Only the open page can be changed. Omit for the open page.'),
      boardId: z.string().optional().describe('Put the guides on this board instead of the page.'),
      add: z.array(z.object({
        orientation: z.enum(['horizontal', 'vertical']),
        value: z.number().describe('Position in px.'),
      })).max(50).optional(),
      removeAll: z.boolean().optional().default(false),
    }),
  }),
];
