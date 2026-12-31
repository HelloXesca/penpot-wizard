/**
 * SRS-23 FR-2.4: the plugin messages that mark the index dirty. Used by the live index of the panel
 * and by the E2E checks, which build their own.
 */
import { PluginMessageType } from '@/types/types';
import { CONTENT_SAVE } from '@/utils/beautyEvents';
import { isFromPluginHost } from '@/utils/messageSource';

/** @returns a function that stops listening */
export function bindPluginSignals(index, target = window) {
  const listener = (event) => {
    if (!isFromPluginHost(event)) return; // PYA VULN-010
    const { type, payload } = event.data ?? {};
    if (type === CONTENT_SAVE) index.markDirty('project', 'save');
    else if (type === PluginMessageType.PROJECT_WRITE) {
      // A comment changed: nothing else did.
      if (payload?.comments) return index.markDirty('project#comments', 'comment');
      index.markDirty('project', 'write');
      if (payload?.lists) index.refreshLists();
    } else if (type === PluginMessageType.FILE_CHANGE) {
      // Another file: nothing read before is about this one. A rollback or a version restore changed this one.
      if (payload?.event === 'filechange') index.reset();
      else index.markDirty('project', payload?.event);
    }
  };
  target.addEventListener('message', listener);
  return () => target.removeEventListener('message', listener);
}
