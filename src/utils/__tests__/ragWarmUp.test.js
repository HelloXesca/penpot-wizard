// SRS-34 FR-7.4: the background load of the search model, with the app's own stores.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
// first, as src/main.jsx does: the tools and the agents import each other
import '@/stores/toolsStore';
import { shouldWarmUp, initRagWarmUp } from '../ragWarmUp';
import { startStreaming, finalizeStreaming, setStreamingError } from '@/stores/streamingMessageStore';
import { $activeAgent, $combinedAgents } from '@/stores/agentsStore';
import { $activeConversationMessages } from '@/stores/activeConversationStore';

const searches = (agent) => agent.toolIds?.includes('penpot-user-guide-rag') || agent.toolIds?.includes('design-styles-rag');
const user = { role: 'user', content: 'hello' };
const greeting = [{ role: 'system', content: 'greet', hidden: true }];

describe('SRS-34 AC-12: when the model loads in the background (FR-7.4)', () => {
  const yes = { wasStreaming: true, streaming: false, toolIds: ['design-styles-rag'], messages: [user] };

  it('SRS-34 AC-12: after an answer of an agent that can search', () => {
    expect(shouldWarmUp(yes)).toBe(true);
    for (const change of [
      { wasStreaming: false }, { streaming: true }, { error: 'Error: no credit' }, { toolIds: ['other'] },
      { toolIds: undefined }, { messages: greeting }, { messages: [{ ...user, hidden: true }] },
    ]) {
      expect(shouldWarmUp({ ...yes, ...change }), JSON.stringify(change)).toBe(false);
    }
  });

  let stop;
  let load;
  const answer = async ({ error } = {}) => {
    startStreaming('m1', $activeAgent.get());
    if (error) setStreamingError(error);
    finalizeStreaming();
    await new Promise((r) => setTimeout(r, 0));
  };

  beforeEach(() => {
    $activeAgent.set($combinedAgents.get().find(searches).id);
    $activeConversationMessages.set([user]);
    load = vi.fn(async () => true);
    stop = initRagWarmUp({ load: (...args) => load(...args), idle: (fn) => fn() });
  });

  afterEach(() => {
    stop();
    finalizeStreaming();
  });

  it('SRS-34 AC-12: loads once, and calling it again adds no second listener', async () => {
    expect(initRagWarmUp({ load: vi.fn() })).toBe(stop);
    await answer();
    await answer();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('SRS-34 AC-12: not after the greeting, another agent or an answer with an error', async () => {
    $activeConversationMessages.set(greeting);
    await answer();
    $activeConversationMessages.set([user]);
    await answer({ error: 'Error: no credit' });
    $activeAgent.set($combinedAgents.get().find((a) => !searches(a)).id);
    await answer();
    expect(load).not.toHaveBeenCalled();
  });

  it('SRS-34 AC-12: a failure is silent and the next answer tries again', async () => {
    const logs = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'log')];
    load.mockRejectedValueOnce(new Error('the chunk did not load')).mockResolvedValueOnce(false);
    await answer();
    await answer();
    await answer();
    await answer();
    expect(load).toHaveBeenCalledTimes(3);
    for (const log of logs) {
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    }
  });

  it('SRS-34 AC-12: does not import the knowledge base code at the start (FR-7.6)', () => {
    expect(readFileSync('src/utils/ragWarmUp.js', 'utf8')).not.toMatch(/^import .*ragUtils/m);
  });
});
