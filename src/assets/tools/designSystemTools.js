// SRS-25 FR-3.5: the home of the design system, for the agents. Panel code: not scriptable, and the plugin
// bundle does not import this file.
import { z } from 'zod';
import { readHome } from '@/stores/dsHomeStore';
import { BUILDER_ID } from '@/stores/dsToolHooks';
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
];
