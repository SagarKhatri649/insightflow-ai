import { currentUser } from "@clerk/nextjs/server";
import { ArrowLeft, Clock3, Play } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
    return "border-[#a7f3d0] bg-[#ecfdf5] text-[#064e3b]";
  }

  if (status === "failed") {
    return "border-red-200 bg-red-50 text-red-700";
  }

  if (status === "processing" || status === "uploaded") {
    return "border-[#dee1e6] bg-white text-[#5f6368]";
  }

  return "border-[#dee1e6] bg-[#f1f3f5] text-[#5f6368]";
}

function StatusMessage({ item }: { item: WorkspaceItem }) {
  if (item.transcript?.trim()) {
    return (
      <TranscriptPanel transcript={item.transcript} fileName={item.file_name} />
    );
  }

  if (item.status === "failed") {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 shadow-sm"
      >
        <h2 className="mb-1 font-heading text-base font-bold sm:text-lg">
          Transcription Failed
        </h2>
        <p>
          {item.error_message ||
            "Processing failed. Please try again by uploading the file."}
        </p>
        <div className="mt-4">
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-9 rounded-lg border-red-300 bg-white px-3.5 font-heading text-xs font-semibold text-red-700 shadow-2xs hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
          >
            <Link href="/upload">Upload again</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="rounded-2xl border border-dashed border-[#dee1e6] bg-white p-8 text-center shadow-sm sm:p-12"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#ecfdf5] text-[#064e3b]">
        <Clock3 aria-hidden="true" className="h-6 w-6 text-[#10b981]" />
      </div>
      <h2 className="mt-4 font-heading text-base font-bold text-[#064e3b]">
        Transcript in progress
      </h2>
      <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#5f6368]">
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
      <div className="mx-auto w-full max-w-4xl px-4 py-12 text-center sm:px-6">
        <div className="rounded-xl border border-dashed border-[#dee1e6] bg-white p-8 shadow-sm sm:p-12">
          <p className="text-sm font-semibold text-[#202124]">
            Video not found
          </p>
          <p className="mt-1 text-sm text-[#5f6368]">
            The requested video workspace does not exist or you do not have
            permission to view it.
          </p>
          <Button
            asChild
            size="sm"
            className="mt-4 h-9 rounded-lg bg-[#064e3b] px-4 font-heading text-xs font-semibold text-white shadow-sm hover:bg-[#04382b] focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
          >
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
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 shadow-sm"
        >
          This video workspace is temporarily unavailable. Please try again
          later.
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-12 text-center sm:px-6">
        <div className="rounded-xl border border-dashed border-[#dee1e6] bg-white p-8 shadow-sm sm:p-12">
          <p className="text-sm font-semibold text-[#202124]">
            Video not found
          </p>
          <p className="mt-1 text-sm text-[#5f6368]">
            The requested video workspace does not exist or you do not have
            permission to view it.
          </p>
          <Button
            asChild
            size="sm"
            className="mt-4 h-9 rounded-lg bg-[#064e3b] px-4 font-heading text-xs font-semibold text-white shadow-sm hover:bg-[#04382b] focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
          >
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
    <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
      {/* Top Navigation */}
      <Link
        href="/posts"
        className="group mb-4 inline-flex min-h-9 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#064e3b] transition-colors hover:bg-[#ecfdf5] hover:text-[#04382b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#064e3b] focus-visible:ring-offset-2"
      >
        <ArrowLeft
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
        />
        Back to video library
      </Link>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Video Details */}
          <header className="rounded-2xl border border-[#dee1e6] bg-white p-4 shadow-sm">
            {isYouTubeItem && (
              <div className="mb-3.5 w-full overflow-hidden rounded-xl bg-[#1f2937]">
                <VideoThumbnail
                  youtubeVideoId={item.youtube_video_id}
                  fileUrl={item.file_url}
                  alt=""
                  className="aspect-video w-full object-cover"
                  fallback={
                    <div
                      aria-hidden="true"
                      className="flex aspect-video w-full items-center justify-center bg-[#1f2937] text-white"
                    >
                      <Play className="h-8 w-8 fill-white/25" />
                    </div>
                  }
                />
              </div>
            )}
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <h1
                  title={item.file_name}
                  className="min-w-0 break-words font-heading text-base leading-snug font-bold tracking-tight text-[#0f172a] sm:text-lg"
                >
                  {item.file_name}
                </h1>
                <Badge
                  variant="outline"
                  className={`w-fit shrink-0 text-xs font-semibold ${getStatusClasses(item.status)}`}
                >
                  {statusLabels[item.status] ?? "Unknown status"}
                </Badge>
              </div>

              {metadataParts.length > 0 && (
                <p className="text-xs leading-5 text-[#5f6368]">
                  {metadataParts.join(" • ")}
                </p>
              )}

              <DownloadPdfButton
                workspaceItemId={item.id}
                fileName={item.file_name}
                hasSummary={Boolean(item.summary?.trim())}
              />
            </div>
          </header>

          {isYouTubeItem && timestampTopics.length > 0 && (
            <TimestampsSection
              topics={timestampTopics}
              youtubeVideoId={item.youtube_video_id}
            />
          )}

          <StatusMessage item={item} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <ChatPanel
            workspaceItemId={item.id}
            hasTranscript={Boolean(item.transcript?.trim())}
          />
          <SummarySection
            workspaceItemId={item.id}
            initialSummary={item.summary}
            hasTranscript={Boolean(item.transcript?.trim())}
          />
        </div>
      </div>
    </div>
  );
}
