import { useEffect, useRef, useState } from "react";
import { LogIn, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client.js";
import {
  assistantErrorMessage,
  assistantToolLabel,
  buildAssistantHistory,
  inputToIso,
  isAssistantRateLimit,
} from "../utils/assistantChat.js";
import {
  buildVisitorHistory,
  isVisitorAssistantRateLimit,
  limitVisitorMessage,
  visitorAssistantErrorMessage,
  VISITOR_MESSAGE_LIMIT,
} from "../visitorMode.js";

const starterQuestions = [
  "Which faculty are free right now?",
  "Any new announcements?",
  "When is IA2?",
  "What are the hostel fees?",
  "What is the attendance rule?",
  "What's coming up this week?",
  "What was the highest package in 2026?",
  "What are the CSE placement stats?",
];

const visitorStarterQuestions = [
  "Where is the library and when does it open?",
  "What are the hostel fees?",
  "How are the placements?",
  "What is the attendance rule?",
  "Where is the Playground?",
  "Where can I park?",
  "Which departments does the college have?",
  "How do I find the boys' hostel?",
];

function formatSimulatedTime(value) {
  if (!value) return "";
  const date = new Date(inputToIso(value));
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function AssistantAvatar({ small = false }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand ${small ? "h-7 w-7" : "h-9 w-9"}`}
    >
      <Sparkles size={small ? 14 : 17} />
    </span>
  );
}

function Assistant({ simulatedAt = "", visitor = false, onLogin }) {
  const [messages, setMessages] = useState([]);
  const [completedHistory, setCompletedHistory] = useState([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [retryError, setRetryError] = useState(null);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const requestController = useRef(null);
  const scrollArea = useRef(null);
  const stayAtBottom = useRef(true);
  const nextMessageId = useRef(0);

  useEffect(() => () => requestController.current?.abort(), []);

  useEffect(() => {
    if (cooldownRemaining <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setCooldownRemaining((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownRemaining]);

  useEffect(() => {
    if (!stayAtBottom.current || !scrollArea.current) return;
    scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [messages, isSending, retryError]);

  const sendMessage = async (value = input, { existingMessageId = null } = {}) => {
    const content = visitor ? limitVisitorMessage(value.trim()) : value.trim();
    if (!content || isSending || cooldownRemaining > 0) return;

    const messageId = existingMessageId ?? ++nextMessageId.current;
    if (!existingMessageId) {
      setMessages((current) => [...current, { id: messageId, role: "user", content }]);
    }
    setRetryError(null);
    setIsSending(true);

    const controller = new AbortController();
    requestController.current = controller;
    const body = {
      message: content,
      history: visitor ? buildVisitorHistory(completedHistory) : buildAssistantHistory(completedHistory),
      ...( !visitor && import.meta.env.DEV && simulatedAt
        ? { at: inputToIso(simulatedAt) }
        : {}),
    };

    try {
      const result = await apiRequest(visitor ? "/ai/public-chat" : "/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const reply = typeof result.reply === "string" ? result.reply : "I couldn't find an answer.";
      const toolsUsed = Array.isArray(result.toolsUsed) ? result.toolsUsed : [];
      setMessages((current) => [...current, {
        id: ++nextMessageId.current,
        role: "assistant",
        content: reply,
        toolsUsed,
      }]);
      setCompletedHistory((current) => buildAssistantHistory([
        ...current,
        { role: "user", content },
        { role: "assistant", content: reply },
      ]));
      setInput((current) => current.trim() === content ? "" : current);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = visitor ? visitorAssistantErrorMessage(error) : assistantErrorMessage(error);
      if (message === null) return;
      const rateLimited = visitor ? isVisitorAssistantRateLimit(error) : isAssistantRateLimit(error);
      setRetryError({ message, content, messageId, rateLimited });
      if (rateLimited) setCooldownRemaining(10);
    } finally {
      if (!controller.signal.aborted) {
        setIsSending(false);
        if (requestController.current === controller) requestController.current = null;
      }
    }
  };

  const clearConversation = () => {
    if (!messages.length || !window.confirm("Clear this conversation?")) return;
    setMessages([]);
    setCompletedHistory([]);
    setInput("");
    setRetryError(null);
    setCooldownRemaining(0);
  };

  const handleComposerKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const handleScroll = () => {
    const element = scrollArea.current;
    if (!element) return;
    stayAtBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 96;
  };

  return (
    <section className="-mx-4 -my-7 flex h-[calc(100dvh-68px)] min-h-[480px] flex-col bg-app sm:-mx-7 sm:-my-9 lg:-mx-10" aria-label="Campus Assistant">
      <div className="mx-auto flex h-full w-full max-w-3xl min-h-0 flex-col border-x border-line/70 bg-app sm:bg-surface/40">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <AssistantAvatar />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-primary sm:text-base">Campus Assistant</h1>
                <p className="mt-0.5 text-[11px] text-muted">{visitor ? "Ask about the college, hostel, placements and finding places on campus" : "Ask about faculty, timetables, events and places"}</p>
            </div>
            {!visitor && import.meta.env.DEV && simulatedAt && (
              <span className="hidden shrink-0 rounded-full border border-brand-accent/25 bg-brand-accent/10 px-2.5 py-1 text-[10px] font-semibold text-brand sm:inline-flex">
                Simulating {formatSimulatedTime(simulatedAt)}
              </span>
            )}
          </div>
          <button
            aria-label="Clear conversation"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-elevated hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!messages.length || isSending}
            onClick={clearConversation}
            title="Clear conversation"
            type="button"
          >
            <Trash2 size={17} />
          </button>
        </header>

        {!visitor && import.meta.env.DEV && simulatedAt && (
          <div className="border-b border-line bg-brand-accent/5 px-4 py-2 text-center text-[10px] font-semibold text-brand sm:hidden">
            Simulating {formatSimulatedTime(simulatedAt)}
          </div>
        )}

        <div
          ref={scrollArea}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6 sm:py-7"
          onScroll={handleScroll}
          role="log"
          aria-label="Assistant conversation"
          aria-live="polite"
          aria-relevant="additions text"
        >
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-2 sm:py-5">
              <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
                <AssistantAvatar />
                <h2 className="mt-4 text-lg font-bold tracking-tight text-primary">Your campus, one question away</h2>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {visitor ? "I can help with public information about the college, hostel, placements, events and campus places." : "I can help you find faculty availability, classes, campus places, events and announcements."}
                </p>
              </div>
              <p className="mb-3 mt-6 text-[11px] font-semibold text-muted">Try asking</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(visitor ? visitorStarterQuestions : starterQuestions).map((question) => (
                  <button
                    className="min-h-11 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left text-xs font-medium leading-5 text-primary transition hover:border-brand-accent/50 hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50"
                    disabled={isSending}
                    key={question}
                    onClick={() => void sendMessage(question)}
                    type="button"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-xl flex-col gap-5">
              {messages.map((message) => (
                <article className={`flex gap-2.5 ${message.role === "user" ? "justify-end" : "justify-start"}`} key={message.id}>
                  {message.role === "assistant" && <AssistantAvatar small />}
                  <div className={`max-w-[88%] min-w-0 rounded-2xl px-4 py-3 sm:max-w-[82%] ${message.role === "user" ? "rounded-br-md bg-brand-fill text-brand-on-fill" : "rounded-bl-md border border-line bg-surface text-primary shadow-sm"}`}>
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-6">{message.content}</p>
                    {message.role === "assistant" && message.toolsUsed?.length > 0 && (
                      <div className="mt-3 border-t border-line/70 pt-2.5">
                        <p className="text-[10px] text-muted">Answered from live campus data</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {message.toolsUsed.map((tool, index) => (
                            <span className="rounded-full bg-elevated px-2 py-1 text-[9px] font-medium text-muted" key={`${tool}-${index}`}>
                              {tool === "getPublicEvents" ? "Public events" : assistantToolLabel(tool)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              ))}

              {isSending && (
                <div className="flex items-start gap-2.5" role="status" aria-label="Assistant is thinking">
                  <AssistantAvatar small />
                  <div className="flex h-10 items-center gap-1.5 rounded-2xl rounded-bl-md border border-line bg-surface px-4 shadow-sm">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand motion-reduce:animate-none" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:120ms] motion-reduce:animate-none" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:240ms] motion-reduce:animate-none" />
                  </div>
                </div>
              )}

              {retryError && (
                <div className="flex items-start gap-2.5" role="alert">
                  <AssistantAvatar small />
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-status-warn/40 bg-status-warn/10 px-4 py-3 text-primary sm:max-w-[82%]">
                    <p className="whitespace-pre-wrap break-words text-[12px] leading-5">{retryError.message}</p>
                    <button
                      className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-brand transition hover:bg-brand-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50"
                      disabled={isSending || cooldownRemaining > 0}
                      onClick={() => void sendMessage(retryError.content, { existingMessageId: retryError.messageId })}
                      type="button"
                    >
                      <RotateCcw size={13} /> Retry
                    </button>
                    {visitor && retryError.rateLimited && (
                      <button
                        className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-brand transition hover:bg-brand-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
                        onClick={onLogin}
                        type="button"
                      >
                        <LogIn aria-hidden="true" size={13} /> Log in
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <form
          className="shrink-0 border-t border-line bg-surface px-3 py-3 sm:px-6 sm:py-4"
          onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}
        >
          <div className="mx-auto max-w-xl">
            <div className="flex items-end gap-2 rounded-2xl border border-line bg-app p-2 transition focus-within:border-brand-accent focus-within:ring-2 focus-within:ring-brand-accent/20">
              <textarea
                aria-label="Message the campus assistant"
                className="max-h-36 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-[13px] leading-5 text-primary outline-none placeholder:text-faint focus-visible:outline-none"
                maxLength={visitor ? VISITOR_MESSAGE_LIMIT : 500}
                onChange={(event) => setInput(visitor ? limitVisitorMessage(event.target.value) : event.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder="Ask a campus question..."
                rows={1}
                value={input}
              />
              <button
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-fill text-brand-on-fill transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!input.trim() || isSending || cooldownRemaining > 0}
                type="submit"
              >
                <Send size={16} />
              </button>
            </div>
              {visitor && <p className="mt-2 px-1 text-[10px] leading-4 text-muted">Visitor assistant: answers use public college information only.</p>}
            <div className="mt-2 flex min-h-4 items-center justify-between gap-2 px-1">
              <p className="text-[10px] text-faint" aria-live="polite">
                {cooldownRemaining > 0
                  ? `Please wait ${cooldownRemaining}s before trying again.`
                  : "Enter to send · Shift+Enter for a new line"}
              </p>
              {(visitor || input.length >= 450 || cooldownRemaining > 0) && (
                <span className="shrink-0 text-[10px] text-muted" aria-label={`${input.length} of ${visitor ? VISITOR_MESSAGE_LIMIT : 500} characters`}>
                  {input.length}/{visitor ? VISITOR_MESSAGE_LIMIT : 500}
                </span>
              )}
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}

export default Assistant;
