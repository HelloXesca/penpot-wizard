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
import { q1 } from './q1SideMargins';
import { q2 } from './q2EdgeCrowding';
import { q3 } from './q3EmptySpace';
import { q4 } from './q4Rhythm';
import { q5 } from './q5Crowding';
import { q6 } from './q6TextFit';
import { q7 } from './q7IncompleteRepeats';
import { q8 } from './q8CardPaddings';
import { q9 } from './q9Targets';
import { q10 } from './q10Radii';
import { q11 } from './q11MergedSurfaces';
import { q12 } from './q12TextOnEdge';
import { r1 } from './r1ColourNotLinked';
import { r2 } from './r2TextNearStyle';
import { r3 } from './r3CopyOfComponent';
import { r4 } from './r4CouldBeComponent';
import { r6 } from './r6ValueHasToken';
import { r5 } from './r5DetachedByAgent';

// SRS-17: the quality rules sit after B-11 and before the opt-in rule of thirds.
export const RULES = [b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, q1, q2, q3, q4, q5, q6, q7, q8, q9, q10, q11, q12, r1, r5, r3, r4, r6, r2, b10t];

/** Rules that run when a request names no rules: the opt-in ones (the rule of thirds) are left out (FR-17.4, FR-10.2). */
export const DEFAULT_RULE_IDS = RULES.filter((r) => !r.optIn).map((r) => r.id);
