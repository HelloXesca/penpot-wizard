/**
 * SRS-23: the switch for project search (/project in glob, grep and read, the index, the turn
 * summary and what the designer sees). On since step 3 (FR-1.1). Only tests and the E2E checks call
 * the setter; a test reads the sources to keep it so.
 */
let on = true;

export const projectSearchOn = () => on;

export function setProjectSearchOn(value) {
  on = value === true;
}
