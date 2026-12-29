// SRS-24 FR-10.1: where the AI review cards of one message go among its tool calls.
import ToolCallDetails from './ToolCallDetails/ToolCallDetails'
import AiReviewCard from './AiReviewCard'
import { placeReviews } from '@/utils/aiReview'
import styles from './ChatMessages.module.css'

/** The calls below `call` that have a card, in order. */
const cardedBelow = (call, byCall) => (call.toolCalls ?? []).flatMap((c) => [...(byCall.has(c) ? [c] : []), ...cardedBelow(c, byCall)])

/**
 * The tool calls of a message. A `beauty-judge` call with a review is its card; the cards of a sub-agent's reviews come
 * right after the sub-agent's box, outside it. A review whose call is not here is above the text.
 */
function ToolCallsWithReviews({ toolCalls = [], reviews = [] }) {
  const { byCall, loose } = placeReviews(toolCalls, reviews)
  const hiddenCalls = new Set(byCall.keys())
  const card = (review, toolCall) => <AiReviewCard key={review.id} review={review} toolCall={toolCall} />
  return (
    <>
      {toolCalls.length > 0 && (
        <div className={styles.toolCallsContainer}>
          {toolCalls.flatMap((toolCall, index) => [
            byCall.has(toolCall)
              ? card(byCall.get(toolCall), toolCall)
              : <ToolCallDetails key={toolCall.toolCallId || index} toolCall={toolCall} hiddenCalls={hiddenCalls} />,
            ...cardedBelow(toolCall, byCall).map((c) => card(byCall.get(c), c)),
          ])}
        </div>
      )}
      {loose.map((review) => card(review))}
    </>
  )
}

export default ToolCallsWithReviews
