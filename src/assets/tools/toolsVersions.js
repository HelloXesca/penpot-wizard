// SRS-10 FR-9: versions and file health. Not scriptable (FR-13.1).
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';

const versionKey = {
  createdAt: z.string().min(1).describe('createdAt of the version, as list-versions returns it.'),
  label: z.string().min(1).describe('Label of the version, as list-versions returns it ("Autosave" for autosaves).'),
};

export const toolsVersions = [
  pluginTool({
    id: 'save-version',
    name: 'SaveVersionTool',
    type: T.SAVE_VERSION,
    long: true,
    description: `Saves a named version of the whole file, which the user can restore from the History panel.
      Use it before a big change the user may want to undo. Returns label and createdAt.`,
    inputSchema: z.object({ label: z.string().min(1).max(80) }),
  }),
  pluginTool({
    id: 'list-versions',
    name: 'ListVersionsTool',
    type: T.LIST_VERSIONS,
    long: true,
    description: `Lists saved versions of the file, newest first: label, createdAt, createdBy, isAutosave.
      Versions have no id: createdAt plus label identify one. Autosaves are left out unless includeAutosaves.`,
    inputSchema: z.object({
      mine: z.boolean().optional().default(false).describe('Only versions the current user saved.'),
      includeAutosaves: z.boolean().optional().default(false),
      limit: z.number().int().min(1).max(100).optional().default(20),
    }),
  }),
  pluginTool({
    id: 'restore-version',
    name: 'RestoreVersionTool',
    type: T.RESTORE_VERSION,
    long: true,
    description: `Restores the whole file to a saved version. Everything changed since then is replaced, so only
      do it when the user asks. A version of the current state is saved first (checkpoint). Read the page
      again afterwards.`,
    inputSchema: z.object(versionKey),
  }),
  pluginTool({
    id: 'pin-version',
    name: 'PinVersionTool',
    type: T.PIN_VERSION,
    long: true,
    description: 'Turns an autosave into a kept version so Penpot does not delete it. Only autosaves can be pinned.',
    inputSchema: z.object(versionKey),
  }),
  pluginTool({
    id: 'validate-file',
    name: 'ValidateFileTool',
    type: T.VALIDATE_FILE,
    long: true,
    description: 'Checks the file for structural errors Penpot knows about. Returns { code, hint, shapeId, pageId } per error.',
    inputSchema: z.object({ limit: z.number().int().min(1).max(500).optional().default(100) }),
  }),
];
