// SRS-8 FR-6.3: runs a skill-grep regular expression off the main thread. The runner terminates
// this Worker after 1 s, so a pathological pattern cannot freeze the panel.
import { grepFiles } from './grep.js';

self.onmessage = (event) => {
  let result;
  try {
    result = grepFiles(event.data);
  } catch (e) {
    result = { ok: false, error: e?.message || String(e) };
  }
  self.postMessage(result);
};
