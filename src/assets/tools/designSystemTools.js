// SRS-25 FR-3.5: the home of the design system, its check and the plan of a move, for the agents. Panel code: not scriptable, and
// the plugin bundle does not import this file.
import { z } from 'zod';
import { readHome } from '@/stores/dsHomeStore';
import { currentOrRun, runAudit } from '@/stores/dsAuditStore';
import { $dsMove, planForAgent } from '@/stores/dsMoveStore';
import { byHandSteps, cantMove, CREATE_FOR_WAY_OUT, leftText } from '@/utils/dsMove';
import { MOVE_TEXTS } from '@/assets/moveTexts';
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

const MAX_NAMED = 40;

/** The first names of a list, and how many it leaves out. */
const named = (list, text, join) => {
  const more = list.length - MAX_NAMED;
  return `${list.slice(0, MAX_NAMED).map(text).join(join)}${more > 0 ? `${join}and ${more} more` : ''}`;
};
const are = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** FR-5.11: the units on another page, and what the user can do about them. */
function otherPage(cant, ways) {
  const one = cant.length === 1;
  const options = [
    ...ways.filter((w) => w.way === 'page' || w.boardId || CREATE_FOR_WAY_OUT)
      .map((w) => (w.way === 'page'
        ? `use page ${cleanLine(w.pageName)} as the home`
        : `use a COMPONENTS board on page ${cleanLine(w.pageName)}`)),
    ...(byHandSteps(cant).length ? [`move ${one ? 'it' : 'them'} by hand`] : []),
  ];
  const can = options.length
    ? ` In the plan the user can ${options.length > 1 ? `${options.slice(0, -1).join(', ')}, or ${options.at(-1)}` : options[0]}.`
    : '';
  return `${are(cant.length, 'is', 'are')} on another page than the home: ${named(cant, (u) => cleanLine(u.name), ', ')}. The plugin can't move ${one ? 'it' : 'them'}.${can}`;
}

// FR-5.4: the tool only reads. The plan it leaves is not approved, and only the dialog approves
export async function runPlanRelocation() {
  // a new plan would drop the failed result and, with it, the way back to the saved version
  const { state, version } = $dsMove.get();
  if (state === 'failed' && version) {
    const error = 'The last move failed. The user has to choose Continue or restore the version in the plugin first.';
    return { success: false, message: error, payload: { error } };
  }
  const plan = await planForAgent();
  if (!plan) {
    const { notice } = $dsMove.get();
    const first = notice?.kind === 'interrupted' ? ' The user has to choose Finish the move or Remove the copy in the plugin first.' : '';
    const error = notice ? `${cleanLine(notice.text)}${first}` : 'A move is being read or run. Ask again when it ends.';
    return { success: false, message: error, payload: { error } };
  }
  const units = plan.units.map((u) => ({ name: cleanLine(u.name) }));
  const cant = cantMove(plan);
  const left = plan.left.filter((u) => u.why !== 'other-page').map((u) => ({ name: cleanLine(u.name), reason: leftText(u.why) }));
  const parts = [`${cleanLine(plan.homeText)}.`];
  if (units.length) {
    parts.push(`${are(units.length, 'component', 'components')} can be moved: ${named(units, (u) => u.name, ', ')}.`);
  } else if (plan.left.length) parts.push('No component can be moved.');
  if (left.length) parts.push(`${are(left.length, 'is', 'are')} left alone. ${named(left, (u) => `${u.name}: ${u.reason}`, ' ')}`);
  if (cant.length) parts.push(otherPage(cant, plan.ways));
  if (units.length) parts.push('The plan is shown to the user after your reply. Tell them to approve it there.');
  else if (plan.left.length) {
    parts.push('The list is shown to the user after your reply. There is nothing to approve.');
    if (!left.length && plan.ways.length) parts.push('The user can choose a way out in the list.');
  } else parts.push(MOVE_TEXTS.nothing);
  return { success: true, message: parts.join(' '), payload: { canMove: units.length, leftAlone: plan.left.length } };
}

export const designSystemTools = [
  {
    id: 'get-design-system-home',
    name: 'getDesignSystemHome',
    description: "Returns the home of this file's design system: the page and board where components belong, why it is the home and whether it exists. Call it before you create a component or a documentation board. With family it names the one board for that family. It only reads.",
    inputSchema: z.object({
      family: z.string().max(80).optional().describe('Component family, e.g. "Button".'),
    }),
    function: runGetDesignSystemHome,
  },
  {
    id: 'audit-design-system',
    name: 'auditDesignSystem',
    description: "Checks this file's design system in code: a headline, one line per area and up to 40 findings in the order to fix them. Never call a system healthy when the headline is Partial. Read only.",
    inputSchema: z.object({
      again: z.boolean().optional().describe('Run a new check.'),
    }),
    function: runAuditDesignSystem,
  },
  {
    id: 'plan-relocation',
    name: 'planRelocation',
    description: "Makes a plan to move the components that are outside the home of this file's design system into it, and shows the plan to the user. It changes nothing. Only the user can approve and start the move, in the plugin: you cannot. Returns what would move, what is left alone and why. Never move a main component yourself, by tool or by script.",
    inputSchema: z.object({}),
    function: runPlanRelocation,
  },
];
