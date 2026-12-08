import React, { useState } from "react";
import { Bot, Send, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { ErrorBanner, PageHeader } from "../components/UiStates";

const QUICK_PROMPTS = [
  "Which milk, curd, or batter batches expire today or tomorrow?",
  "Suggest Vijayawada breakfast or sambar combo deals using near-expiry stock.",
  "Which dals, oils, or vegetables are running low on stock?",
  "What are our strongest customer basket combinations?",
];

export default function AssistantPage() {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Namaskaram! I am SmartShelf AI Assistant for your Vijayawada grocery store. Ask me about expiring milk/curd/batter batches, low-stock dals or vegetables, or popular customer product combinations.",
      meta: "Ready",
    },
  ]);
  const [input, setInput] = useState("");
  const [includeContext, setIncludeContext] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const sendMessage = async (text) => {
    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setError("Please enter at least 2 characters.");
      return;
    }
    setError("");
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setInput("");
    setSending(true);

    try {
      const res = await api.chatAssistant(trimmed, includeContext);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.reply,
          meta: `${res.provider} · ${res.model}${res.used_fallback ? " (fallback)" : ""}`,
        },
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Groq-Powered SmartShelf AI Assistant"
        subtitle="Store advisor connected to live SQLite3 inventory, expiry, and ₹ billing telemetry."
        actions={
          <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 dark:border-slate-600"
            />
            Attach live store context
          </label>
        }
      />

      <ErrorBanner message={error} />

      <div className="mb-4 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(q)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/50"
          >
            <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            {q}
          </button>
        ))}
      </div>

      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="h-[420px] space-y-4 overflow-y-auto p-5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                }`}
              >
                {m.role === "assistant" && (
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <Bot className="h-3.5 w-3.5" />
                    <span>{m.meta}</span>
                  </div>
                )}
                {m.text}
              </div>
            </div>
          ))}
          {sending && (
            <div className="text-xs font-medium text-slate-400 dark:text-slate-500">
              SmartShelf AI is checking store stock and expiry dates...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about Amul Milk expiry, Toor Dal restock, or Idli Batter combos..."
            className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
