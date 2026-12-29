import { type ReactNode } from "react";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx++}`}>{token.slice(2, -2)}</strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code className="chat-inline-code" key={`${keyPrefix}-c-${idx++}`}>
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx++}`}>{token.slice(1, -1)}</em>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Safe, zero-dependency formatter for Gemini chat replies:
 * renders paragraphs, bullet/numbered lists, bold, italic, and inline code.
 */
export function ChatMessageContent({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; content: string }> = [];
  let blockIdx = 0;

  function flushList() {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0]?.ordered ?? false;
    const items = listItems.map((item, idx) => (
      <li key={`li-${blockIdx}-${idx}`}>
        {renderInline(item.content, `li-${blockIdx}-${idx}`)}
      </li>
    ));
    blocks.push(
      isOrdered ? (
        <ol className="chat-md-list" key={`list-${blockIdx++}`}>
          {items}
        </ol>
      ) : (
        <ul className="chat-md-list" key={`list-${blockIdx++}`}>
          {items}
        </ul>
      ),
    );
    listItems = [];
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(trimmed);

    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0]?.ordered) flushList();
      listItems.push({ ordered: false, content: bulletMatch[1] ?? "" });
    } else if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0]?.ordered) flushList();
      listItems.push({ ordered: true, content: orderedMatch[1] ?? "" });
    } else {
      flushList();
      blocks.push(
        <p className="chat-md-p" key={`p-${blockIdx++}`}>
          {renderInline(trimmed, `p-${blockIdx}`)}
        </p>,
      );
    }
  }
  flushList();

  return <div className="chat-md">{blocks}</div>;
}
