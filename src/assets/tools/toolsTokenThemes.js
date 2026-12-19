// SRS-10 FR-5.4 to FR-5.7: token themes, set duplication, tokens source.
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';

const themeId = z.string().min(1).describe('Theme id from get-tokens-sets (themes).');

export const toolsTokenThemes = [
  pluginTool({
    id: 'create-token-theme',
    name: 'CreateTokenThemeTool',
    type: T.CREATE_TOKEN_THEME,
    description: `Creates a token theme in a group (for example group "mode", themes "light" and "dark") that
      turns on the given token sets. With activate: true it becomes the active theme of its group and the
      other themes of that group are turned off.`,
    inputSchema: z.object({
      group: z.string().max(80).default('').describe('Theme group, such as "mode" or "brand". Empty for no group.'),
      name: z.string().min(1).max(80),
      setIds: z.array(z.string().min(1)).max(50).default([]).describe('Token set ids from get-tokens-sets.'),
      activate: z.boolean().optional().default(false),
    }),
  }),
  pluginTool({
    id: 'modify-token-theme',
    name: 'ModifyTokenThemeTool',
    type: T.MODIFY_TOKEN_THEME,
    description: 'Renames a token theme, moves it to another group, or adds and removes token sets from it.',
    inputSchema: z.object({
      themeId,
      name: z.string().min(1).max(80).optional(),
      group: z.string().max(80).optional(),
      addSetIds: z.array(z.string().min(1)).max(50).optional(),
      removeSetIds: z.array(z.string().min(1)).max(50).optional(),
    }),
  }),
  pluginTool({
    id: 'activate-token-theme',
    name: 'ActivateTokenThemeTool',
    type: T.ACTIVATE_TOKEN_THEME,
    description: `Turns a token theme on (active: true, the default) or off. Turning one on turns off the other
      themes of its group, as Penpot's Tokens panel does. Use it to switch light and dark mode.`,
    inputSchema: z.object({ themeId, active: z.boolean().optional().default(true) }),
  }),
  pluginTool({
    id: 'delete-token-theme',
    name: 'DeleteTokenThemeTool',
    type: T.DELETE_TOKEN_THEME,
    description: 'Deletes a token theme; its token sets are kept. A version of the file is saved first (checkpoint).',
    inputSchema: z.object({ themeId }),
  }),
  pluginTool({
    id: 'duplicate-tokens-set',
    name: 'DuplicateTokensSetTool',
    type: T.DUPLICATE_TOKENS_SET,
    description: `Copies a token set with all its tokens, for example to start a dark set from the light one.
      Returns the new setId. Give name to rename the copy.`,
    inputSchema: z.object({
      setId: z.string().min(1).describe('Token set id from get-tokens-sets.'),
      name: z.string().min(1).max(120).optional(),
    }),
  }),
  pluginTool({
    id: 'set-tokens-source',
    name: 'SetTokensSourceTool',
    type: T.SET_TOKENS_SOURCE,
    description: `Chooses where the file's tokens come from: this file (its own library id) or a connected
      library. Connect a library first with connect-library.`,
    inputSchema: z.object({ libraryId: z.string().min(1).describe('This file\'s id or a connected library id.') }),
  }),
];
