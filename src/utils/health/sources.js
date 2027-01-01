// SRS-25 section 5.4: one shape of the data for the health rules, from the reads of an audit or from the baseline the
// plugin kept. Names are data: one line each, without the characters that could close a block (FR-4.9). Pure.
import { decideHome, unitsOf } from '../dsHome';
import { cleanLine } from '../beautySuggestions';

const listOf = (names, key, other = key) => names?.parts?.[key]?.items ?? names?.parts?.[other]?.items ?? names?.[key] ?? names?.[other] ?? [];
// `raw`: the name and folder as Penpot has them, for a button that writes; only the cleaned ones are shown
const named = (item) => {
  const raw = { path: item.path ?? '', name: item.name ?? '' };
  const path = cleanLine(raw.path);
  const name = cleanLine(raw.name);
  return { ...item, path, name, ...(path === raw.path && name === raw.name ? {} : { raw }) };
};

/**
 * @param {object} reads
 * @param {object} reads.home the READ_DS part `home`; `session` is the choice the file did not keep
 * @param {object[]} reads.items the components of the part `places`, with their tops
 * @param {object} reads.names the parts of READ_PROJECT_ASSETS, or `{ components, colors, typographies }`
 * @param {boolean} [reads.partialPlaces] not every component's place was read
 * @param {boolean} [reads.namesRead] the names were read in full
 * @param {object} [reads.uses] the end of the part `uses`, only when every page was read
 */
export function toDs({ home, items = [], tops = [], names, tokens, extras, errors = [], session = null, partialPlaces = false, namesRead = !!names, uses, mixedTexts = 0 }) {
  const units = unitsOf(items, tops);
  const places = new Map(items.map((i) => [i.id, i]));
  const variantErrors = new Map((extras?.variantErrors ?? []).map((e) => [e.id, cleanLine(e.error)]));
  const fields = new Map((extras?.typographies ?? []).map((t) => [t.id, t]));
  const decided = decideHome({ stored: session ?? home.stored, pages: home.pages, units, tops });
  return {
    file: home.file,
    pages: home.pages,
    home: decided,
    // without a choice of the user the home is read from the components, so from all of them (FR-4.3)
    homeKnown: !partialPlaces || decided.reason === 'choice',
    namesRead,
    units,
    tops,
    components: listOf(names, 'components').map((c) => {
      const { unit, top, main, noMain } = places.get(c.id) ?? {};
      return { ...named(c), unit, top, main, noMain: !!noMain, variantError: variantErrors.get(c.id) ?? '' };
    }),
    colours: listOf(names, 'colors', 'colours').map(named),
    typographies: listOf(names, 'typographies').map((t) => ({ ...named(t), ...(fields.get(t.id) ?? {}), complete: fields.has(t.id) })),
    sets: tokens?.sets ?? [],
    themes: tokens?.themes ?? [],
    errors,
    connected: (extras?.connected ?? []).map(cleanLine),
    libraryIds: extras?.libraryIds ?? [],
    // only of a read that saw every layer (H-7)
    uses, mixedTexts,
    coverage: {},
  };
}
