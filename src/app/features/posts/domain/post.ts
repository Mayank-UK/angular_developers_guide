/**
 * Post — the model the UI consumes. Plain TS, no framework, no transport
 * concerns (the wire/IndexedDB shape lives in data-access/post.dto.ts).
 */
export interface Post {
  id: number;
  title: string;
  body: string;
}
