import { currentUser } from "@clerk/nextjs/server";
import { ArrowLeft, Clock3, Play } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import AnalysisTabs from "@/components/videos/analysis-tabs";
import TranscriptPanel from "@/components/videos/transcript-panel";
import SummarySection from "@/components/videos/summary-section";
import ChatPanel from "@/components/videos/chat-panel";
import DownloadPdfButton from "@/components/videos/download-pdf-button";
import VideoThumbnail from "@/components/videos/video-thumbnail";
import TimestampsSection from "@/components/videos/timestamps-section";
import getDbConnection from "@/lib/db";
import {
  parseStoredTranscriptCues,
  parseVerifiedTimestampTopics,
  type TimestampTopic,
} from "@/lib/timestamps";

type WorkspaceItem = {
  id: string;
  file_name: string;
  file_type: string | null;
  file_size: number | string | null;
  status: string;
  transcript: string | null;
  summary: string | null;
  error_message: string | null;
  created_at: Date | string;
  file_url: string | null;
  youtube_video_id: string | null;
  youtube_transcript_cues: unknown;
  youtube_timestamps: unknown;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const statusLabels: Record<string, string> = {
  uploaded: "Uploaded",
  processing: "Processing",
  transcribed: "Transcribed",
  completed: "Completed",
  failed: "Failed",
};

function formatFileSize(fileSize: WorkspaceItem["file_size"]) {
  if (fileSize === null || fileSize === undefined) return null;
  const bytes = Number(fileSize);
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFileType(fileType: string | null | undefined, fileName: string) {
  if (fileType) {
    const lower = fileType.toLowerCase();
    if (lower.includes("mp4")) return "MP4";
    if (lower.includes("quicktime") || lower.includes("mov")) return "MOV";
    if (lower.includes("webm")) return "WEBM";
    if (lower.includes("matroska") || lower.includes("mkv")) return "MKV";
    if (lower.includes("mpeg") || lower.includes("mp3")) return "MP3";
    if (lower.includes("wav")) return "WAV";
    const sub = lower.split("/")[1];
    if (sub) return sub.toUpperCase();
  }
  const ext = fileName.split(".").pop();
  return ext ? ext.toUpperCase() : null;
}

function getStatusClasses(status: string) {
  if (status === "completed" || status === "transcribed") {
    return "border-transparent bg-accent-subtle text-on-accent-subtle";
  }

  if (status === "failed") {
    return "border-transparent bg-error-container text-on-error-container";
  }

  if (status === "processing" || status === "uploaded") {
    return "border-transparent bg-warning-container text-on-warning-container";
  }

  return "border-border bg-surface-2 text-text-secondary";
}

function StatusMessage({ item }: { item: WorkspaceItem }) {
  if (item.transcript?.trim()) {
    return null;
  }

  if (item.status === "failed") {
    return (
      <div
        role="alert"
        className="rounded-card border border-border bg-error-container p-gutter-lg text-body-md text-on-error-container shadow-e1"
      >
        <h2 className="mb-gutter-xs font-heading text-title-md font-semibold text-on-error-container">
          Transcription Failed
        </h2>
        <p>
          {item.error_message ||
            "Processing failed. Please try again by uploading the file."}
        </p>
        <div className="mt-gutter-md">
          <Button asChild size="sm" variant="outline">
            <Link href="/upload">Upload again</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="rounded-card border border-border bg-surface-1 p-gutter-xl text-center shadow-e1 sm:p-gutter-2xl"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-accent">
        <Clock3 aria-hidden="true" className="h-6 w-6 text-accent" />
      </div>
      <h2 className="mt-gutter-md font-heading text-title-md font-semibold text-text">
        Transcript in progress
      </h2>
      <p className="mx-auto mt-gutter-xs max-w-sm text-body-md text-text-secondary">
        This video is currently{" "}
        {statusLabels[item.status]?.toLowerCase() ?? "being processed"}. Check
        back once transcription is complete.
      </p>
    </div>
  );
}

export default async function VideoWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await currentUser();

  if (!user) {
    redirect("/sign-in");
  }

  if (!uuidPattern.test(id)) {
    return (
      <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-xl text-center">
        <div className="rounded-card border border-border bg-surface-1 p-gutter-xl shadow-e1 sm:p-gutter-2xl">
          <p className="font-heading text-title-md font-semibold text-text">
            Video not found
          </p>
          <p className="mt-gutter-xs text-body-md text-text-secondary">
            The requested video workspace does not exist or you do not have
            permission to view it.
          </p>
          <Button asChild size="sm" className="mt-gutter-md">
            <Link href="/posts">Back to video library</Link>
          </Button>
        </div>
      </div>
    );
  }

  let item: WorkspaceItem | null = null;
  let databaseError = false;

  try {
    const sql = await getDbConnection();
    const [workspaceItem] = await sql`
      SELECT id, file_name, file_type, file_size, status, transcript,
             summary, error_message, created_at, file_url, youtube_video_id,
             youtube_transcript_cues, youtube_timestamps
      FROM public.workspace_items
      WHERE id = ${id}
        AND user_id = ${user.id}
    `;
    item = (workspaceItem as WorkspaceItem | undefined) ?? null;
  } catch (error) {
    console.error("Failed to load video workspace item:", error);
    databaseError = true;
  }

  if (databaseError) {
    return (
      <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-xl">
        <div
          role="alert"
          className="rounded-card border border-border bg-error-container p-gutter-lg text-body-md text-on-error-container shadow-e1"
        >
          This video workspace is temporarily unavailable. Please try again
          later.
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="mx-auto w-full max-w-4xl px-page-margin py-gutter-xl text-center">
        <div className="rounded-card border border-border bg-surface-1 p-gutter-xl shadow-e1 sm:p-gutter-2xl">
          <p className="font-heading text-title-md font-semibold text-text">
            Video not found
          </p>
          <p className="mt-gutter-xs text-body-md text-text-secondary">
            The requested video workspace does not exist or you do not have
            permission to view it.
          </p>
          <Button asChild size="sm" className="mt-gutter-md">
            <Link href="/posts">Back to video library</Link>
          </Button>
        </div>
      </div>
    );
  }

  const fileSize = formatFileSize(item.file_size);
  const fileType = formatFileType(item.file_type, item.file_name);
  const uploadDate = new Date(item.created_at).toLocaleDateString();
  const metadataParts = [uploadDate, fileType, fileSize].filter(Boolean);
  const isYouTubeItem =
    item.file_type === "video/youtube" || Boolean(item.youtube_video_id);

  // JSONB is untrusted: parse stored cues, then keep only topics whose index and
  // start offset both match a real cue. Timestamps stay unavailable unless at
  // least two verified topics survive.
  const timestampTopics: TimestampTopic[] = isYouTubeItem
    ? parseVerifiedTimestampTopics(
        item.youtube_timestamps,
        parseStoredTranscriptCues(item.youtube_transcript_cues),
      )
    : [];

  return (
    <div className="mx-auto w-full max-w-7xl px-page-margin py-section">
      {/* Top Navigation */}
      <Link
        href="/posts"
        className="group mb-gutter-md inline-flex min-h-touch-target items-center gap-gutter-sm rounded-control px-gutter-sm text-label-lg text-accent transition-colors hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:min-h-9"
      >
        <ArrowLeft
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
        />
        Back to video library
      </Link>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-[minmax(0,1.65fr)_minmax(340px,1fr)]">
        {/* Analysis Column: Summary and Transcript */}
        <div className="flex min-w-0 flex-col gap-gutter-lg">
          <AnalysisTabs
            summary={
              <SummarySection
                workspaceItemId={item.id}
                initialSummary={item.summary}
                hasTranscript={Boolean(item.transcript?.trim())}
              />
            }
            transcript={
              item.transcript?.trim() ? (
                <TranscriptPanel
                  transcript={item.transcript}
                  fileName={item.file_name}
                />
              ) : undefined
            }
          />
          <StatusMessage item={item} />
        </div>

        {/* Supporting Column: Video Details, Timestamps, and Chat */}
        <aside
          aria-label="Video context and assistant"
          className="flex min-w-0 flex-col gap-gutter-lg"
        >
          {/* Video Details */}
          <header className="rounded-card border border-border bg-surface-1 p-gutter-md shadow-e1">
            {isYouTubeItem && (
              <div className="mb-gutter-md w-full overflow-hidden rounded-card border border-border bg-surface-sunken">
                <VideoThumbnail
                  youtubeVideoId={item.youtube_video_id}
                  fileUrl={item.file_url}
                  alt=""
                  className="aspect-video w-full object-cover"
                  fallback={
                    <div
                      aria-hidden="true"
                      className="flex aspect-video w-full items-center justify-center bg-surface-sunken text-text-muted"
                    >
                      <Play className="h-8 w-8 fill-current opacity-40" />
                    </div>
                  }
                />
              </div>
            )}
            <div className="space-y-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h1
                  title={item.file_name}
                  className="min-w-0 truncate font-heading text-headline-md font-semibold text-text"
                >
                  {item.file_name}
                </h1>
                <Badge
                  variant="outline"
                  className={`shrink-0 ${getStatusClasses(item.status)}`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-current"
                  />
                  {statusLabels[item.status] ?? "Unknown status"}
                </Badge>
              </div>

              {metadataParts.length > 0 && (
                <p className="text-body-sm text-text-secondary">
                  {metadataParts.join(" • ")}
                </p>
              )}

              <div className="border-t border-divider pt-gutter-md">
                <DownloadPdfButton
                  workspaceItemId={item.id}
                  fileName={item.file_name}
                  hasSummary={Boolean(item.summary?.trim())}
                />
              </div>
            </div>
          </header>

          {isYouTubeItem && timestampTopics.length > 0 && (
            <TimestampsSection
              topics={timestampTopics}
              youtubeVideoId={item.youtube_video_id}
            />
          )}

          <ChatPanel
            workspaceItemId={item.id}
            hasTranscript={Boolean(item.transcript?.trim())}
          />
        </aside>
      </div>
    </div>
  );
}
