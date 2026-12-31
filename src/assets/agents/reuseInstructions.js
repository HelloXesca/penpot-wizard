/**
 * SRS-26 FR-6.1, FR-6.5: the order of work of the agents that build (`reuseFirst: true`: Drawer,
 * Modifier, Component Builder). With project search on, <project_search> says how to search, so the
 * search step only points at it. Drafts for the owner's review.
 */
export const REUSE_HEAD = 'For every part you add (a button, a card, an input, an icon): search, read, place, and only then draw.';
export const REUSE_SEARCH_ON = '- Search and read as <project_search> says.';
export const REUSE_SEARCH_OFF = `- Search with get-library and pathPrefix, in this file's library and, with libraryId, in a connected one. pathPrefix matches only the start of a name or path, and a list holds 200 items: read the main groups (for example "Button", "Card", "Form") and try other words.
- Read the best match in that answer: its id, its variant values and its main.
- If you find nothing, report "not found in what I could search", never "does not exist".`;
export const REUSE_PLACE = `- Place the best match with place-component: componentId (and libraryId), variant, and your texts as overrides by layer name. Never copy or redraw a component.
- Draw or create only when nothing fits, and say so in your reply with what you searched.`;

export const reuseInstructions = ({ searchOn }) =>
  `<reuse_first>\n${REUSE_HEAD}\n${searchOn ? REUSE_SEARCH_ON : REUSE_SEARCH_OFF}\n${REUSE_PLACE}\n</reuse_first>`;
