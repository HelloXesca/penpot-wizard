// SRS-25 FR-3.5: the home of the design system and its check, for the agents. Panel code: not scriptable, and
// the plugin bundle does not import this file.
import { z } from 'zod';
import { readHome } from '@/stores/dsHomeStore';
import { currentOrRun, runAudit } from '@/stores/dsAuditStore';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { recordGiven } from '@/stores/beautyLintStore';
import { BUILDER_ID } from '@/stores/dsToolHooks';
import { fixOrder, reportForAgent } from '@/utils/health/report';
import { familyPlace, homeText, HOME, HOME_TEXTS, placeWords } from '@/utils/dsHome';
import { cleanLine } from '@/utils/beautySuggestions';

const UNREADABLE = 'Could not read the design system.';

const clean = (place) => ({ ...place, pageName: cleanLine(place.pageName), ...(place.boardName === null ? {} : { boardName: cleanLine(place.boardName) }) });

/** Where the target is, and what to do to build there. */
function directions(home, target, openPageId, builds) {
  const open = target.pageId === openPageId;
  // only the Component Builder opens and creates the place; the others are not told to
  if (!builds && !(home.exists && open)) {
    const where = home.exists ? `It is on page ${target.pageName}.` : HOME_TEXTS.missing;
    return ` ${where} The Component Builder opens or creates it when it builds.`;
  }
  const goTo = `call open-page with pageId ${target.pageId}`;
  if (home.exists) return open ? ' It is on the open page.' : ` It is on page ${target.pageName}: ${goTo} first.`;
  if (!target.pageId) {
    return ` It does not exist yet: create page "${HOME.page}" with create-page (open: true), then a board named ${HOME.board} on it.`;
  }
  return ` The page exists; ${open ? '' : `${goTo}, then `}create a board named ${HOME.board} on it.`;
}

export async function runGetDesignSystemHome({ family } = {}, options) {
  const builds = options?.experimental_context?.delegationChain?.at(-1) === BUILDER_ID;
  const state = await readHome();
  if (state.status !== 'ready') return { success: false, message: UNREADABLE, payload: { error: UNREADABLE } };
  const { home, units, openPageId } = state;
  const places = home.places.map(clean);
  const target = clean(familyPlace(family, home, units));
  let which = '';
  if (places.length > 1) {
    which = family
      ? ` Put ${cleanLine(family)} on ${placeWords(target)}.`
      : ` Put a new component on ${placeWords(target)}; pass family to get the board of its family.`;
  }
  return {
    success: true,
    message: `${cleanLine(homeText(home))}.${which}${directions(home, target, openPageId, builds)}`,
    payload: { reason: home.reason, exists: home.exists, places, target, openPageId, documentation: home.documentation },
  };
}

const MAX_FINDINGS = 40;

const agentOf = (options) => {
  const chain = options?.experimental_context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
};

export async function runAuditDesignSystem({ again } = {}, options) {
  const { status, report, old } = await (again ? runAudit() : currentOrRun());
  if (status !== 'done') return { success: false, message: UNREADABLE, payload: { error: UNREADABLE } };
  const all = fixOrder(report.findings);
  const listed = all.slice(0, MAX_FINDINGS);
  // FR-6.5: kept for dismiss-suggestion only; a lint run must not judge them fixed
  recordGiven(getActiveConversationId(), listed, { agentId: agentOf(options), asNote: true });
  return {
    success: true,
    message: reportForAgent(report, { old, max: MAX_FINDINGS }),
    payload: {
      headline: report.headline,
      old,
      areas: report.areas,
      findings: listed.map(({ key, rule, level }) => ({ key, rule, level })),
      leftOut: all.length - listed.length,
    },
  };
}

export const designSystemTools = [
  {
    id: 'get-design-system-home',
    name: 'getDesignSystemHome',
    description: "Returns the home of this file's design system: the page and board where components belong, the reason (your choice, this file's own structure, or the default place) and whether it exists. Call it before you create a component or a documentation board. With family it names the one board for that family. It only reads.",
    inputSchema: z.object({
      family: z.string().max(80).optional().describe('Component family, e.g. "Button".'),
    }),
    function: runGetDesignSystemHome,
  },
  {
    id: 'audit-design-system',
    name: 'auditDesignSystem',
    description: "Checks this file's design system in code and returns the result: a headline (Complete or Partial), one line per area (Place, Names, Duplicates, Tokens, Contrast, File integrity) and up to 40 findings in the order to fix them. Returns the current report when there is one; again: true runs a new check. Never call a system healthy when the headline is Partial. It only reads.",
    inputSchema: z.object({
      again: z.boolean().optional().describe('Run a new check, also when there is a report.'),
    }),
    function: runAuditDesignSystem,
  },
];
