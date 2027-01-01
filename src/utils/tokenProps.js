// SRS-26 R-6 and `use-token`: the values that can take a token, shared by the rule, its texts and the fix kind.
const CORNERS = ['borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft'];
const spacing = (attr) => ({ type: 'spacing', attrs: [attr] });

/** `attrs`: the token properties Penpot applies and reports. `also`: a token on these sets the value too. */
export const TOKEN_PROPS = Object.freeze({
  radius: { type: 'borderRadius', attrs: CORNERS },
  rowGap: spacing('rowGap'),
  columnGap: spacing('columnGap'),
  paddingTop: spacing('paddingTop'),
  paddingRight: spacing('paddingRight'),
  paddingBottom: spacing('paddingBottom'),
  paddingLeft: spacing('paddingLeft'),
  fontSize: { type: 'fontSizes', attrs: ['fontSize'], also: ['typography'] },
  strokeWidth: { type: 'borderWidth', attrs: ['strokeWidth'], also: ['strokeWidthTop', 'strokeWidthRight', 'strokeWidthBottom', 'strokeWidthLeft'] },
});

/** The names of the properties in texts; apart, so that plugin.js does not carry them. */
export const TOKEN_LABELS = Object.freeze({
  radius: 'Corner radius', rowGap: 'Row gap', columnGap: 'Column gap', paddingTop: 'Top padding', paddingRight: 'Right padding',
  paddingBottom: 'Bottom padding', paddingLeft: 'Left padding', fontSize: 'Font size', strokeWidth: 'Stroke width',
});

export const TOKEN_VALUE_TYPES = Object.freeze([...new Set(Object.values(TOKEN_PROPS).map((p) => p.type))]);

export const TOKEN_EPS = 1e-3;

/** The token types in use on a layer with these token properties. */
export const typesOf = (names) => (names
  ? Object.values(TOKEN_PROPS).filter((p) => p.attrs.some((a) => names.includes(a))).map((p) => p.type) : []);
