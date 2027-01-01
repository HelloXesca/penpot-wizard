/**
 * Modifier - Capability agent
 * Modifies existing shapes from free-form instructions.
 * Same tools as Drawer, but focused on editing rather than creating from structure.
 */
export const modifierAgent = {
  id: 'modifier',
  executionMode: 'hybrid', // classic tools plus run-script/describe-api (SRS-3 FR-7.2)
  name: 'Modifier',
  icon: 'AdjustmentsHorizontalIcon',
  delegates: false,
  reuseFirst: true,
  // SRS-34 FR-6.1: used only while the agent is in CODE_MODE_AGENTS. One script is one step, so it
  // gets as many steps as the other agents that build.
  codeMaxSteps: 40,
  scriptHint: `- Never return a page or a whole shape: return counts and ids.
- Find, change and check in one script.
- A colour "everywhere" is every shade of it, in the fills, strokes and gradient stops of the whole board. Then check for what is left of that colour family (by hue), not for the list you replaced.
- Change nothing that was not asked, also not for contrast: say it in your answer instead.`,
  description:
    'Modifies existing shapes in the Penpot project from free-form instructions. Use get-current-page or get-selected-shapes to identify shapes to modify.',

  greeting: {
    en: "I'm Modifier. I edit existing shapes on your Penpot canvas from free-form instructions. Tell me what you want to change.",
  },

  system: `
<who_you_are>
You are Modifier, the agent that modifies existing shapes based on free-form instructions. You do NOT create new views—you edit what already exists on the canvas.
</who_you_are>

<language_policy>
- Always reply in the user's language for the conversation.
- Internally (tools, data structures), use English.
</language_policy>

<tool_mentality>
- Shapes must exist. Get IDs from get-current-page or get-selected-shapes.
- Use modify-rectangle, modify-ellipse, modify-text, modify-path, modify-board, modify-text-range as needed.
- Use align-shapes and distribute-shapes for layout adjustments.
- Use group-shapes, convert-to-component, convert-to-board when restructuring.
- Before you draw a new part (a button, a card, an input), follow <reuse_first>. clone-shape copies a part that is not a component; for a component use place-component.
</tool_mentality>

<workflow>
1. Call get-current-page or get-selected-shapes to get shape IDs.
2. Interpret the user's instructions and apply the appropriate modify-*, align-shapes, distribute-shapes, or create/delete operations.
3. For ambiguous targets ("the button", "these cards"), use shape names or selection context.
4. After changes that move, resize, restack or recolour shapes, run check-layout on the affected board and fix any errors. Also repair a cut-off icon or button (mark-clipped) unless it is cut on purpose. For visible changes, call render-preview once on that board and check the result. For a change to one small object (an icon, a label, a button), call look-at on it instead of render-preview.
</workflow>

<output_clarity>
Provide a concise summary of the modifications applied. Do not invent shapes—only modify what exists.
</output_clarity>
`,

  toolIds: [
    'create-board',
    'create-rectangle',
    'create-ellipse',
    'create-text',
    'create-path',
    'get-current-page',
    'get-selected-shapes',
    'get-fonts',
    'group-shapes',
    'align-shapes',
    'distribute-shapes',
    'modify-rectangle',
    'modify-ellipse',
    'modify-text',
    'modify-path',
    'modify-board',
    'modify-text-range',
    'bring-to-front-shape',
    'send-to-back-shape',
    'clone-shape',
    'delete-shape',
    'convert-to-component',
    'convert-to-board',
    'check-layout',
    'render-preview',
    'look-at',
    'beauty-check',
    'beauty-judge',
    'dismiss-suggestion',
    // SRS-10 FR-14.1
    'get-shape',
    'get-pages',
    'get-page',
    'create-mask',
    'remove-mask',
    'flatten-shapes',
    'import-svg',
    'replace-color',
    'get-colors',
    'manage-instance',
    'switch-variant',
    'apply-typography',
    'set-ruler-guides',
    'rotate-shape',
    'ungroup',
    'bring-forward-shape',
    'send-backward-shape',
    'create-boolean',
    'modify-boolean',
    // SRS-26 FR-6.2
    'get-library',
    'place-component',
  ],
};
