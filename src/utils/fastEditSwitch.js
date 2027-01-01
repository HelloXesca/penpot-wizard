import { SWITCHES } from './switches.js';

/**
 * SRS-34 FR-11: the build switch of fast edits. Its value for a build is in switches.js. Only tests and the E2E checks
 * call the setter; a test reads the sources to keep it so.
 */
let built = SWITCHES.fastEdits;

export const fastEditsBuilt = () => built;

export function setFastEditsBuilt(value) {
  built = value === true;
}
