// SRS-10 FR-3.1, FR-3.7 to FR-3.14: library read, components, instances and variants.
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { pluginTool } from './pluginTool';
import { MAX_NOTE, noteLength, tooLongMessage } from '@/projectSearch/notes';
import { plainColor } from '@/types/shapeTypesSupport';

const componentId = z.string().min(1).describe('Component id from get-library.');
const libraryId = z.string().optional().describe('Connected library id. Omit for this file\'s library.');
const values = z.record(z.string(), z.string()).describe('Variant property name to value, e.g. {"State": "Hover"}.');

/** SRS-23 FR-4.1: the refusal names the length of the note. */
const annotation = z
  .string()
  .max(MAX_NOTE, { error: (issue) => tooLongMessage(noteLength(issue.input)) })
  .optional();

export const toolsComponents = [
  pluginTool({
    id: 'get-library',
    name: 'GetLibraryTool',
    type: T.GET_LIBRARY,
    description: `Reads a library in one call (this file's by default): colours, typographies, components (with
      main instance and variant values), variant sets with their properties and values, and a token summary.
      Filter with include and pathPrefix. Lists are capped by limit.`,
    inputSchema: z.object({
      libraryId,
      include: z.array(z.enum(['colors', 'typographies', 'components', 'variantSets', 'tokens', 'deletedComponents']))
        .optional().describe('Parts to return. Default: all but deletedComponents.'),
      pathPrefix: z.string().optional().describe('Only items whose path or name starts with this, e.g. "Button".'),
      limit: z.number().int().min(1).max(1000).optional().describe('Most items per list (default 200).'),
    }),
  }),
  pluginTool({
    id: 'create-component',
    name: 'CreateComponentTool',
    type: T.CREATE_COMPONENT,
    description: `Turns shapes on the open page into a library component and returns componentId and mainInstanceId.
      Name it with "/" groups, e.g. "Button / Primary" (path "Button", name "Primary").`,
    inputSchema: z.object({
      shapeIds: z.array(z.string().min(1)).min(1).describe('Shapes to turn into the component.'),
      name: z.string().min(1).describe('Component name; "Group / Name" also sets the path.'),
      path: z.string().optional().describe('Group path, e.g. "Button". Overrides a path in the name.'),
      annotation: annotation.describe(`Note shown in the component panel, at most ${MAX_NOTE} characters. Put other names for the component here, for example "Also called: dropdown".`),
      pageId: z.string().optional().describe('Only the open page can be changed.'),
    }),
  }),
  pluginTool({
    id: 'modify-component',
    name: 'ModifyComponentTool',
    type: T.MODIFY_COMPONENT,
    description: 'Renames a component, moves it to another path, or changes its annotation. A note of more than 300 characters is refused with its length.',
    inputSchema: z.object({
      componentId,
      name: z.string().min(1).optional(),
      path: z.string().optional(),
      annotation: annotation.describe(`Note shown in the component panel, at most ${MAX_NOTE} characters.`),
    }),
  }),
  pluginTool({
    id: 'duplicate-component',
    name: 'DuplicateComponentTool',
    type: T.DUPLICATE_COMPONENT,
    description: 'Copies a component (with a new main instance) and returns the new component.',
    inputSchema: z.object({ componentId, name: z.string().min(1).optional().describe('Name of the copy.') }),
  }),
  pluginTool({
    id: 'delete-component',
    name: 'DeleteComponentTool',
    type: T.DELETE_COMPONENT,
    description: `Deletes a component of this file's library. restore-component brings it back.
      A version is saved first (checkpoint).`,
    inputSchema: z.object({ componentId }),
  }),
  pluginTool({
    id: 'restore-component',
    name: 'RestoreComponentTool',
    type: T.RESTORE_COMPONENT,
    description: 'Restores a deleted component. get-library with include ["deletedComponents"] lists them.',
    inputSchema: z.object({ componentId }),
  }),
  pluginTool({
    id: 'place-component',
    name: 'PlaceComponentTool',
    type: T.PLACE_COMPONENT,
    long: true,
    description: `Places a copy of a component on the open page in one step: parent, position, name, variant values
      and overrides of inner layers found by layer name (text, fills, visibility). Returns instanceId and which
      overrides matched no layer or several layers. Refuses deleted components.`,
    inputSchema: z.object({
      componentId,
      libraryId,
      pageId: z.string().optional().describe('Only the open page can be changed.'),
      parentId: z.string().optional().describe('Board or group to put the copy in.'),
      x: z.number().optional(),
      y: z.number().optional(),
      parentX: z.number().optional().describe('X relative to the parent.'),
      parentY: z.number().optional().describe('Y relative to the parent.'),
      name: z.string().optional().describe('Layer name of the copy.'),
      variant: values.optional(),
      overrides: z.array(z.object({
        layer: z.string().min(1).describe('Exact layer name inside the component.'),
        characters: z.string().optional().describe('New text (text layers only).'),
        fills: z.array(z.strictObject({
          fillColor: plainColor('fillColor'),
          fillOpacity: z.number().min(0).max(1).optional(),
          // SRS-10 FR-1.11: an override takes a colour and no library id: strict, so that none is dropped
        }).refine((f) => !!f.fillColor, { message: 'A fill of an override needs fillColor.' })).optional(),
        visible: z.boolean().optional(),
      })).max(50).optional(),
    }),
  }),
  pluginTool({
    id: 'manage-instance',
    name: 'ManageInstanceTool',
    type: T.MANAGE_INSTANCE,
    description: `Acts on a component copy: detach (unlink it), reset-overrides (back to the main), push-to-main
      (copy its changes to the main component), or swap (use another component, needs componentId).
      Detach only when the user asks for it or nothing else can do the task, and say in your reply that you detached it.`,
    inputSchema: z.object({
      shapeId: z.string().min(1).describe('The component copy.'),
      action: z.enum(['detach', 'reset-overrides', 'push-to-main', 'swap']),
      componentId: componentId.optional().describe('For swap: the component to use.'),
      libraryId,
    }),
  }),
  pluginTool({
    id: 'create-variant-set',
    name: 'CreateVariantSetTool',
    type: T.CREATE_VARIANT_SET,
    long: true,
    description: `Combines 2 or more components into a variant set and names its properties and values. The main
      components must be on one page and not in a set yet. Example property: {"name": "State", "values":
      {"<componentId>": "Default", "<otherId>": "Hover"}}. Opens that page if needed.`,
    inputSchema: z.object({
      componentIds: z.array(z.string().min(1)).min(2).max(50),
      properties: z.array(z.object({
        name: z.string().min(1).describe('Property name, e.g. "State".'),
        values: z.record(z.string(), z.string()).describe('componentId to value, one per component.'),
      })).min(1).max(10),
    }),
  }),
  pluginTool({
    id: 'switch-variant',
    name: 'SwitchVariantTool',
    type: T.SWITCH_VARIANT,
    description: `Switches a component copy to another variant of its set, e.g. {"State": "Hover"}. Unchanged
      properties keep their values. Refuses a combination that does not exist and lists those that do.`,
    inputSchema: z.object({
      shapeId: z.string().min(1).describe('The component copy.'),
      values,
    }),
  }),
  pluginTool({
    id: 'modify-variant-set',
    name: 'ModifyVariantSetTool',
    type: T.MODIFY_VARIANT_SET,
    description: `Changes a variant set: add, rename or remove a property, add a variant, or set the values of
      variants. variantSetId comes from get-library.`,
    inputSchema: z.object({
      variantSetId: z.string().min(1),
      addProperty: z.object({ name: z.string().min(1), defaultValue: z.string().optional() }).optional(),
      renameProperty: z.object({ from: z.string().min(1), to: z.string().min(1) }).optional(),
      removeProperty: z.string().optional().describe('Property name to remove.'),
      addVariant: z.object({ values: values.optional() }).optional().describe('Adds a variant; set its values here.'),
      setValues: z.array(z.object({ componentId, values })).max(50).optional(),
    }),
  }),
];
