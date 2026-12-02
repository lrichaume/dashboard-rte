/** Error caused by the tool's input or by the request itself: sent back to the LLM as is, so that it can fix its call. */
export class ToolError extends Error {}
