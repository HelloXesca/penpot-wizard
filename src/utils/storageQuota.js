/** SRS-33 FR-7: true for the error a full storage throws, in every browser form. */
export const isQuotaError = (e) =>
  e?.name === 'QuotaExceededError' || e?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e?.code === 22 || e?.code === 1014;
