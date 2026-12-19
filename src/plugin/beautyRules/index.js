// Registry of the beauty rules, in run order (SRS-15 plan: new rules are appended here).
import { b1 } from './b1OffCentre';
import { b2 } from './b2NearEdges';
import { b3 } from './b3UnevenSpacing';
import { b4 } from './b4Contrast';
import { b5 } from './b5TypeScale';
import { b6 } from './b6Proximity';
import { b7 } from './b7Balance';
import { b8 } from './b8Harmony';
import { b9 } from './b9Consistency';
import { b10, b10t } from './b10AlignmentLines';
import { b11 } from './b11RepeatedParts';

export const RULES = [b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b10t];

/** Rules that run when a request names no rules: the opt-in ones (the rule of thirds) are left out (FR-17.4, FR-10.2). */
export const DEFAULT_RULE_IDS = RULES.filter((r) => !r.optIn).map((r) => r.id);
