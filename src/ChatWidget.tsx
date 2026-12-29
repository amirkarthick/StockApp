import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChatMessageContent } from "./ChatMessageContent";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
};

export function ChatWidget({
  activeTicker,
  topTickers,
}: {
  activeTicker: string | null;
  topTickers: string[];
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  const first = topTickers[0] ?? "AAPL";
  const second = topTickers[1] ?? "MSFT";

  const starterPrompts = activeTicker
    ? [
        `Why did ${activeTicker} rank in the briefing?`,
        `What are the biggest risks for ${activeTicker}?`,
        `Explain ${activeTicker}'s valuation, margins & debt`,
        `How often has ${activeTicker} appeared in history?`,
      ]
    : [
        `Why did ${first} rank #1 today?`,
        `Compare ${first} vs ${second} on valuation & risk`,
        `Which stocks stayed in the Top 10 most often?`,
        `What changed across today's briefing runs?`,
      ];

  async function sendQuestion(raw: string) {
    const question = raw.trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: question,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          ...(activeTicker ? { ticker: activeTicker } : {}),
        }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Could not get an answer.");
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: data.answer ?? "",
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err instanceof Error ? err.message : "Could not get an answer.",
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(input);
  }

  return (
    <div className="chat-widget-root">
      {open && (
        <div
          aria-label="Marketbrief AI Assistant"
          className="chat-window"
          role="dialog"
        >
          <div className="chat-header">
            <div className="chat-header-brand">
              <div className="chat-header-icon" aria-hidden="true">
                <svg
                  fill="none"
                  height="16"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                  viewBox="0 0 24 24"
                  width="16"
                >
                  <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </div>
              <div>
                <strong>Marketbrief AI</strong>
                <span className="chat-status">
                  <i />
                  {activeTicker
                    ? `Online · Focused on ${activeTicker}`
                    : "Online · Briefings, history & live data"}
                </span>
              </div>
            </div>
            <div className="chat-header-actions">
              {messages.length > 0 && (
                <button
                  aria-label="Clear conversation"
                  className="chat-header-btn"
                  onClick={() => setMessages([])}
                  title="Clear conversation"
                  type="button"
                >
                  <svg
                    fill="none"
                    height="15"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    viewBox="0 0 24 24"
                    width="15"
                  >
                    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                  </svg>
                </button>
              )}
              <button
                aria-label="Close assistant"
                className="chat-header-btn"
                onClick={() => setOpen(false)}
                title="Close"
                type="button"
              >
                <svg
                  fill="none"
                  height="16"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                  viewBox="0 0 24 24"
                  width="16"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="chat-body" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="chat-welcome">
                <div className="chat-welcome-icon" aria-hidden="true">
                  <svg
                    fill="none"
                    height="22"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    viewBox="0 0 24 24"
                    width="22"
                  >
                    <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </div>
                <h3>Ask Marketbrief</h3>
                <p>
                  Ask about today&apos;s picks, fundamentals, intraday shifts,
                  or up to 1 year of Marketbrief history — not financial advice.
                </p>
                <div className="chat-starters">
                  {starterPrompts.map((prompt) => (
                    <button
                      className="chat-starter-btn"
                      key={prompt}
                      onClick={() => void sendQuestion(prompt)}
                      type="button"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="chat-messages">
                {messages.map((msg) => (
                  <div
                    className={`chat-bubble ${msg.role === "user" ? "chat-bubble-user" : msg.isError ? "chat-bubble-error" : "chat-bubble-ai"}`}
                    key={msg.id}
                  >
                    {msg.role === "assistant" && !msg.isError ? (
                      <ChatMessageContent text={msg.text} />
                    ) : (
                      msg.text
                    )}
                  </div>
                ))}
                {loading && (
                  <div className="chat-bubble chat-bubble-ai chat-typing">
                    Thinking…
                  </div>
                )}
              </div>
            )}
          </div>

          <form className="chat-footer" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="chat-widget-input">
              Ask a question
            </label>
            <input
              disabled={loading}
              id="chat-widget-input"
              maxLength={400}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question…"
              type="text"
              value={input}
            />
            <button
              aria-label="Send question"
              className="chat-send-btn"
              disabled={loading || input.trim().length < 2}
              type="submit"
            >
              <svg
                fill="none"
                height="16"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.9"
                viewBox="0 0 24 24"
                width="16"
              >
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            </button>
          </form>
        </div>
      )}

      <button
        aria-expanded={open}
        aria-label={open ? "Close Marketbrief AI" : "Open Marketbrief AI"}
        className="chat-launcher"
        onClick={() => setOpen((prev) => !prev)}
        title="Ask Marketbrief AI"
        type="button"
      >
        {open ? (
          <svg
            fill="none"
            height="20"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
            width="20"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg
            fill="none"
            height="21"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.9"
            viewBox="0 0 24 24"
            width="21"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
          </svg>
        )}
      </button>
    </div>
  );
}
