// SRS-26 R-6 and `use-token`: the values that can take a token, shared by the rule, its texts and the fix kind.
const CORNERS = ['borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft'];
const spacing = (label, attr) => ({ type: 'spacing', label, attrs: [attr] });

/** `attrs`: the token properties Penpot applies and reports. `also`: a token on these sets the value too. */
export const TOKEN_PROPS = Object.freeze({
  radius: { type: 'borderRadius', label: 'Corner radius', attrs: CORNERS },
  rowGap: spacing('Row gap', 'rowGap'),
  columnGap: spacing('Column gap', 'columnGap'),
  paddingTop: spacing('Top padding', 'paddingTop'),
  paddingRight: spacing('Right padding', 'paddingRight'),
  paddingBottom: spacing('Bottom padding', 'paddingBottom'),
  paddingLeft: spacing('Left padding', 'paddingLeft'),
  fontSize: { type: 'fontSizes', label: 'Font size', attrs: ['fontSize'], also: ['typography'] },
  strokeWidth: { type: 'borderWidth', label: 'Stroke width', attrs: ['strokeWidth'], also: ['strokeWidthTop', 'strokeWidthRight', 'strokeWidthBottom', 'strokeWidthLeft'] },
});

export const TOKEN_VALUE_TYPES = Object.freeze([...new Set(Object.values(TOKEN_PROPS).map((p) => p.type))]);

export const TOKEN_EPS = 1e-3;
