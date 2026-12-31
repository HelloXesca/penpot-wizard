// SRS-25 FR-4.8, D-5.2-10: the new health findings of the last turn that wrote an asset. Its own module, because
// the audit store writes it and the Page check view (beautyLintStore, which the audit store imports) reads it.
import { atom } from 'nanostores';

export const $healthTurn = atom({ turnId: null, findings: [] });
