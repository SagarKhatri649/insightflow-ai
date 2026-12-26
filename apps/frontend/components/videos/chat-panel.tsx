"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  MessageCircle,
  Loader2,
  SendHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/sonner";
import MarkdownContent from "@/components/videos/markdown-content";
import {
  askTranscriptQuestionAction,
  getChatMessagesAction,
  getSuggestedAnswerAction,
} from "@/actions/chat-actions";
import {
  finishSuggestedRequest,
  normalizeChatQuestion,
  resolveChatFailureMessage,
  resolveChatRequestId,
  resolveSuggestedRequestId,
  shouldClearSuggestedRequestId,
  tryBeginSuggestedRequest,
  type ChatRequestIdState,
} from "@/lib/chat-request";

type ChatPanelProps = {
  workspaceItemId: string;
  /** Whether a transcript exists — chat is only possible with one. */
  hasTranscript: boolean;
};

/**
 * Mirrors the client-safe shape returned by the chat server actions.
 */
type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

/** Per-card lifecycle for a suggested question's expandable answer. */
type SuggestedAnswerState = {
  status: "idle" | "loading" | "ready" | "error";
  answer?: string;
  message?: string;
};

/**
 * Static starter questions shown when a conversation is empty. These are
 * generic on purpose — the client never sees transcript content, so no
 * per-video suggestion generation happens here.
 */
const SUGGESTED_QUESTIONS = [
  "Summarize the main points",
  "What are the key takeaways?",
  "Who is mentioned and in what context?",
  "What actions or next steps are discussed?",
];

/**
 * Renders one chat message. Assistant answers support simple Markdown (bold,
 * lists); user messages stay plain text with preserved line breaks. No
 * dangerouslySetInnerHTML — AI output is never treated as HTML.
 */
function ChatMessageBody({ message }: { message: ChatMessage }) {
  if (message.role === "assistant") {
    return (
      <MarkdownContent
        content={message.content}
        variant="answer"
        className="break-words text-body-sm"
      />
    );
  }

  return (
    <div className="whitespace-pre-wrap break-words text-body-sm">
      {message.content}
    </div>
  );
}

export default function ChatPanel({
  workspaceItemId,
  hasTranscript,
}: ChatPanelProps) {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isLoadingHistory, setIsLoadingHistory] = useState(hasTranscript);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitLimitReached, setSubmitLimitReached] = useState(false);
  const [unsavedNotice, setUnsavedNotice] = useState<string | null>(null);
  const [suggestedAnswers, setSuggestedAnswers] = useState<
    Record<string, SuggestedAnswerState>
  >({});
  const [expandedSuggestions, setExpandedSuggestions] = useState<
    Record<string, boolean>
  >({});
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const questionInputRef = useRef<HTMLTextAreaElement | null>(null);
  // Last logical submission that has not succeeded yet, so retrying the same
  // question in the same workspace reuses its request ID. Cleared on success.
  const pendingRequestRef = useRef<ChatRequestIdState | null>(null);
  // Per-suggestion pending request IDs so each card retries its own logical
  // request without sharing IDs across different questions.
  const pendingSuggestedRequestsRef = useRef<
    Record<string, ChatRequestIdState>
  >({});
  // Synchronous in-flight guard per suggestion, ahead of React state updates.
  const suggestedInFlightRef = useRef<Set<string>>(new Set());

  // Load persisted history once on mount. Skipped entirely when the video has
  // no transcript yet — chat is unavailable in that state.
  useEffect(() => {
    if (!hasTranscript) return;

    let cancelled = false;
    setIsLoadingHistory(true);
    setLoadError(null);
    const loadHistory = async () => {
      try {
        const result = await getChatMessagesAction({ workspaceItemId });

        if (cancelled) return;

        if (result.success) {
          setMessages(result.messages);
        } else {
          setLoadError(result.message);
          toast.error(result.message);
        }
      } catch (caught) {
        console.error("Failed to load chat history:", caught);
        if (cancelled) return;
        const message = "Failed to load chat history. Please try again.";
        setLoadError(message);
        toast.error(message);
      } finally {
        if (!cancelled) setIsLoadingHistory(false);
      }
    };

    loadHistory();

    return () => {
      cancelled = true;
    };
  }, [hasTranscript, workspaceItemId, reloadKey, toast]);

  // Keep the newest message visible.
  useEffect(() => {
    const node = scrollRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, isSubmitting]);

  const canSubmit =
    hasTranscript &&
    !isLoadingHistory &&
    !isSubmitting &&
    question.trim().length > 0;

  /**
   * Core submission path shared by the composer and the suggested-question
   * buttons. `handleSubmit` delegates to it with the current composer text;
   * suggestions call it directly with their own text.
   */
  const submitQuestion = async (text: string) => {
    // Duplicate-submission guard alongside the disabled button.
    if (isSubmitting) return;

    const trimmed = text.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitLimitReached(false);
    setUnsavedNotice(null);

    try {
      // One request ID per logical submission. Retrying the same trimmed
      // question in the same workspace reuses it so the server can replay a
      // completed turn or reclaim a stale reservation; any other question gets
      // a new ID.
      const request = resolveChatRequestId({
        previous: pendingRequestRef.current,
        workspaceItemId,
        question: trimmed,
        newRequestId: crypto.randomUUID(),
      });
      pendingRequestRef.current = request;

      const result = await askTranscriptQuestionAction({
        workspaceItemId,
        question: trimmed,
        requestId: request.requestId,
      });

      if (result.success) {
        // The turn is answered (fresh or replayed), so a later deliberate
        // repeat of the same text is a new logical request.
        pendingRequestRef.current = null;
        setMessages((previous) => [
          ...previous,
          result.question,
          result.answer,
        ]);
        setQuestion("");
        if (!result.persisted) {
          setUnsavedNotice(
            "This reply was generated but could not be saved — it may disappear after reloading the page.",
          );
          toast.warning("Reply generated, but it could not be saved.");
        }
      } else {
        // A conflicting ID can never succeed for this question, so drop it and
        // let the next explicit submission resolve a fresh one.
        if (result.reason === "request-conflict") {
          pendingRequestRef.current = null;
        }
        const limitReached = result.reason === "limit-reached";
        const message = resolveChatFailureMessage(result);
        // Keep the question text in the composer so the user can retry.
        setSubmitError(message);
        setSubmitLimitReached(limitReached);
        // If the question came from a suggestion (composer empty), place it
        // in the composer so the retry affordance stays accurate.
        setQuestion((current) => (current.trim() ? current : trimmed));
        toast.error(message);
      }
    } catch (caught) {
      // Server actions can still throw on network/serialization errors.
      console.error("Failed to submit chat question:", caught);
      const message = "Failed to send your question. Please try again.";
      setSubmitError(message);
      setSubmitLimitReached(false);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = () => submitQuestion(question);

  /**
   * Generates one suggested question's answer on demand. Cards are fully
   * independent: state is keyed by the exact question text, so generating or
   * retrying one card never touches another card's cached answer, and the
   * composer's custom-chat flow is unaffected.
   */
  const generateSuggestedAnswer = async (question: string) => {
    const questionKey = normalizeChatQuestion(question);
    if (
      suggestedAnswers[question]?.status === "loading" ||
      !tryBeginSuggestedRequest(suggestedInFlightRef.current, question)
    ) {
      return;
    }

    setSuggestedAnswers((previous) => ({
      ...previous,
      [question]: { status: "loading" },
    }));

    try {
      const request = resolveSuggestedRequestId({
        pendingByQuestion: pendingSuggestedRequestsRef.current,
        workspaceItemId,
        question,
        newRequestId: crypto.randomUUID(),
      });
      pendingSuggestedRequestsRef.current[questionKey] = request;

      const result = await getSuggestedAnswerAction({
        workspaceItemId,
        question,
        requestId: request.requestId,
      });

      if (result.success) {
        // A successful logical request is finished, so any later intentional
        // regeneration receives a fresh request ID.
        delete pendingSuggestedRequestsRef.current[questionKey];
        // Only successful answers are cached; failures stay retryable.
        setSuggestedAnswers((previous) => ({
          ...previous,
          [question]: { status: "ready", answer: result.answer },
        }));
      } else {
        // Clear only a terminal conflict; transient failures and in-progress
        // responses retain the pending request ID for an idempotent retry.
        if (shouldClearSuggestedRequestId(result)) {
          delete pendingSuggestedRequestsRef.current[questionKey];
        }
        setSuggestedAnswers((previous) => ({
          ...previous,
          [question]: {
            status: "error",
            message: resolveChatFailureMessage(result),
          },
        }));
      }
    } catch (caught) {
      console.error("Failed to generate suggested answer:", caught);
      setSuggestedAnswers((previous) => ({
        ...previous,
        [question]: {
          status: "error",
          message: "Failed to generate an answer. Please try again.",
        },
      }));
    } finally {
      finishSuggestedRequest(suggestedInFlightRef.current, question);
    }
  };

  const toggleSuggested = (question: string) => {
    const willExpand = !expandedSuggestions[question];
    setExpandedSuggestions((previous) => ({
      ...previous,
      [question]: willExpand,
    }));

    // First expansion triggers generation; later expansions read from cache.
    if (willExpand && suggestedAnswers[question]?.status !== "ready") {
      generateSuggestedAnswer(question);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (canSubmit) {
        handleSubmit();
      }
    }
  };

  return (
    <section
      aria-labelledby="chat-transcript-heading"
      className="flex min-h-[420px] flex-col rounded-card border border-border bg-surface-1 shadow-e1 lg:min-h-[460px]"
    >
      {/* Header: title and capability note */}
      <div className="flex shrink-0 items-center gap-gutter-sm border-b border-divider px-gutter-md py-gutter-sm">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface-2 text-accent">
          <MessageCircle aria-hidden="true" className="h-4 w-4 text-accent" />
        </div>
        <h2
          id="chat-transcript-heading"
          className="min-w-0 font-heading text-title-md font-semibold text-text"
        >
          Chat with Transcript
        </h2>
      </div>

      {!hasTranscript ? (
        <div className="flex flex-1 items-center justify-center p-gutter-lg text-center">
          <p className="max-w-md text-body-md text-text-secondary">
            Chat becomes available once transcription is complete. Check back
            after the transcript is ready.
          </p>
        </div>
      ) : (
        <>
          {/* Conversation area */}
          <div
            ref={scrollRef}
            role="log"
            aria-label="Chat conversation"
            aria-live="polite"
            aria-relevant="additions"
            aria-busy={isLoadingHistory || isSubmitting}
            tabIndex={0}
            className={`min-h-[8rem] max-h-[min(60vh,32rem)] flex-1 overflow-y-auto bg-surface-1 px-gutter-md py-gutter-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              messages.length === 0 && !isLoadingHistory && !loadError
                ? "flex items-center justify-center text-center"
                : ""
            }`}
          >
            {isLoadingHistory ? (
              <p className="flex items-center gap-gutter-sm text-body-sm text-text-secondary">
                <Loader2
                  aria-hidden="true"
                  className="size-4 shrink-0 animate-spin text-accent"
                />
                Loading your conversation…
              </p>
            ) : loadError ? (
              <div className="flex flex-col gap-gutter-sm text-body-sm text-text-secondary">
                <p role="alert" className="flex items-start gap-gutter-sm">
                  <AlertCircle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-error"
                  />
                  {loadError}
                </p>
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Retry loading chat history"
                    onClick={() => {
                      setLoadError(null);
                      setReloadKey((key) => key + 1);
                      // The retry button unmounts while history reloads; keep
                      // keyboard focus on the stable conversation log.
                      requestAnimationFrame(() => scrollRef.current?.focus());
                    }}
                  >
                    Try again
                  </Button>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <p className="max-w-sm text-body-sm text-text-secondary">
                No questions yet. Ask anything about this video&apos;s
                transcript — answers are based only on what was said in the
                video.
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-md">
                {messages.map((message, index) =>
                  message.role === "user" ? (
                    <div key={index} className="flex justify-end">
                      <div className="max-w-[85%] rounded-card bg-surface-2 px-gutter-md py-gutter-sm text-text sm:max-w-[75%]">
                        <ChatMessageBody message={message} />
                      </div>
                    </div>
                  ) : (
                    <div
                      key={index}
                      className="max-w-full rounded-card border border-border bg-surface-2 px-gutter-md py-gutter-sm text-text-secondary"
                    >
                      <ChatMessageBody message={message} />
                    </div>
                  ),
                )}
                {isSubmitting && (
                  <div className="flex items-center gap-gutter-sm px-gutter-xs text-body-sm text-text-secondary">
                    <Loader2
                      aria-hidden="true"
                      className="size-4 shrink-0 animate-spin text-accent"
                    />
                    Thinking about your question…
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Suggested questions: permanent expandable cards, independent of
              the conversation and the composer. */}
          {hasTranscript && !isLoadingHistory && !loadError && (
            <div className="shrink-0 px-gutter-md pb-gutter-sm">
              <h3 className="sr-only">Suggested questions</h3>
              <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
                {SUGGESTED_QUESTIONS.map((suggestion, index) => {
                  const state = suggestedAnswers[suggestion] ?? {
                    status: "idle" as const,
                  };
                  const expanded = Boolean(expandedSuggestions[suggestion]);
                  const bodyId = `suggested-answer-${index}`;
                  const suggestionAnnouncement =
                    state.status === "loading"
                      ? `Generating an answer for "${suggestion}".`
                      : state.status === "ready"
                        ? `Answer ready for "${suggestion}".`
                        : "";
                  return (
                    <div
                      key={suggestion}
                      className={`max-w-full border border-border bg-surface-2 ${
                        expanded ? "w-full rounded-card" : "w-fit rounded-full"
                      }`}
                    >
                      <span
                        role="status"
                        aria-live="polite"
                        aria-atomic="true"
                        className="sr-only"
                      >
                        {suggestionAnnouncement}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSuggested(suggestion)}
                        aria-expanded={expanded}
                        aria-controls={bodyId}
                        className={`flex w-full items-center justify-between gap-gutter-sm px-gutter-md py-gutter-xs text-left text-label-sm font-medium text-text transition-colors duration-state ease-state hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                          expanded ? "rounded-t-card" : "rounded-full"
                        }`}
                      >
                        <span>{suggestion}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`size-4 shrink-0 text-accent transition-transform duration-state ease-state ${
                            expanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      <div
                        id={bodyId}
                        hidden={!expanded}
                        aria-busy={state.status === "loading"}
                        className="rounded-b-card border-t border-divider bg-surface-2 px-gutter-md py-gutter-sm"
                      >
                        {state.status === "loading" ? (
                          <p className="flex items-center gap-gutter-sm text-body-sm text-text-secondary">
                            <Loader2
                              aria-hidden="true"
                              className="size-4 shrink-0 animate-spin text-accent"
                            />
                            Generating answer…
                          </p>
                        ) : state.status === "error" ? (
                          <div className="flex flex-col gap-gutter-sm text-body-sm text-text-secondary">
                            <p
                              role="alert"
                              className="flex items-start gap-gutter-sm"
                            >
                              <AlertCircle
                                aria-hidden="true"
                                className="mt-0.5 size-4 shrink-0 text-error"
                              />
                              {state.message}
                            </p>
                            <div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Retry suggested answer for "${suggestion}"`}
                                onClick={() =>
                                  generateSuggestedAnswer(suggestion)
                                }
                              >
                                Try again
                              </Button>
                            </div>
                          </div>
                        ) : state.status === "ready" ? (
                          <MarkdownContent
                            content={state.answer ?? ""}
                            variant="answer"
                            className="break-words text-body-sm text-text-secondary"
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Unsaved-answer notice (non-blocking) */}
          {unsavedNotice && (
            <p className="mx-gutter-md mt-gutter-sm rounded-card bg-warning-container px-gutter-md py-gutter-sm text-body-sm text-on-warning-container">
              {unsavedNotice}
            </p>
          )}

          {/* Submission error with preserved question for retry */}
          {submitError && (
            <p
              role="alert"
              className="mx-gutter-md mt-gutter-sm flex items-start gap-gutter-sm rounded-card bg-error-container px-gutter-md py-gutter-sm text-body-sm text-on-error-container"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>
                {submitError}
                {!submitLimitReached &&
                  " Your question was kept below so you can try again."}
              </span>
            </p>
          )}

          {/* Composer */}
          <div className="mt-auto shrink-0 border-t border-divider px-gutter-md pb-gutter-md pt-gutter-sm">
            <label htmlFor="chat-question-input" className="sr-only">
              Ask a question about the transcript
            </label>
            <div className="flex items-end gap-gutter-sm rounded-control border border-border-strong bg-surface-1 p-gutter-sm transition-colors duration-state ease-state focus-within:border-accent">
              <textarea
                id="chat-question-input"
                ref={questionInputRef}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask a question about the transcript…"
                rows={3}
                disabled={isSubmitting}
                className="min-w-0 flex-1 resize-none border-0 bg-transparent p-gutter-xs text-body-md text-text placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
              />
              <Button
                type="button"
                variant="default"
                size="icon"
                onClick={handleSubmit}
                disabled={!canSubmit}
                aria-label={isSubmitting ? "Sending question" : "Send question"}
                aria-busy={isSubmitting}
                className="ml-auto min-h-touch-target min-w-touch-target shrink-0 sm:min-h-9 sm:min-w-9"
              >
                {isSubmitting ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <SendHorizontal aria-hidden="true" className="size-4" />
                )}
              </Button>
            </div>
            <div className="mt-gutter-xs flex justify-end">
              <p className="text-center text-label-sm text-text-muted">
                Press Enter to send, Shift + Enter for a new line. Answers come
                from the transcript only.
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
