// SRS-34 FR-6.2: what one request of an agent carries, counted as in §2.2: its instructions and,
// for each tool, the name, the description and the JSON schema of its arguments.

import { z } from 'zod';

export const toolSchemaText = (tool) =>
  JSON.stringify(z.toJSONSchema(tool.inputSchema, { unrepresentable: 'any', io: 'input' }));

export const requestSize = ({ instructions, tools }) =>
  Object.entries(tools).reduce(
    (sum, [id, t]) => sum + id.length + String(t.description ?? '').length + toolSchemaText(t).length,
    instructions.length,
  );
