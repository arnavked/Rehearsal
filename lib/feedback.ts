/**
 * The hidden message that ends a rehearsal. The client sends it with a fixed id
 * so it can be hidden from the transcript, and the server strips its text out
 * before measuring the user's answers.
 */
export const FEEDBACK_MESSAGE_ID = "feedback-request";
export const FEEDBACK_REQUEST =
  "[The rehearsal has ended. Please drop character and give me feedback on how I handled this conversation.]";
