import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, MessageSquare, RefreshCw, Send } from "lucide-react";
import { apiRequest } from "../api/client.js";
import { useAuth } from "../auth/useAuth.js";
import {
  formatDayLabel,
  formatMessageTime,
  formatRelativeTimeIndia,
  getIndiaDayKey,
  getInitials,
  mergeMessages,
} from "./messagesHelpers.js";

const MESSAGE_POLL_INTERVAL = 5000;
const PAGE_SIZE = 50;
const POLL_SIZE = 200;
let optimisticMessageSequence = 0;

function createOptimisticMessage(conversationId, senderId, body) {
  optimisticMessageSequence += 1;
  return {
    id: `local-${optimisticMessageSequence}`,
    conversation_id: conversationId,
    sender_id: senderId,
    body,
    created_at: new Date().toISOString(),
    read_at: null,
    optimistic: true,
    delivery_status: "sending",
  };
}

function Avatar({ name, role, small = false }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-accent/10 font-bold text-brand ${small ? "h-9 w-9 text-[11px]" : "h-11 w-11 text-xs"}`}
    >
      {getInitials(name)}
      <span className="sr-only">{role}</span>
    </span>
  );
}

function ConversationSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-2 p-3">
      {[0, 1, 2, 3].map((index) => (
        <div className="flex items-center gap-3 rounded-xl p-3" key={index}>
          <span className="skeleton-shimmer h-10 w-10 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1 space-y-2">
            <span className="skeleton-shimmer block h-3 w-2/3 rounded" />
            <span className="skeleton-shimmer block h-2.5 w-full rounded" />
          </span>
        </div>
      ))}
    </div>
  );
}

function MessageSkeleton() {
  return (
    <div aria-label="Loading messages" className="space-y-4 p-4" role="status">
      {["w-2/3", "ml-auto w-1/2", "w-1/2"].map((width, index) => (
        <span
          className={`skeleton-shimmer block h-14 max-w-[80%] rounded-2xl ${width}`}
          key={index}
        />
      ))}
    </div>
  );
}

function ConversationListItem({ conversation, selected, onSelect, now }) {
  const unreadCount = Number(conversation.unread_count) || 0;
  const unreadLabel = unreadCount > 0 ? `${unreadCount} unread messages` : undefined;

  return (
    <button
      aria-current={selected ? "true" : undefined}
      aria-label={`${conversation.other_person.name}, ${conversation.other_person.role}${unreadLabel ? `, ${unreadLabel}` : ""}`}
      className={`flex min-h-[72px] w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition focus:outline-none focus:ring-4 focus:ring-brand ${selected ? "bg-brand-accent/10 ring-1 ring-brand-accent/25" : "hover:bg-elevated"}`}
      onClick={() => onSelect(conversation.id)}
      type="button"
    >
      <Avatar name={conversation.other_person.name} role={conversation.other_person.role} small />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold text-primary">
            {conversation.other_person.name}
          </span>
          <span className="shrink-0 text-[9px] text-faint">
            {formatRelativeTimeIndia(conversation.last_message_at || conversation.created_at, now)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[10px] text-muted">
            {conversation.last_message_preview || "No messages yet"}
          </span>
          {unreadCount > 0 && (
            <span
              aria-label={unreadLabel}
              className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand-fill px-1.5 text-[9px] font-bold text-white"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[9px] capitalize text-faint">
          {conversation.other_person.role}
        </span>
      </span>
    </button>
  );
}

function Messages({
  initialConversationId,
  onInitialConversationConsumed,
  onNavigate,
  refreshUnreadCount,
}) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversationLoading, setConversationLoading] = useState(true);
  const [conversationError, setConversationError] = useState("");
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState("");
  const [conversationNotice, setConversationNotice] = useState("");
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [hasEarlierMessages, setHasEarlierMessages] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [clockVisible, setClockVisible] = useState(() => document.visibilityState === "visible");
  const messagesRef = useRef([]);
  const selectedConversationIdRef = useRef(null);
  const logRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const shouldScrollToBottomRef = useRef(false);
  const scrollAdjustmentRef = useRef(null);
  const initialConversationHandledRef = useRef(null);
  const currentConversation = conversations.find(
    (conversation) => conversation.id === selectedConversationId,
  );
  const orderedMessages = messages;

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const markConversationRead = useCallback(async (conversationId) => {
    if (document.visibilityState !== "visible") return;
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, unread_count: 0 }
          : conversation,
      ),
    );
    try {
      await apiRequest(`/conversations/${conversationId}/read`, { method: "PUT" });
      refreshUnreadCount();
    } catch {
      // A later poll will restore the server unread state if marking read failed.
    }
  }, [refreshUnreadCount]);

  const loadMessages = useCallback(async (conversationId, options = {}) => {
    if (!conversationId || document.visibilityState !== "visible") return null;
    const { initial = false, before } = options;
    if (initial) {
      setMessagesLoading(true);
      setMessagesError("");
    }
    if (before) setLoadingEarlier(true);

    const query = before
      ? `?limit=${PAGE_SIZE}&before=${encodeURIComponent(before)}`
      : `?limit=${POLL_SIZE}`;
    try {
      const result = await apiRequest(`/messages/${conversationId}${query}`);
      if (selectedConversationIdRef.current !== conversationId) return null;
      if (!Array.isArray(result)) throw new Error("Messages could not be loaded.");

      if (before) {
        const log = logRef.current;
        if (log) {
          scrollAdjustmentRef.current = { height: log.scrollHeight, top: log.scrollTop };
        }
        setMessages((current) => mergeMessages(current, result, user.id));
        setHasEarlierMessages(result.length === PAGE_SIZE);
      } else {
        const knownIds = new Set(messagesRef.current.map((message) => message.id));
        const unreadIncoming = result.some(
          (message) =>
            message.sender_id !== user.id &&
            !message.read_at &&
            !knownIds.has(message.id),
        );
        setMessages((current) => mergeMessages(current, result, user.id));
        setHasEarlierMessages(result.length === POLL_SIZE);
        if (initial || unreadIncoming) await markConversationRead(conversationId);
      }
      setMessagesError("");
      return result;
    } catch (error) {
      if (selectedConversationIdRef.current !== conversationId) return null;
      if (error.message === "Conversation not found" || error.message === "This account is inactive") {
        setConversationNotice(
          error.message === "This account is inactive"
            ? "Your account is no longer active. Contact an administrator for help."
            : "This conversation is no longer available. Choose another conversation.",
        );
        selectedConversationIdRef.current = null;
        setSelectedConversationId(null);
        setMessages([]);
      } else {
        setMessagesError(error.message || "Messages could not be loaded.");
      }
      return null;
    } finally {
      if (selectedConversationIdRef.current === conversationId) {
        setMessagesLoading(false);
        if (before) setLoadingEarlier(false);
      }
    }
  }, [markConversationRead, user.id]);

  const activateConversation = useCallback((conversationId) => {
    selectedConversationIdRef.current = conversationId;
    setConversationNotice("");
    setSelectedConversationId(conversationId);
    shouldScrollToBottomRef.current = true;
    isNearBottomRef.current = true;
    setMessages([]);
    messagesRef.current = [];
    setDraft("");
    setMessagesError("");
    setMessagesLoading(true);
    setLoadingEarlier(false);
    scrollAdjustmentRef.current = null;
    void loadMessages(conversationId, { initial: true });
  }, [loadMessages]);

  const closeConversation = () => {
    selectedConversationIdRef.current = null;
    setSelectedConversationId(null);
    setMessages([]);
    messagesRef.current = [];
    setDraft("");
  };

  const loadConversations = useCallback(async () => {
    if (document.visibilityState !== "visible") return null;
    try {
      const result = await apiRequest("/conversations");
      if (!Array.isArray(result)) throw new Error("Conversations could not be loaded.");
      setConversations(result);
      setConversationError("");
      if (
        initialConversationId &&
        initialConversationHandledRef.current !== initialConversationId
      ) {
        const found = result.some((conversation) => conversation.id === initialConversationId);
        if (found) activateConversation(initialConversationId);
        else setConversationNotice("This conversation could not be found. Choose another conversation.");
        initialConversationHandledRef.current = initialConversationId;
        onInitialConversationConsumed?.();
      }
      return result;
    } catch (error) {
      setConversationError(error.message || "Conversations could not be loaded.");
      if (error.message === "This account is inactive") {
        selectedConversationIdRef.current = null;
        setConversations([]);
        setSelectedConversationId(null);
        setConversationNotice("Your account is no longer active. Contact an administrator for help.");
        setConversationError("");
      }
      return null;
    } finally {
      setConversationLoading(false);
    }
  }, [activateConversation, initialConversationId, onInitialConversationConsumed]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadConversations(), 0);
    return () => window.clearTimeout(initialLoad);
  }, [loadConversations]);

  useEffect(() => {
    if (user.role === "admin") return undefined;
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      setNow(new Date());
      void loadConversations();
      if (selectedConversationId) void loadMessages(selectedConversationId);
    };
    const interval = window.setInterval(poll, MESSAGE_POLL_INTERVAL);
    const handleVisibility = () => {
      setClockVisible(document.visibilityState === "visible");
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [loadConversations, loadMessages, selectedConversationId, user.role]);

  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log || !clockVisible) return;
    const adjustment = scrollAdjustmentRef.current;
    if (adjustment) {
      log.scrollTop = adjustment.top + log.scrollHeight - adjustment.height;
      scrollAdjustmentRef.current = null;
      return;
    }
    if (shouldScrollToBottomRef.current || isNearBottomRef.current) {
      log.scrollTop = log.scrollHeight;
      shouldScrollToBottomRef.current = false;
    }
  }, [clockVisible, orderedMessages]);

  const handleSelectConversation = (conversationId) => {
    activateConversation(conversationId);
  };

  const loadEarlierMessages = async () => {
    const firstServerMessage = messagesRef.current.find((message) => !message.optimistic);
    if (!firstServerMessage) return;
    await loadMessages(selectedConversationId, { before: firstServerMessage.id });
  };

  const sendText = async (body, retryMessageId = null) => {
    if (!body.trim() || sending || !selectedConversationId) return;
    const conversationId = selectedConversationId;
    setSending(true);
    setMessagesError("");
    let optimisticId = retryMessageId;
    if (retryMessageId) {
      setMessages((current) =>
        current.map((message) =>
          message.id === retryMessageId
            ? { ...message, delivery_status: "sending" }
            : message,
        ),
      );
    } else {
      const optimisticMessage = createOptimisticMessage(conversationId, user.id, body);
      optimisticId = optimisticMessage.id;
      setMessages((current) => mergeMessages(current, [optimisticMessage], user.id));
      shouldScrollToBottomRef.current = true;
    }

    try {
      const result = await apiRequest("/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId, body }),
      });
      if (selectedConversationIdRef.current !== conversationId) return;
      setMessages((current) => {
        const withoutOptimistic = current.filter((message) => message.id !== optimisticId);
        return mergeMessages(withoutOptimistic, [result], user.id);
      });
      setDraft((current) => (current === body ? "" : current));
      void loadConversations();
    } catch (error) {
      if (selectedConversationIdRef.current !== conversationId) return;
      setMessages((current) =>
        current.map((message) =>
          message.id === optimisticId
            ? { ...message, delivery_status: "failed" }
            : message,
        ),
      );
      if (error.message === "Conversation not found" || error.message === "This account is inactive") {
        setConversationNotice(
          error.message === "This account is inactive"
            ? "Your account is no longer active. Contact an administrator for help."
            : "This conversation is no longer available. Choose another conversation.",
        );
        selectedConversationIdRef.current = null;
        setSelectedConversationId(null);
      } else {
        setMessagesError(error.message || "Message could not be sent.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    void sendText(draft);
  };

  const handleComposerKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (draft.trim() && !sending) void sendText(draft);
    }
  };

  if (user.role === "admin") {
    return (
      <section className="page-enter">
        <PageHeading />
        <div className="rounded-2xl border border-line bg-surface px-5 py-12 text-center text-sm text-muted" role="status">
          Messaging is for students and faculty.
        </div>
      </section>
    );
  }

  const mobileChatOpen = Boolean(selectedConversationId);

  return (
    <section className={mobileChatOpen ? "fixed inset-0 z-50 bg-app p-3 md:static md:z-auto md:bg-transparent md:p-0" : "page-enter"}>
      {!mobileChatOpen && <PageHeading />}
      <div className={`grid overflow-hidden rounded-2xl border border-line bg-surface shadow-sm md:grid-cols-[minmax(250px,320px)_minmax(0,1fr)] ${mobileChatOpen ? "h-[calc(100dvh-24px)] min-h-0 md:h-[min(76vh,760px)] md:min-h-[500px]" : "h-[min(76vh,760px)] min-h-[500px]"}`}>
        <aside className={`${mobileChatOpen ? "hidden" : "flex"} min-h-0 flex-col border-r border-line md:flex`}>
          <div className="border-b border-line px-4 py-4">
            <h2 className="text-sm font-bold text-primary">Conversations</h2>
            <p className="mt-1 text-[10px] text-muted">Private messages with your campus community</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {conversationNotice && (
              <p className="m-2 rounded-lg bg-status-warn/10 px-3 py-2 text-[11px] text-status-warn" role="status">
                {conversationNotice}
              </p>
            )}
            {conversationLoading ? (
              <ConversationSkeleton />
            ) : conversationError ? (
              <div className="m-2 rounded-xl bg-status-unavailable/10 p-3 text-[11px] text-status-unavailable" role="alert">
                <p>{conversationError}</p>
                <button
                  className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg border border-status-unavailable/40 px-3 font-semibold hover:bg-status-unavailable/10 focus:outline-none focus:ring-4 focus:ring-brand"
                  onClick={() => {
                    setConversationLoading(true);
                    void loadConversations();
                  }}
                  type="button"
                >
                  <RefreshCw aria-hidden="true" size={13} /> Retry
                </button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <MessageSquare aria-hidden="true" className="mx-auto text-faint" size={24} />
                <p className="mt-3 text-xs font-semibold text-primary">
                  {user.role === "student"
                    ? "No conversations yet. Message a faculty member from the Faculty page."
                    : "No messages yet. Students can message you from the Faculty page."}
                </p>
                {user.role === "student" && (
                  <button
                    className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-brand-fill px-4 text-xs font-semibold text-white transition hover:bg-brand-hover focus:outline-none focus:ring-4 focus:ring-brand/30"
                    onClick={() => onNavigate("Faculty")}
                    type="button"
                  >
                    Open Faculty page
                  </button>
                )}
              </div>
            ) : (
              <div aria-label="Conversations" className="space-y-1" role="list">
                {conversations.map((conversation) => (
                  <div key={conversation.id} role="listitem">
                    <ConversationListItem
                      conversation={conversation}
                      now={now}
                      onSelect={handleSelectConversation}
                      selected={conversation.id === selectedConversationId}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <section className={`${mobileChatOpen ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-col`}>
          {currentConversation ? (
            <>
              <header className="flex min-h-[68px] items-center gap-3 border-b border-line px-3 py-3 sm:px-5">
                <button
                  aria-label="Back to conversations"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-elevated focus:outline-none focus:ring-4 focus:ring-brand md:hidden"
                  onClick={closeConversation}
                  type="button"
                >
                  <ArrowLeft aria-hidden="true" size={18} />
                </button>
                <Avatar
                  name={currentConversation.other_person.name}
                  role={currentConversation.other_person.role}
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-primary">
                    {currentConversation.other_person.name}
                  </span>
                  <span className="text-[10px] capitalize text-muted">
                    {currentConversation.other_person.role}
                  </span>
                </span>
              </header>

              {messagesError && (
                <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-unavailable/10 px-3 py-2 text-[11px] text-status-unavailable sm:mx-5" role="alert">
                  <span>{messagesError}</span>
                  <button
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-status-unavailable/40 px-3 font-semibold hover:bg-status-unavailable/10 focus:outline-none focus:ring-4 focus:ring-brand"
                    onClick={() => void loadMessages(selectedConversationId, { initial: true })}
                    type="button"
                  >
                    <RefreshCw aria-hidden="true" size={13} /> Retry
                  </button>
                </div>
              )}

              <div
                aria-label="Message history"
                aria-live="polite"
                className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5"
                onScroll={(event) => {
                  const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
                  isNearBottomRef.current = scrollHeight - scrollTop - clientHeight < 96;
                }}
                ref={logRef}
                role="log"
                tabIndex={0}
              >
                {hasEarlierMessages && (
                  <div className="mb-5 flex justify-center">
                    <button
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-[11px] font-semibold text-muted transition hover:bg-elevated hover:text-primary focus:outline-none focus:ring-4 focus:ring-brand disabled:opacity-60"
                      disabled={loadingEarlier}
                      onClick={() => void loadEarlierMessages()}
                      type="button"
                    >
                      {loadingEarlier && <LoaderCircle aria-hidden="true" className="animate-spin" size={14} />}
                      Load earlier messages
                    </button>
                  </div>
                )}
                {messagesLoading ? (
                  <MessageSkeleton />
                ) : orderedMessages.length === 0 ? (
                  <p className="py-12 text-center text-xs text-muted" role="status">
                    No messages yet. Start the conversation below.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {orderedMessages.map((message, index) => {
                      const dayKey = getIndiaDayKey(message.created_at);
                      const previousDay = index > 0
                        ? getIndiaDayKey(orderedMessages[index - 1].created_at)
                        : "";
                      const isMine = message.sender_id === user.id;
                      return (
                        <div key={message.id}>
                          {dayKey && dayKey !== previousDay && (
                            <div className="my-4 flex items-center gap-3" aria-label={formatDayLabel(dayKey)}>
                              <span className="h-px flex-1 bg-line" />
                              <span className="text-[10px] font-medium text-faint">{formatDayLabel(dayKey)}</span>
                              <span className="h-px flex-1 bg-line" />
                            </div>
                          )}
                          <div className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                            <div className={`max-w-[88%] min-w-[96px] rounded-2xl px-3.5 py-2.5 sm:max-w-[76%] ${isMine ? "rounded-br-md bg-brand-fill text-white" : "rounded-bl-md border border-line bg-elevated text-primary"}`}>
                              <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                                {message.body}
                              </p>
                              <div className={`mt-1 flex items-center justify-end gap-1.5 text-[9px] ${isMine ? "text-white/75" : "text-faint"}`}>
                                {message.delivery_status === "failed" ? (
                                  <>
                                    <span>Not sent</span>
                                    <button
                                      className="min-h-10 rounded px-1 font-bold underline focus:outline-none focus:ring-2 focus:ring-white"
                                      onClick={() => void sendText(message.body, message.id)}
                                      type="button"
                                    >
                                      Retry
                                    </button>
                                  </>
                                ) : message.delivery_status === "sending" ? (
                                  <span>Sendingâ€¦</span>
                                ) : (
                                  <>
                                    <span>{formatMessageTime(message.created_at)}</span>
                                    {isMine && !message.optimistic && (
                                      <span>{message.read_at ? "Read" : "Sent"}</span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form className="border-t border-line p-3 sm:p-4" onSubmit={handleSubmit}>
                <label className="sr-only" htmlFor="message-composer">Write a message</label>
                <div className="flex items-end gap-2">
                  <textarea
                    className="max-h-36 min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-line bg-elevated px-3 py-2.5 text-xs leading-relaxed text-primary outline-none transition placeholder:text-faint focus:border-brand-accent focus:bg-surface focus:ring-4 focus:ring-brand/20 disabled:opacity-70"
                    id="message-composer"
                    maxLength={1000}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Write a message..."
                    value={draft}
                  />
                  <button
                    aria-label="Send message"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-fill text-white transition hover:bg-brand-hover focus:outline-none focus:ring-4 focus:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!draft.trim() || sending}
                    type="submit"
                  >
                    {sending ? <LoaderCircle aria-hidden="true" className="animate-spin" size={17} /> : <Send aria-hidden="true" size={17} />}
                  </button>
                </div>
                <div className="mt-1 flex min-h-4 items-center justify-between gap-2">
                  <span className="text-[9px] text-faint">Enter to send Â· Shift+Enter for a new line</span>
                  {draft.length >= 850 && (
                    <span className="text-[9px] text-muted" aria-live="polite">
                      {draft.length}/1000
                    </span>
                  )}
                </div>
              </form>
            </>
          ) : (
            <div className="hidden min-h-0 flex-1 flex-col items-center justify-center px-6 text-center md:flex">
              {conversationNotice ? (
                <p className="max-w-sm text-xs text-status-warn" role="status">{conversationNotice}</p>
              ) : (
                <>
                  <MessageSquare aria-hidden="true" className="text-faint" size={32} />
                  <h2 className="mt-3 text-sm font-bold text-primary">Your messages</h2>
                  <p className="mt-1 max-w-sm text-xs text-muted">
                    Choose a conversation to read and reply.
                  </p>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

function PageHeading() {
  return (
    <div className="mb-6">
      <p className="mb-2 text-[11px] font-semibold text-faint">STAY IN TOUCH</p>
      <h1 className="text-[27px] font-bold tracking-[-0.04em] text-primary sm:text-[30px]">
        Messages
      </h1>
    </div>
  );
}

export default Messages;
