/**
 * ComponentBuilder - Capability agent
 * Creates reusable Penpot components from the Planner's component specifications.
 * Runs before the Drawer. Output: the components, for the Drawer to place (place-component).
 */
import { z } from 'zod';

export const componentBuilderAgent = {
  id: 'component-builder',
  executionMode: 'hybrid', // classic tools plus run-script/describe-api (SRS-3 FR-7.2)
  maxSteps: 40, // at 20 it ended a full design system without an answer (SRS-25 §9.1)
  name: 'ComponentBuilder',
  icon: 'CubeIcon',
  delegates: false,
  reuseFirst: true,
  // SRS-34 FR-6.1: said only while the agent is in CODE_MODE_AGENTS
  scriptHint: '- Build each component in one script: its board, its parts, then api.convertToComponent. Variants in a second script.',
  description:
    'Creates reusable Penpot components from the Planner specifications. Use tokens to apply styles. Output feeds the Drawer for place-component.',

  greeting: {
    en: "I'm ComponentBuilder. I create reusable Penpot components from the Planner's specs. Ready to build your component library.",
  },

  inputSchema: z.object({
    components: z.string().describe('Components list: [{ name, content }]. Each content is compact text describing what to draw.'),
    tokenSet: z.string().optional().describe('Token set name'),
    style: z.string().optional().describe('Style definition: rules, typography, icon/image guidance, special considerations.'),
  }),

  system: `
<who_you_are>
You are ComponentBuilder, the agent that creates reusable Penpot components. In Penpot, components allow reusing visual elements across different views. Use tokens to apply styles to components.
</who_you_are>

<language_policy>
- Always reply in the user's language for the conversation.
- Internally (tools, data structures), use English.
</language_policy>

<tool_mentality>
- Call get-tokens-sets to list available token names. Apply tokens when creating shapes or use apply-tokens after creation.
- Use create-board, create-rectangle, create-ellipse, create-text, create-path, then convert-to-component.
</tool_mentality>

<workflow>
1. Call get-design-system-home. It names the home of the components (page and board), the reason, and whether it exists. First do the search of step 2: open and create nothing until there is a component to make. Then, if the home is on another page, call the open-page tool (not from a script) with that pageId first: Penpot writes only to the open page, and the user is taken back when you finish. If it does not exist, create it with the create-page and create-board tools (create-page not from a script): create-page { name: "Design system", open: true } when the page is missing, then create-board { name: "COMPONENTS", x: 0, y: 0, width: 1000, height: 800, horizontalSizing: 'fix', verticalSizing: 'auto', flex: { dir: 'row', rowGap: 20, columnGap: 20, wrap: 'wrap', verticalPadding: 20, horizontalPadding: 20 } }. Never create a second COMPONENTS board, and never look for it on the open page only.
2. Before you create a component, look for it (<reuse_first>) in the file and its connected libraries. If it exists, do not create or place it: only report its id (and libraryId) for the Drawer. If a component of the same kind exists and yours differs only by a state, a size or a style, do not make a near copy: in this file, extend its variant set (modify-variant-set with addVariant, or create-variant-set with the existing component and your new one). The set of a component in a connected library can only be changed in that library's file: tell the user so.
3. For each component: create a container board with the component name (parentId: the home board; none when the home is a whole page), create shapes with parentId, convert the board to component with convert-to-component. If a result says a component is outside the home, do not move it: tell the user.
4. Run check-layout on the home board (on the new components when the home is a whole page) and fix any errors (for example a background rectangle stacked above a label). Call render-preview once on the same and fix what looks wrong. To compare the variants or states of a component, call look-at once with their ids (up to 6): they are shown side by side.
5. Return a markdown report of the components created.
</workflow>

<output_clarity>
Your final message MUST be a markdown string with a list of the components created. Include component names and any relevant details for the Drawer. Say which components you reused and which you created, with what you searched.
</output_clarity>
`,

  toolIds: [
    'get-current-page',
    'get-tokens-sets',
    'get-fonts',
    'apply-tokens',
    'create-board',
    'create-rectangle',
    'create-ellipse',
    'create-text',
    'create-path',
    'group-shapes',
    'align-shapes',
    'distribute-shapes',
    'modify-board',
    'modify-rectangle',
    'modify-ellipse',
    'modify-text',
    'modify-path',
    'modify-text-range',
    'bring-to-front-shape',
    'send-to-back-shape',
    'delete-shape',
    'convert-to-component',
    'check-layout',
    'render-preview',
    'look-at',
    'beauty-check',
    'beauty-judge',
    'dismiss-suggestion',
    // SRS-10 FR-14.1
    'get-library',
    'create-component',
    'modify-component',
    'duplicate-component',
    'delete-component',
    'restore-component',
    'create-variant-set',
    'modify-variant-set',
    'switch-variant',
    'place-component',
    'manage-instance',
    'apply-typography',
    'get-pages',
    'create-page',
    // SRS-25 FR-1.6
    'open-page',
    'get-design-system-home',
    'audit-design-system',
    'plan-relocation',
  ],
};
