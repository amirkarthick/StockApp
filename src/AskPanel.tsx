import { useEffect, useState, type FormEvent } from "react";
import { ChatMessageContent } from "./ChatMessageContent";

type QaMessage = {
  id: string;
  question: string;
  answer: string;
};

export function AskPanel({ ticker }: { ticker: string }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<QaMessage[]>([]);

  useEffect(() => {
    setMessages([]);
    setError("");
    setQuestion("");
  }, [ticker]);

  const starterPrompts = [
    `Why did ${ticker} rank here?`,
    `What are the biggest risks for ${ticker}?`,
    `Explain ${ticker}'s valuation & debt`,
    `Summarize ${ticker}'s last 4 quarters`,
  ];

  async function submitQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker, question: trimmed }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Could not get an answer.");
      }
      setMessages((current) => [
        ...current,
        {
          id: `${Date.now()}-${current.length}`,
          question: trimmed,
          answer: data.answer ?? "",
        },
      ]);
      setQuestion("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not get an answer.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(question);
  }

  return (
    <section className="drawer-section ask-panel" aria-label={`Ask about ${ticker}`}>
      <div className="drawer-section-head">
        <h3>Ask Marketbrief</h3>
        <span className="ask-badge">Grounded</span>
      </div>
      <p className="drawer-muted">
        Uses only today&apos;s Marketbrief data &amp; Finnhub metrics — not
        financial advice.
      </p>

      <div className="ask-prompts">
        {starterPrompts.map((prompt) => (
          <button
            className="ask-prompt-chip"
            disabled={loading}
            key={prompt}
            onClick={() => void submitQuestion(prompt)}
            type="button"
          >
            {prompt}
          </button>
        ))}
      </div>

      {messages.length > 0 && (
        <div className="ask-thread">
          {messages.map((item) => (
            <div className="ask-item" key={item.id}>
              <div className="ask-q">{item.question}</div>
              <div className="ask-a">
                <ChatMessageContent text={item.answer} />
              </div>
            </div>
          ))}
        </div>
      )}

      <form className="ask-form" onSubmit={handleSubmit}>
        <label className="sr-only" htmlFor="ask-input">
          Ask a question about {ticker}
        </label>
        <input
          disabled={loading}
          id="ask-input"
          maxLength={400}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={`Ask about ${ticker}'s numbers or news…`}
          type="text"
          value={question}
        />
        <button disabled={loading || question.trim().length < 2} type="submit">
          {loading ? "…" : "Ask"}
        </button>
      </form>

      {error && (
        <p className="form-notice error ask-error" role="status">
          {error}
        </p>
      )}
    </section>
  );
}
