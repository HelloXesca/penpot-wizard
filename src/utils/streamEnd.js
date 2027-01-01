/** The parts of a stream as they come; `onEnd` gets the reason the run ended with. */
export async function* withEnd(fullStream, onEnd) {
  for await (const chunk of fullStream) {
    if (chunk.type === 'finish') onEnd(chunk.finishReason);
    yield chunk;
  }
}
