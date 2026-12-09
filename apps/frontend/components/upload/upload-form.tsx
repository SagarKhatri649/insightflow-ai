"use client";

import { z } from "zod";
import { useState, useRef, useEffect, useId } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/sonner";
import { useUploadThing } from "@/utils/uploadthing";
import {
  markWorkspaceItemFailedAction,
  saveWorkspaceItemTranscriptAction,
  saveWorkspaceItemAction,
} from "@/actions/upload-actions";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import {
  Briefcase,
  Check,
  FileText,
  FolderOpen,
  GraduationCap,
  Info,
  Lightbulb,
  Loader2,
  Lock,
  Medal,
  Podcast,
  Presentation,
  Sparkles,
  Upload,
  Video,
  X,
} from "lucide-react";

const schema = z.object({
  file: z
    .instanceof(File)
    .refine((f) => f.size <= 20 * 1024 * 1024, "File must be ≤20 MB")
    .refine(
      (f) => f.type.startsWith("audio/") || f.type.startsWith("video/"),
      "Must be an audio or video file",
    ),
});

const supportedTypes = [
  { label: "Studying & lectures", icon: GraduationCap },
  { label: "Teaching", icon: Presentation },
  { label: "Coaching & sports", icon: Medal },
  { label: "YouTube & podcasts", icon: Podcast },
  { label: "Meetings & interviews", icon: Briefcase },
  { label: "Something else", icon: Sparkles },
];

const examplePreview = [
  {
    title: "Transcript",
    description: "A complete, readable transcript of your recording.",
    icon: FileText,
    preview: (
      <div className="mt-3.5 flex-1 space-y-3 rounded-lg border border-[#f1f3f5] bg-[#f8faf9] p-3.5">
        <p className="text-xs leading-relaxed text-[#5f6368]">
          “Let’s look at the drop-off we saw on the onboarding step two screen.”
        </p>
        <div className="border-t border-[#f1f3f5] pt-2.5">
          <p className="text-xs leading-relaxed text-[#5f6368]">
            “Most people paused when asked to connect a workspace, so we moved
            that step later.”
          </p>
        </div>
      </div>
    ),
  },
  {
    title: "AI Summary",
    description: "A concise overview of the main discussion.",
    icon: Sparkles,
    preview: (
      <div className="mt-3.5 flex flex-1 flex-col justify-between gap-3 rounded-lg border border-[#f1f3f5] bg-[#f8faf9] p-3.5">
        <p className="text-xs leading-relaxed text-[#5f6368]">
          The team reviewed onboarding metrics and identified workspace setup as
          the main friction point. They agreed to simplify the initial flow and
          move optional integrations after the first upload.
        </p>
        <div className="flex items-center justify-between border-t border-[#f1f3f5] pt-2 text-xs font-medium text-[#064e3b]">
          <span>Summary</span>
          <span>From transcript</span>
        </div>
      </div>
    ),
  },
  {
    title: "Key Takeaways",
    description: "The key points and action items worth remembering.",
    icon: Lightbulb,
    preview: (
      <ul className="mt-3.5 flex-1 space-y-2.5 rounded-lg border border-[#f1f3f5] bg-[#f8faf9] p-3.5">
        <li className="flex items-start gap-2 text-xs leading-relaxed text-[#5f6368]">
          <span
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#064e3b]"
          />
          <span>Simplify workspace setup during onboarding</span>
        </li>
        <li className="flex items-start gap-2 text-xs leading-relaxed text-[#5f6368]">
          <span
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#064e3b]"
          />
          <span>Defer optional integrations until after the first upload</span>
        </li>
        <li className="flex items-start gap-2 text-xs leading-relaxed text-[#5f6368]">
          <span
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#064e3b]"
          />
          <span>Review the updated flow in usability testing</span>
        </li>
      </ul>
    ),
  },
];

type UploadFormVariant = "full" | "compact";

export default function UploadForm({
  variant = "full",
  cardHeader,
}: {
  variant?: UploadFormVariant;
  cardHeader?: React.ReactNode;
}) {
  const isCompact = variant === "compact";
  const formId = useId();
  const fileInputId = `${formId}-file`;
  const headingId = `${formId}-heading`;
  const helpId = `${formId}-help`;
  const { toast } = useToast();
  const { user } = useUser();
  const router = useRouter();

  const [fileName, setFileName] = useState<string>("");
  const [transcript, setTranscript] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const isMounted = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      isMounted.current = false;
    },
    [],
  );

  const { startUpload } = useUploadThing("videoOrAudioUploader", {
    onUploadBegin: () => {
      toast("Upload started");
    },
    onClientUploadComplete: () => {
      toast.success("Upload complete");
    },
    onUploadError: () => {
      toast.error("Upload error");
    },
  });

  const handleTranscribe = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return toast.error("Please sign in first");

    const input = e.currentTarget.elements.namedItem(
      "file",
    ) as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) return toast.error("Please select a file");

    const parsed = schema.safeParse({ file });
    if (!parsed.success) {
      return toast.error(
        parsed.error.flatten().fieldErrors.file?.[0] ?? "Invalid file",
      );
    }

    setFileName(file.name);
    setIsProcessing(true);

    let workspaceItemId: string | undefined;
    let transcriptionCompleted = false;

    try {
      const uploadResults = await startUpload([file]);
      const uploaded = Array.isArray(uploadResults)
        ? uploadResults[0]
        : undefined;
      if (!uploaded?.url) throw new Error("File storage failed");

      const workspaceItemResult = await saveWorkspaceItemAction({
        fileName: file.name,
        fileUrl: uploaded.url,
        fileType: file.type,
        fileSize: file.size,
      });
      if (!workspaceItemResult.success) {
        throw new Error(
          workspaceItemResult.message || "Failed to save uploaded file",
        );
      }
      const savedWorkspaceItemId = workspaceItemResult.workspaceItemId;
      if (!savedWorkspaceItemId) {
        throw new Error("Failed to save uploaded file");
      }
      workspaceItemId = savedWorkspaceItemId;

      toast("Transcribing…");
      const form = new FormData();
      form.append("file", file, file.name);

      const res = await fetch("/api/transcribe", {
        method: "POST",
        body: form,
      });
      const result = await res.json();
      if (!res.ok || !result.success)
        throw new Error(
          result.message || `Transcription failed (${res.status})`,
        );

      const transcriptText = result.data.transcriptions.text;
      const transcriptResult = await saveWorkspaceItemTranscriptAction({
        workspaceItemId: savedWorkspaceItemId,
        transcript: transcriptText,
      });
      if (!transcriptResult.success) {
        throw new Error(
          transcriptResult.message || "Failed to save transcript",
        );
      }

      setTranscript(transcriptText);
      transcriptionCompleted = true;

      if (isMounted.current) setIsProcessing(false);
      toast.success("Transcript ready! Redirecting…");
      router.push(`/videos/${savedWorkspaceItemId}`);
    } catch (err: unknown) {
      console.error(err);
      if (workspaceItemId && !transcriptionCompleted) {
        await markWorkspaceItemFailedAction({
          workspaceItemId,
          stage: "transcription",
        });
      }
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      if (isMounted.current) setIsProcessing(false);
    }
  };

  const handleRemoveFile = () => {
    if (isProcessing) return;
    setFileName("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isProcessing) return;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isProcessing) return;
    e.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget;
    if (nextTarget instanceof Node && e.currentTarget.contains(nextTarget)) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isProcessing) return;

    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    const transfer = new DataTransfer();
    transfer.items.add(file);
    if (fileInputRef.current) {
      fileInputRef.current.files = transfer.files;
    }
    setFileName(file.name);
  };

  return (
    <>
      <section
        className={isCompact ? "w-full" : "w-full px-4 py-10 sm:px-6 md:py-14"}
      >
        <div
          className={
            isCompact
              ? "mx-auto flex w-full flex-col items-center"
              : "mx-auto flex w-full max-w-4xl flex-col gap-10"
          }
        >
          {!isCompact && (
            <>
              <div className="mx-auto max-w-2xl space-y-3 text-center">
                <p className="font-heading text-xs font-semibold tracking-wider text-[#064e3b] uppercase">
                  Upload &amp; Transcribe
                </p>
                <h1 className="text-[36px] leading-[1.25] font-bold tracking-tight text-balance text-[#064e3b] md:text-[32px]">
                  Turn your recordings into clear transcripts.
                </h1>
                <p className="text-sm leading-relaxed text-pretty text-[#5f6368] md:text-base">
                  Upload an audio or video file to create a transcript. Once it
                  is ready, you can generate a summary and key takeaways in your
                  workspace.
                </p>
              </div>

              <section
                aria-label="Supported content types"
                className="space-y-3.5"
              >
                <h2 className="font-heading text-base font-semibold text-[#202124] md:text-lg">
                  Here&rsquo;s the fastest way in
                </h2>
                <ul className="flex flex-wrap items-center gap-2.5">
                  {supportedTypes.map(({ label, icon: Icon }) => (
                    <li
                      key={label}
                      className="inline-flex items-center gap-2 rounded-full border border-[#dee1e6] bg-[#f8faf9] px-3.5 py-2 text-xs font-medium whitespace-nowrap text-[#202124] sm:text-sm"
                    >
                      <Icon
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[#064e3b]"
                      />
                      <span>{label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
          <div
            className={
              isCompact
                ? "h-full w-full rounded-xl border border-[#a7f3d0] bg-white p-4 shadow-sm transition-colors duration-200 hover:border-[#064e3b]/50 sm:p-5"
                : "w-full rounded-xl border border-[#dee1e6] bg-white p-6 shadow-sm sm:p-8 md:p-10"
            }
          >
            <div className={isCompact ? undefined : "mx-auto max-w-2xl"}>
              {!isCompact && (
                <h2 className="mb-6 text-center font-heading text-lg font-semibold text-[#064e3b] md:text-xl">
                  Upload or Import Your Video
                </h2>
              )}
              {!isCompact && cardHeader}
              <form
                onSubmit={handleTranscribe}
                aria-busy={isProcessing}
                className={
                  isCompact
                    ? "flex w-full flex-col gap-3 sm:flex-row sm:items-end"
                    : undefined
                }
              >
                <p className="sr-only" role="status" aria-live="polite">
                  {isProcessing
                    ? `Processing ${fileName}. Please wait.`
                    : fileName
                      ? `Selected file: ${fileName}. Ready.`
                      : ""}
                </p>
                <div
                  className={`group flex w-full flex-col transition-colors duration-200 ${
                    isCompact
                      ? "min-w-0 flex-1 justify-center gap-2 rounded-lg border border-transparent bg-transparent p-0 hover:bg-transparent hover:shadow-none focus-within:ring-2 focus-within:ring-[#064e3b] focus-within:ring-offset-2"
                      : "items-center justify-center rounded-xl border-2 border-dashed border-[#dee1e6] bg-[#f8faf9] px-6 py-11 text-center hover:border-[#064e3b]/60 hover:bg-[#ecfdf5]/50 focus-within:ring-2 focus-within:ring-[#064e3b] focus-within:ring-offset-2"
                  } ${isDragging ? "border-[#064e3b] bg-[#ecfdf5]" : ""}`}
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div
                    className={
                      isCompact
                        ? "flex w-full min-w-0 items-center gap-3"
                        : "contents"
                    }
                  >
                    {isCompact && (
                      <label
                        htmlFor={fileInputId}
                        aria-label="Choose an audio or video file"
                        className="flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] text-[#064e3b] transition-colors duration-150 hover:bg-[#d1fae5]"
                      >
                        <Upload aria-hidden="true" className="h-5 w-5" />
                      </label>
                    )}
                    <div
                      className={
                        isCompact ? "min-w-0 flex-1 text-left" : "contents"
                      }
                    >
                      <h2
                        id={headingId}
                        className={
                          isCompact
                            ? "font-heading text-sm font-bold text-[#0f172a]"
                            : "sr-only"
                        }
                      >
                        {isCompact
                          ? "Drop a video or browse files"
                          : "Upload your audio or video"}
                      </h2>
                      <div
                        className={
                          isCompact
                            ? "mt-1 flex flex-wrap items-center gap-1.5 text-sm text-[#5f6368]"
                            : "inline-flex flex-wrap items-center justify-center gap-2 text-sm text-[#5f6368]"
                        }
                      >
                        {!isCompact && (
                          <FolderOpen
                            aria-hidden="true"
                            className="h-5 w-5 shrink-0 text-[#202124]"
                          />
                        )}
                        {!isCompact && <span>Drop file here or</span>}
                        <label
                          htmlFor={fileInputId}
                          className={
                            isCompact
                              ? "inline-flex cursor-pointer items-center rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3.5 py-2 text-sm font-medium text-[#0f172a] transition-colors hover:border-[#064e3b]/40 hover:bg-white"
                              : "cursor-pointer font-semibold text-[#064e3b] underline decoration-[#064e3b]/50 underline-offset-4 transition-colors hover:decoration-[#064e3b]"
                          }
                        >
                          Browse files
                        </label>
                      </div>
                      <p
                        id={helpId}
                        className={
                          isCompact
                            ? "mt-1 text-xs text-[#5f6368]"
                            : "mt-3 text-center text-xs text-[#5f6368]"
                        }
                      >
                        Audio or video files up to 20 MB
                      </p>
                    </div>
                  </div>
                  <Input
                    id={fileInputId}
                    name="file"
                    type="file"
                    accept="audio/*,video/*"
                    required
                    disabled={isProcessing}
                    ref={fileInputRef}
                    aria-labelledby={headingId}
                    aria-describedby={helpId}
                    onChange={(e) =>
                      setFileName(e.target.files?.[0]?.name || "")
                    }
                    className="sr-only"
                  />
                  {fileName && (
                    <div
                      className={`flex w-full animate-in fade-in slide-in-from-bottom-2 items-center justify-between border border-[#dee1e6] bg-white transition-shadow duration-200 ${
                        isCompact
                          ? "mt-0 gap-2 rounded-lg p-2"
                          : "mt-4 gap-2 rounded-lg p-3 text-left shadow-sm hover:shadow-md"
                      }`}
                    >
                      <div
                        className={`flex min-w-0 items-center ${
                          isCompact ? "gap-2" : "space-x-3"
                        }`}
                      >
                        <div
                          className={`flex shrink-0 items-center justify-center rounded-lg bg-[#064e3b] text-white ${
                            isCompact ? "h-8 w-8" : "h-10 w-10"
                          }`}
                        >
                          <Video
                            aria-hidden="true"
                            className={`text-[#10b981] ${
                              isCompact ? "h-4 w-4" : "h-5 w-5"
                            }`}
                          />
                        </div>
                        <div className="min-w-0 text-left">
                          <p
                            className="truncate font-semibold text-[#064e3b]"
                            title={fileName}
                          >
                            {fileName}
                          </p>
                          {!isCompact && (
                            <p className="text-xs text-[#5f6368]">
                              Selected audio or video file
                            </p>
                          )}
                        </div>
                      </div>
                      <div
                        className={
                          isCompact
                            ? "flex shrink-0 items-center gap-2"
                            : "flex flex-wrap items-center gap-2"
                        }
                      >
                        <span
                          className={`inline-flex items-center rounded-md border border-[#a7f3d0] bg-[#ecfdf5] text-xs font-medium text-[#064e3b] ${
                            isCompact ? "px-2 py-0.5" : "px-2.5 py-1"
                          }`}
                        >
                          {isProcessing ? (
                            <Loader2
                              aria-hidden="true"
                              className="mr-1 h-3.5 w-3.5 animate-spin text-[#10b981]"
                            />
                          ) : (
                            <Check
                              aria-hidden="true"
                              className="mr-1 h-3.5 w-3.5 text-[#10b981]"
                            />
                          )}
                          {isProcessing ? "Processing" : "Ready"}
                        </span>
                        <button
                          aria-label="Remove file"
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#979797] transition-colors hover:border-[#dee1e6] hover:text-[#5f6368] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                          type="button"
                          disabled={isProcessing}
                          onClick={handleRemoveFile}
                        >
                          <X aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <div
                  className={
                    isCompact
                      ? "flex w-full shrink-0 sm:w-auto"
                      : "mt-6 flex flex-col items-center gap-2.5"
                  }
                >
                  <Button
                    type="submit"
                    disabled={isProcessing}
                    className={`flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#064e3b] px-6 font-heading font-bold text-white shadow-sm transition-colors hover:bg-[#04382b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
                      isCompact ? "h-9 text-sm" : "h-10 text-sm sm:px-6"
                    }`}
                  >
                    {isProcessing ? (
                      <Loader2
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin text-[#10b981]"
                      />
                    ) : isCompact ? null : (
                      <Upload
                        aria-hidden="true"
                        className="h-4 w-4 text-[#10b981]"
                      />
                    )}
                    <span>
                      {isProcessing
                        ? "Processing…"
                        : isCompact
                          ? "Upload"
                          : "Upload and transcribe"}
                    </span>
                  </Button>
                  {!isCompact && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-[#5f6368]">
                      <Lock
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>
                        Your file stays private. Processing starts on click.
                      </span>
                    </p>
                  )}
                </div>
              </form>
            </div>
          </div>
          {transcript && (
            <section className="w-full rounded-xl border border-[#dee1e6] bg-white p-5 shadow-sm sm:p-6">
              <h2 className="mb-3 font-heading text-lg font-bold text-[#064e3b]">
                Full Transcription
              </h2>
              <div className="max-h-96 overflow-y-auto rounded-lg bg-[#f8faf9] p-4 text-sm leading-7 whitespace-pre-wrap text-[#3c4043]">
                {transcript}
              </div>
            </section>
          )}
          {!isCompact && (
            <section
              aria-labelledby="example-preview-heading"
              className="w-full space-y-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <h2
                    id="example-preview-heading"
                    className="font-heading text-base font-semibold text-[#202124] md:text-lg"
                  >
                    Example preview
                  </h2>
                  <span className="rounded-full border border-[#a7f3d0] bg-[#ecfdf5] px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-[#064e3b]">
                    Illustrative
                  </span>
                </div>
                <p className="text-sm text-[#5f6368]">
                  A sample of the transcript and insights you can create after
                  uploading.
                </p>
              </div>

              <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
                {examplePreview.map(
                  ({ title, description, icon: Icon, preview }) => (
                    <div
                      key={title}
                      className="flex h-full flex-col rounded-xl border border-[#dee1e6] bg-white p-5 shadow-sm"
                    >
                      <div className="mb-2 flex items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#a7f3d0] bg-[#ecfdf5] text-[#064e3b]">
                          <Icon aria-hidden="true" className="h-4 w-4" />
                        </span>
                        <h3 className="font-heading text-sm font-semibold text-[#064e3b]">
                          {title}
                        </h3>
                      </div>
                      <p className="text-xs leading-relaxed text-[#5f6368]">
                        {description}
                      </p>
                      {preview}
                    </div>
                  ),
                )}
              </div>

              <p className="flex items-start gap-2 pt-1 text-xs text-[#5f6368]">
                <Info
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#5f6368]"
                />
                <span>
                  This preview is illustrative only. Your transcript, summary,
                  and key takeaways are generated from the file you upload.
                </span>
              </p>
            </section>
          )}
        </div>
      </section>
    </>
  );
}
