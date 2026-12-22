import { currentUser } from "@clerk/nextjs/server";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileVideo,
  Info,
  Loader2,
  Play,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import UploadForm from "@/components/upload/upload-form";
import YouTubeUrlForm from "@/components/upload/youtube-url-form";
import VideoThumbnail from "@/components/videos/video-thumbnail";
import getDbConnection from "@/lib/db";
import { parseYouTubeUrl } from "@/lib/youtube";

type WorkspaceItem = {
  id: string;
  file_name: string;
  status: string;
  post_id: string | null;
  transcript: string | null;
  created_at: Date | string;
  file_url: string | null;
  youtube_video_id: string | null;
};

const statusLabels: Record<string, string> = {
  uploaded: "Uploaded",
  processing: "Processing",
  transcribed: "Transcribed",
  completed: "Completed",
  failed: "Failed",
};

const postIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getStatusClasses(status: string) {
  if (status === "completed" || status === "transcribed") {
    return "border-transparent bg-success-container text-on-success-container";
  }

  if (status === "failed") {
    return "border-transparent bg-error-container text-on-error-container";
  }

  if (status === "processing") {
    return "border-transparent bg-surface-2 text-accent";
  }

  return "border-transparent bg-surface-1 text-text-secondary";
}

function getStatusTileClasses(status: string) {
  if (status === "completed" || status === "transcribed") {
    return "border border-border bg-success-container text-on-success-container";
  }

  if (status === "failed") {
    return "border border-error bg-error-container text-on-error-container";
  }

  if (status === "processing" || status === "uploaded") {
    return "border border-border bg-surface-2 text-accent";
  }

  return "border border-border bg-surface-1 text-text-secondary";
}

function getStatusIcon(status: string) {
  if (status === "completed") return CheckCircle2;
  if (status === "processing") return Clock3;
  if (status === "failed") return AlertTriangle;
  return FileVideo;
}

export default async function DashboardPage() {
  const user = await currentUser();

  if (!user) {
    redirect("/sign-in");
  }

  let workspaceItems: WorkspaceItem[] = [];
  let workspaceError = false;

  try {
    const sql = await getDbConnection();
    workspaceItems = (await sql`
      SELECT id, file_name, status, post_id, transcript, created_at, file_url, youtube_video_id
      FROM workspace_items
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
      LIMIT 5
    `) as WorkspaceItem[];
  } catch (error) {
    console.error("Failed to load dashboard workspace items:", error);
    workspaceError = true;
  }

  const displayName = user.firstName ?? user.fullName ?? "there";
  const readyCount = workspaceItems.filter(
    (item) => item.status === "completed" || item.status === "transcribed",
  ).length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-section px-page-margin py-gutter-lg lg:py-gutter-xl">
      {/* Welcome Section */}
      <section className="space-y-gutter-xs">
        <div className="max-w-4xl">
          <h1 className="font-heading text-headline-lg text-text">
            Welcome back, {displayName}
          </h1>
          <p className="text-body-md text-text-secondary">
            Ready to turn your videos into actionable insights? Upload a file to
            create a transcript, summary, and key points.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 items-stretch gap-gutter-md md:grid-cols-2">
        {/* Quick Upload */}
        <section
          aria-label="Quick upload"
          className="flex min-w-0 [&>section]:h-full [&>section>div]:h-full"
        >
          <UploadForm variant="compact" />
        </section>

        {/* YouTube Import */}
        <section aria-label="Import from YouTube" className="flex min-w-0">
          <YouTubeUrlForm />
        </section>
      </div>

      {/* Recent Videos Section */}
      <section
        aria-labelledby="recent-videos-heading"
        className="space-y-gutter-md"
      >
        <div className="flex items-center justify-between gap-gutter-md">
          <h2
            id="recent-videos-heading"
            className="font-heading text-headline-md text-text"
          >
            Recent Videos
          </h2>
          <Link
            href="/posts"
            className="group inline-flex min-h-touch-target items-center gap-gutter-xs rounded-control px-gutter-sm text-label-lg text-accent transition-colors duration-state ease-state hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span>View library</span>
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        </div>

        {workspaceError ? (
          <div
            role="alert"
            className="flex items-start gap-gutter-sm rounded-card border border-error bg-error-container p-gutter-md text-body-md text-on-error-container sm:p-gutter-lg"
          >
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <p>
              Your recent videos are temporarily unavailable. Please try again
              later.
            </p>
          </div>
        ) : workspaceItems.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-1 p-gutter-lg text-center shadow-e1 sm:p-gutter-xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent-subtle text-on-accent-subtle">
              <FileVideo aria-hidden="true" className="h-6 w-6" />
            </div>
            <h3 className="mt-gutter-md font-heading text-title-md text-text">
              No videos yet
            </h3>
            <p className="mx-auto mt-gutter-xs max-w-sm text-body-md text-text-secondary">
              Upload your first video to create a transcript and summary.
            </p>
            <Button asChild className="mt-gutter-md min-h-touch-target">
              <Link href="/upload">Upload your first video</Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-card border border-border bg-surface-1 shadow-e1">
            <div
              aria-hidden="true"
              className="hidden items-center gap-gutter-md border-b border-divider bg-surface-2 px-gutter-lg py-gutter-md text-label-md text-text-secondary uppercase tracking-wider lg:flex"
            >
              <span className="min-w-0 flex-1">Video Name</span>
              <span className="w-32 shrink-0">Upload Date</span>
              <span className="w-32 shrink-0 text-center">Status</span>
              <span className="w-24 shrink-0 text-right">Action</span>
            </div>
            <ul className="divide-y divide-divider">
              {workspaceItems.map((item) => {
                const statusLabel =
                  statusLabels[item.status] ?? "Unknown status";
                const StatusIcon = getStatusIcon(item.status);
                const isValidPostId =
                  typeof item.post_id === "string" &&
                  postIdPattern.test(item.post_id);
                const resultHref =
                  item.status === "completed" && isValidPostId && item.post_id
                    ? `/posts/${item.post_id}`
                    : item.status === "transcribed" ||
                        (item.status === "failed" &&
                          Boolean(item.transcript)) ||
                        (item.status === "completed" &&
                          Boolean(item.transcript))
                      ? `/videos/${item.id}`
                      : null;
                const isCompleted =
                  item.status === "completed" || item.status === "transcribed";
                const isProcessing =
                  item.status === "processing" || item.status === "uploaded";
                const isYouTubeItem =
                  Boolean(item.youtube_video_id) ||
                  Boolean(parseYouTubeUrl(item.file_url ?? "")?.videoId);

                const renderStatusTile = (sizeClass: string) => (
                  <div
                    aria-hidden="true"
                    className={`flex ${sizeClass} shrink-0 items-center justify-center ${getStatusTileClasses(item.status)}`}
                  >
                    {isCompleted ? (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    ) : isProcessing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <StatusIcon className="h-4 w-4" />
                    )}
                  </div>
                );

                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-gutter-md px-gutter-md py-gutter-md transition-colors duration-state ease-state hover:bg-surface-2 focus-within:bg-surface-2 sm:px-gutter-lg lg:flex-row lg:items-center"
                  >
                    {/* Video Name with status icon tile */}
                    <div className="flex min-w-0 flex-1 items-center gap-gutter-md">
                      {isYouTubeItem ? (
                        <VideoThumbnail
                          youtubeVideoId={item.youtube_video_id}
                          fileUrl={item.file_url}
                          alt=""
                          className="h-9 w-16 shrink-0 rounded-control object-cover"
                          fallback={renderStatusTile(
                            "h-9 w-16 rounded-control",
                          )}
                        />
                      ) : (
                        renderStatusTile("h-10 w-10 rounded-control")
                      )}
                      <span
                        className="truncate text-body-md font-semibold text-text"
                        title={item.file_name}
                      >
                        {item.file_name}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-gutter-md lg:flex-nowrap">
                      {/* Upload Date */}
                      <div className="font-mono text-mono-sm tabular-nums text-text-secondary lg:w-32 lg:shrink-0">
                        <span className="mr-2 font-semibold lg:sr-only">
                          Uploaded:
                        </span>
                        {new Date(item.created_at).toLocaleDateString()}
                      </div>

                      {/* Status Badge */}
                      <div className="flex lg:w-32 lg:shrink-0 lg:justify-center">
                        <Badge
                          variant="outline"
                          className={`w-fit ${getStatusClasses(item.status)}`}
                        >
                          <StatusIcon aria-hidden="true" />
                          {statusLabel}
                        </Badge>
                      </div>

                      {/* Action */}
                      <div className="flex lg:w-24 lg:shrink-0 lg:justify-end">
                        {resultHref ? (
                          <Button
                            asChild
                            size="sm"
                            variant="secondary"
                            className="min-h-touch-target"
                          >
                            <Link
                              href={resultHref}
                              aria-label={`Open ${item.file_name}`}
                            >
                              Open
                            </Link>
                          </Button>
                        ) : (
                          <button
                            disabled
                            type="button"
                            aria-label={
                              item.status === "failed"
                                ? `Failed: ${item.file_name}`
                                : `Waiting for ${item.file_name}`
                            }
                            className="min-h-touch-target cursor-not-allowed rounded-control border border-border bg-surface-1 px-gutter-md text-label-sm text-text-muted disabled:opacity-50"
                          >
                            {item.status === "failed" ? "Failed" : "Wait"}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Workspace Summary */}
      <section
        aria-labelledby="workspace-summary-heading"
        className="rounded-card border border-border bg-surface-1 p-gutter-md shadow-e1 sm:p-gutter-lg"
      >
        <div className="flex flex-col gap-gutter-sm border-b border-divider pb-gutter-md sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2
              id="workspace-summary-heading"
              className="font-heading text-label-md text-text-secondary uppercase tracking-wider"
            >
              Workspace Summary
            </h2>
            <p className="mt-gutter-xs text-body-sm text-text-secondary">
              {workspaceError
                ? "Summary is temporarily unavailable."
                : "Based on your 5 most recent items."}
            </p>
          </div>
          <span
            className={`inline-flex w-fit shrink-0 items-center gap-gutter-xs rounded-chip border px-gutter-sm py-gutter-xs text-label-sm ${
              workspaceError
                ? "border-error bg-error-container text-on-error-container"
                : "border-border bg-surface-2 text-text-secondary"
            }`}
          >
            {workspaceError ? (
              <AlertTriangle aria-hidden="true" className="h-3 w-3" />
            ) : (
              <Info aria-hidden="true" className="h-3 w-3" />
            )}
            {workspaceError ? "Unavailable" : "Latest 5"}
          </span>
        </div>

        <div className="grid gap-gutter-md pt-gutter-md sm:grid-cols-2">
          <div className="rounded-card border border-border bg-surface-2 p-gutter-md">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-body-md font-semibold text-text">
                Recent uploads
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  workspaceError ? "text-text-secondary" : "text-accent"
                }`}
              >
                {workspaceError ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Unavailable</span>
                  </>
                ) : (
                  workspaceItems.length
                )}
              </span>
            </div>
            <p className="mt-gutter-xs text-body-sm text-text-secondary">
              Files shown in this view
            </p>
          </div>

          <div className="rounded-card border border-border bg-surface-2 p-gutter-md">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-body-md font-semibold text-text">
                Transcripts ready
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  workspaceError ? "text-text-secondary" : "text-accent"
                }`}
              >
                {workspaceError ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">Unavailable</span>
                  </>
                ) : (
                  readyCount
                )}
              </span>
            </div>
            <p className="mt-gutter-xs text-body-sm text-text-secondary">
              Available for review and export
            </p>
          </div>
        </div>

        <div className="mt-gutter-md flex items-center gap-gutter-xs border-t border-divider pt-gutter-md text-body-sm text-text-secondary">
          <Info
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-accent"
          />
          <span>Fast AI transcription powered by Groq</span>
        </div>
      </section>
    </div>
  );
}
