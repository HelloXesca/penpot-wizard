/**
 * SRS-23 step 2 part 2: the switch for project search (/project in glob, grep and read).
 * Off by default, so nothing changes for users or agents until step 3 turns it on. Only tests and
 * the E2E checks call the setter; a test reads the sources to keep it so.
 */
let on = false;

export const projectSearchOn = () => on;

export function setProjectSearchOn(value) {
  on = value === true;
}
