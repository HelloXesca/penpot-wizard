// SRS-26 R-2 and `use-text-style`: the values of a text style, as the rule and the fix kind compare them.
export const STYLE_FIELDS = { fontFamily: 'Font', fontSize: 'Font size', fontWeight: 'Weight', fontStyle: 'Style', lineHeight: 'Line height', letterSpacing: 'Letter spacing', textTransform: 'Case' };
export const STYLE_KEYS = Object.keys(STYLE_FIELDS);

const comparable = (v) => String(v === 'bold' ? 700 : v === 'normal' ? 400 : v ?? 'none').toLowerCase();
const sameOne = (a, b) => comparable(a) === comparable(b) || Math.abs(comparable(a) - comparable(b)) <= 1e-3;

/** A token on one of these already sets a value of the style. */
export const STYLE_TOKENS = ['typography', 'fontSize', 'fontFamilies', 'fontWeight', 'letterSpacing', 'all'];

/** The values of `a` that differ from those of `b`. */
export const differing = (a, b) => STYLE_KEYS.filter((k) => !sameOne(a[k], b[k]));
