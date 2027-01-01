import { classifyModelError, formatModelErrorForChat } from '@/utils/modelErrors';
import {
  updateStreamingContent,
  addToolCall,
  setStreamingError,
  updateToolCall,
  getToolCallById,
  $streamingMessage,
  isUserStopRequested,
} from '@/stores/streamingMessageStore';
import { createDrawGate } from '@/utils/streamUpdates';
import { wasStoppedWaiting } from '@/stores/approvalStore';
import { InvalidToolInputError, NoSuchToolError } from 'ai';
import { storedToolOutput } from '@/stores/toolsStore';
import { formatValidationErrorToPayload, formatToolOutputError } from '@/utils/validationErrorFormatter';

export const STOPPED_BEFORE_CREATING = 'The user stopped the turn before answering, so this was not done.';
export const STOPPED_BEFORE_RESULT = 'The user stopped the turn before this tool returned a result.';

export class StreamHandler {
  /**
   * @param {AsyncIterable} stream - the agent's fullStream
   * @param {string} [parentToolCallId] - set for a sub-agent: its parts go under that tool call
   * @param {import('./usageRecorder').UsageRecorder} [usage] - SRS-14 FR-1.1: records each step's cost
   * @param {object} [options]
   * @param {object} [options.timers] - tests only: the clocks of createDrawGate
   * @param {() => boolean} [options.isCurrent] - SRS-37 FR-6.2: false once the chat closed this answer's
   *   bubble; from then on nothing is written to the one that is streaming
   */
  constructor(stream, parentToolCallId, usage, { timers, isCurrent = () => true } = {}) {
    this.stream = stream;
    this.isCurrent = isCurrent;
    this.toolCalls = []; // the calls of this level, for an answer that comes after its bubble closed
    this.parentToolCallId = parentToolCallId;
    this.usage = usage;
    this.fullResponse = '';
    this.pendingToolCalls = new Map();
    // SRS-34 FR-4: streamed text is drawn at most once per interval, and only into the message that
    // was streaming when this handler started (FR-4.5).
    const messageId = $streamingMessage.get()?.id;
    this.gate = createDrawGate({
      ...timers,
      draw: parentToolCallId
        ? (text) => updateToolCall(parentToolCallId, { output: text })
        : (text) => updateStreamingContent(text),
      canDraw: () => {
        const current = $streamingMessage.get();
        return !!current && current.id === messageId && isCurrent()
          && (!parentToolCallId || !!getToolCallById(parentToolCallId));
      },
    });
  }

  #addCall(call) {
    this.toolCalls.push(call);
    if (this.isCurrent()) addToolCall(call, this.parentToolCallId);
  }

  #updateCall(toolCallId, updates) {
    this.toolCalls = this.toolCalls.map((c) => (c.toolCallId === toolCallId ? { ...c, ...updates } : c));
    if (this.isCurrent()) updateToolCall(toolCallId, updates);
  }

  #fail(error) {
    const info = classifyModelError(error.cause);
    if (this.isCurrent()) setStreamingError(`Error: ${formatModelErrorForChat(info.type === 'Unknown' ? { ...info, message: error.message } : info)}`, info);
  }

  async handleStream() {
    let aborted = false;
    try {
      return await this.#run();
    } catch (error) {
      aborted = error instanceof Error && error.name === 'AbortError';
      throw error;
    } finally {
      // SRS-34 FR-4.4: however the stream ended, text that waits is drawn before the caller closes the message.
      this.gate.close();
      // SRS-14 FR-2.4: a step that never finished is recorded as unknown.
      this.usage?.close({ aborted });
    }
  }

  async #run() {
    try {
      for await (const chunk of this.stream) {
        this.usage?.observe(chunk);
        if (chunk.type === 'text-delta') {
          this.fullResponse += chunk.text;
          this.gate.push(this.fullResponse);
        } else if (chunk.type === 'tool-call') {
          this.gate.flush(); // SRS-34 FR-4.3: the text first, then what came after it
          const newToolCall = {
            toolCallId: chunk.toolCallId,
            toolName: chunk.toolName,
            state: 'started',
            input: chunk.input
          };
          this.#addCall(newToolCall);

          this.pendingToolCalls.set(chunk.toolCallId, {
            toolName: chunk.toolName,
            input: chunk.input,
            parentToolCallId: this.parentToolCallId,
            startedAt: Date.now()
          });
        } else if (chunk.type === 'tool-result') {
          this.gate.flush();
          let output = chunk.result !== undefined ? chunk.result : chunk.output;
          if (output?.success === false && (output?.payload?.error || output?.error)) {
            output = formatToolOutputError(output);
          }
          // SRS-8 FR-7.3: store what the tool allows (skill tools drop file text).
          output = storedToolOutput(chunk.toolName, output);

          this.#updateCall(chunk.toolCallId, { 
            state: 'success', 
            output: output 
          });
          
          this.pendingToolCalls.delete(chunk.toolCallId);

        } else if (chunk.type === 'tool-error') {
          this.gate.flush();
          const rawError = chunk.error instanceof Error 
            ? chunk.error.message 
            : (typeof chunk.error === 'string' ? chunk.error : 'Tool execution failed');
          const payload = formatValidationErrorToPayload(rawError);
          const errorOutput = payload
            ? { success: false, payload }
            : { success: false, message: rawError };
          
          if (chunk.toolCallId) {
            this.#updateCall(chunk.toolCallId, {
              state: 'error',
              error: rawError,
              output: errorOutput,
            });
            this.pendingToolCalls.delete(chunk.toolCallId);
          }
        } else if (chunk.type === 'error') {
          this.gate.flush();
          console.error('Error during stream:', chunk);
          
          const error = chunk.error;
          let errorMessage = 'Unknown error';
          let toolCallId = chunk.toolCallId;
          let toolName = null;
          
          let validationPayload = null;
          if (InvalidToolInputError.isInstance(error)) {
            toolName = error.toolName;
            validationPayload = formatValidationErrorToPayload(
              error.message,
              error.cause?.issues
            );
            if (!validationPayload) errorMessage = error.message;
            
            // Try to find the associated tool call if not provided in chunk
            if (!toolCallId && toolName) {
              for (const [id, pending] of this.pendingToolCalls) {
                if (pending.toolName === toolName) {
                  toolCallId = id;
                  break;
                }
              }
            }
          }
          // Check for NoSuchToolError (tool doesn't exist)
          else if (NoSuchToolError.isInstance(error)) {
            toolName = error.toolName;
            errorMessage = `❌ Tool "${toolName}" does not exist. Please use one of the available tools.`;           
            console.error('NoSuchToolError detected:', { toolName });
          }
          // Generic error handling
          else if (error instanceof Error) {
            errorMessage = error.message;
          } else if (typeof error === 'string') {
            errorMessage = error;
          }
          
          // Update the specific tool call if we have an ID
          if (toolCallId) {
            const errorOutput = validationPayload
              ? { success: false, payload: validationPayload }
              : { success: false, message: errorMessage };
            this.#updateCall(toolCallId, {
              state: 'error',
              error: errorMessage,
              output: errorOutput,
            });
            
            const pendingInfo = this.pendingToolCalls.get(toolCallId);
            this.pendingToolCalls.delete(toolCallId);
            
            if (pendingInfo) {
              console.error('Tool call failed:', {
                toolCallId,
                toolName: pendingInfo.toolName,
                input: pendingInfo.input,
                error: errorMessage
              });
            }
          } else {
            // General stream error (not tool-specific)
            // When nested (subagent), update parent tool call instead of global state
            // to avoid unblocking the chat input while Director is still waiting
            this.streamError = errorMessage;
            if (this.parentToolCallId) {
              this.#updateCall(this.parentToolCallId, {
                state: 'error',
                error: `Error: ${errorMessage}`,
                output: { success: false, error: errorMessage }
              });
            } else {
              this.#fail({ cause: error, message: errorMessage });
            }
          }
        }
      }
      
      this.gate.flush();
      // After stream completes, check for any tool calls that never got a result
      // This handles cases where validation fails before the tool executes
      // and the SDK doesn't emit a tool-result or error chunk with toolCallId
      // A stopped turn leaves its calls without a result: that is the reason, not their input.
      if (this.pendingToolCalls.size > 0 && (isUserStopRequested() || !this.isCurrent())) {
        for (const toolCallId of this.pendingToolCalls.keys()) {
          const message = wasStoppedWaiting(toolCallId) ? STOPPED_BEFORE_CREATING : STOPPED_BEFORE_RESULT;
          this.#updateCall(toolCallId, { state: 'error', error: message, output: { success: false, message } });
        }
        this.pendingToolCalls.clear();
      }
      if (this.pendingToolCalls.size > 0) {
        console.warn(`Found ${this.pendingToolCalls.size} tool call(s) that never completed.`);
        
        for (const [toolCallId, pendingInfo] of this.pendingToolCalls) {
          const ageMs = Date.now() - pendingInfo.startedAt;
          
          console.error('Tool call did not return a result:', {
            toolCallId,
            toolName: pendingInfo.toolName,
            input: pendingInfo.input,
            parentToolCallId: pendingInfo.parentToolCallId,
            startedAt: pendingInfo.startedAt,
            ageMs
          });
          
          // Build a more helpful error message
          let errorMessage = `❌ Tool "${pendingInfo.toolName}" failed to execute.\n`;
          errorMessage += 'This is likely due to invalid input parameters that did not match the expected schema.\n\n';
          errorMessage += 'Received input:\n';
          errorMessage += '```json\n' + JSON.stringify(pendingInfo.input, null, 2) + '\n```\n\n';
          errorMessage += 'Please review the tool schema and ensure all required parameters are provided with correct types.';

          const errorOutput = {
            success: false,
            message: errorMessage,
          };
          this.#updateCall(toolCallId, {
            state: 'error',
            error: errorMessage,
            output: errorOutput,
          });
        }
        
        // Clear the map after handling
        this.pendingToolCalls.clear();
      }
      return this.fullResponse;
    } catch (error) {
      this.gate.flush(); // before any error is set on the message or on the parent tool call
      if (error instanceof Error && error.name === 'AbortError') {
        throw error;
      }
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.error('Stream error:', error);
      // Mark any pending tool calls as failed so UI doesn't show success
      if (this.pendingToolCalls.size > 0) {
        const errorOutput = {
          success: false,
          message: errorMsg,
        };
        for (const [toolCallId] of this.pendingToolCalls) {
          this.#updateCall(toolCallId, {
            state: 'error',
            error: errorMsg,
            output: errorOutput,
          });
        }
        this.pendingToolCalls.clear();
      }
      // When nested (subagent), update parent tool call instead of global state
      // to avoid unblocking the chat input while Director is still waiting
      if (this.parentToolCallId) {
        this.#updateCall(this.parentToolCallId, {
          state: 'error',
          error: errorMsg,
          output: { success: false, error: errorMsg }
        });
      } else {
        this.#fail({ cause: error, message: errorMsg });
      }
      throw error;
    }
  }
}

