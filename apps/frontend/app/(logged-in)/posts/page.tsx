import { currentUser } from "@clerk/nextjs/server";
import {
  AlertTriangle,
  ChevronDown,
  Clock3,
  FileVideo,
  Loader2,
  Play,
  Search,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import VideoThumbnail from "@/components/videos/video-thumbnail";
import getDbConnection from "@/lib/db";

type WorkspaceItem = {
  id: string;
  file_name: string;
  file_type: string | null;
  file_size: number | string | null;
  status: string;
  error_message: string | null;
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
    return "border-transparent bg-success-container text-on-success-container";
  }

  if (status === "failed") {
    return "border-transparent bg-error-container text-on-error-container";
  }

  if (status === "processing" || status === "uploaded") {
    return "border-transparent bg-surface-2 text-accent";
  }

  return "border-transparent bg-surface-1 text-text-secondary";
}

export default async function VideoLibraryPage(props: {
  searchParams?: Promise<{ q?: string; status?: string; sort?: string }>;
}) {
  const user = await currentUser();

  if (!user) {
    redirect("/sign-in");
  }

  const rawSearchParams = props.searchParams
    ? await props.searchParams
    : undefined;
  const rawSearchQuery = rawSearchParams?.q?.trim() ?? "";
  const searchQuery = rawSearchQuery.toLowerCase();
  const statusFilter = rawSearchParams?.status?.toLowerCase() ?? "all";
  const sortOrder = rawSearchParams?.sort?.toLowerCase() ?? "newest";

  let workspaceItems: WorkspaceItem[] = [];
  let workspaceError = false;

  try {
    const sql = await getDbConnection();
    workspaceItems = (await sql`
      SELECT id, file_name, file_type, file_size, status, error_message, post_id, transcript, created_at, file_url, youtube_video_id
      FROM workspace_items
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC
    `) as WorkspaceItem[];
  } catch (error) {
    console.error("Failed to load video library workspace items:", error);
    workspaceError = true;
  }

  // Filter and sort items based on search parameters
  let filteredItems = [...workspaceItems];

  if (searchQuery) {
    filteredItems = filteredItems.filter((item) =>
      item.file_name.toLowerCase().includes(searchQuery),
    );
  }

  if (statusFilter === "completed") {
    filteredItems = filteredItems.filter(
      (item) => item.status === "completed" || item.status === "transcribed",
    );
  } else if (statusFilter === "processing") {
    filteredItems = filteredItems.filter(
      (item) => item.status === "processing" || item.status === "uploaded",
    );
  } else if (statusFilter === "failed") {
    filteredItems = filteredItems.filter((item) => item.status === "failed");
  }

  if (sortOrder === "oldest") {
    filteredItems.sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
  } else {
    filteredItems.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  const isFilteringActive =
    Boolean(searchQuery) || statusFilter !== "all" || sortOrder !== "newest";

  return (
    <div className="mx-auto w-full max-w-6xl px-page-margin py-gutter-lg lg:py-gutter-xl">
      {/* Header Section */}
      <header className="max-w-2xl">
        <h1 className="font-heading text-headline-lg text-text">
          Video Library
        </h1>
        <p className="mt-gutter-xs text-body-md text-text-secondary">
          Browse, search, and manage all your uploaded videos, transcripts, and
          insights.
        </p>
      </header>

      {/* Search and Filter Controls Toolbar */}
      <section className="mt-gutter-lg">
        <form
          role="search"
          method="GET"
          action="/posts"
          className="flex flex-col gap-gutter-sm lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="relative w-full lg:flex-1">
            <label htmlFor="video-search" className="sr-only">
              Search videos
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-gutter-md top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            />
            <Input
              id="video-search"
              type="text"
              name="q"
              defaultValue={rawSearchQuery}
              placeholder="Search your videos..."
              className="h-touch-target pl-10 pr-gutter-md lg:h-control"
            />
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm lg:flex-nowrap">
            <div className="relative">
              <label htmlFor="status-filter" className="sr-only">
                Filter by status
              </label>
              <select
                id="status-filter"
                name="status"
                defaultValue={statusFilter}
                className="h-touch-target cursor-pointer appearance-none rounded-control border border-border-strong bg-surface-1 py-gutter-xs pl-gutter-md pr-gutter-xl text-body-md text-text transition-colors duration-state ease-state focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:h-control"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="processing">Processing</option>
                <option value="failed">Failed</option>
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-gutter-sm top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              />
            </div>

            <div className="relative">
              <label htmlFor="sort-order" className="sr-only">
                Sort videos
              </label>
              <select
                id="sort-order"
                name="sort"
                defaultValue={sortOrder}
                className="h-touch-target cursor-pointer appearance-none rounded-control border border-border-strong bg-surface-1 py-gutter-xs pl-gutter-md pr-gutter-xl text-body-md text-text transition-colors duration-state ease-state focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus lg:h-control"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-gutter-sm top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              />
            </div>

            <Button
              type="submit"
              variant="outline"
              className="h-touch-target lg:h-control"
            >
              Filter
            </Button>

            {isFilteringActive && (
              <Button
                asChild
                variant="ghost"
                className="h-touch-target px-gutter-sm lg:h-control"
              >
                <Link href="/posts">Reset</Link>
              </Button>
            )}
          </div>
        </form>
      </section>

      {/* Main Content Area */}
      <section className="mt-gutter-lg">
        {workspaceError ? (
          <div
            role="alert"
            className="flex items-start gap-gutter-sm rounded-card border border-error bg-error-container p-gutter-md text-body-md text-on-error-container shadow-e1 sm:p-gutter-lg"
          >
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <div>
              <h2 className="font-heading text-title-md font-semibold text-on-error-container">
                Unable to load your video library
              </h2>
              <p className="mt-gutter-xs text-body-md text-on-error-container">
                Your video library is temporarily unavailable. Please try again
                later.
              </p>
              <Link
                href="/posts"
                className="mt-gutter-md inline-flex min-h-touch-target items-center rounded-control text-label-lg font-semibold text-on-error-container underline underline-offset-4 transition-colors duration-state ease-state focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Try again
              </Link>
            </div>
          </div>
        ) : workspaceItems.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-1 p-gutter-xl text-center shadow-e1 sm:p-gutter-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-accent">
              <FileVideo aria-hidden="true" className="h-6 w-6 text-accent" />
            </div>
            <h2 className="mt-gutter-md font-heading text-title-md font-semibold text-text">
              No videos in your library yet
            </h2>
            <p className="mx-auto mt-gutter-xs max-w-sm text-body-md text-text-secondary">
              Upload your first video or audio file to start generating
              transcripts and summaries.
            </p>
            <Button asChild className="mt-gutter-md min-h-touch-target">
              <Link href="/upload">Upload your first video</Link>
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-1 p-gutter-xl text-center shadow-e1 sm:p-gutter-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-accent">
              <Search aria-hidden="true" className="h-6 w-6 text-accent" />
            </div>
            <h2 className="mt-gutter-md font-heading text-title-md font-semibold text-text">
              No videos matched your filter
            </h2>
            <p className="mx-auto mt-gutter-xs max-w-sm text-body-md text-text-secondary">
              Try adjusting your search terms or clearing your status filter.
            </p>
            <Button
              asChild
              variant="outline"
              className="mt-gutter-md min-h-touch-target"
            >
              <Link href="/posts">Reset filters</Link>
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const statusLabel = statusLabels[item.status] ?? "Unknown status";
              const isValidPostId =
                typeof item.post_id === "string" &&
                postIdPattern.test(item.post_id);

              // Determine workspace navigation target
              const resultHref =
                item.status === "completed" && isValidPostId && item.post_id
                  ? `/posts/${item.post_id}`
                  : item.status === "transcribed" || Boolean(item.transcript)
                    ? `/videos/${item.id}`
                    : null;

              const isCompleted =
                item.status === "completed" || item.status === "transcribed";
              const isProcessing =
                item.status === "processing" || item.status === "uploaded";
              const isFailed = item.status === "failed";

              const fileSize = formatFileSize(item.file_size);
              const fileType = formatFileType(item.file_type, item.file_name);
              const uploadDate = new Date(item.created_at).toLocaleDateString();
              const metaParts = [uploadDate, fileType, fileSize].filter(
                Boolean,
              );
              const isYouTubeItem =
                item.file_type === "video/youtube" ||
                Boolean(item.youtube_video_id);

              const mediaPlaceholder = (
                <div
                  aria-hidden="true"
                  className="flex h-full w-full items-center justify-center bg-surface-sunken text-text-muted"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-control border border-border bg-surface-2">
                    {isCompleted ? (
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    ) : isProcessing ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : isFailed ? (
                      <AlertTriangle className="h-5 w-5" />
                    ) : (
                      <Clock3 className="h-5 w-5" />
                    )}
                  </div>
                </div>
              );

              return (
                <li
                  key={item.id}
                  className="flex min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface-1 shadow-e1"
                >
                  <div className="aspect-video shrink-0 overflow-hidden border-b border-divider bg-surface-sunken">
                    {isYouTubeItem ? (
                      <VideoThumbnail
                        youtubeVideoId={item.youtube_video_id}
                        fileUrl={item.file_url}
                        alt=""
                        className="h-full w-full object-cover"
                        fallback={mediaPlaceholder}
                      />
                    ) : (
                      mediaPlaceholder
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-gutter-md p-gutter-md">
                    {/* Title, Metadata, and Error Description */}
                    <div className="min-w-0 flex-1">
                      <span
                        className="block truncate font-heading text-title-md font-semibold text-text"
                        title={item.file_name}
                      >
                        {item.file_name}
                      </span>

                      <p className="mt-gutter-xs text-body-sm text-text-muted">
                        {metaParts.join(" • ")}
                      </p>

                      {isFailed && item.error_message && (
                        <p className="mt-gutter-sm break-words text-body-sm font-medium text-error">
                          {item.error_message}
                        </p>
                      )}
                    </div>

                    {/* Status Badge & Action Controls */}
                    <div className="flex flex-col gap-gutter-sm">
                      <div>
                        <Badge
                          variant="outline"
                          className={`w-fit ${getStatusClasses(item.status)}`}
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                          />
                          {statusLabel}
                        </Badge>
                      </div>

                      <div>
                        {resultHref ? (
                          <Button
                            asChild
                            size="sm"
                            variant="secondary"
                            className="min-h-touch-target w-full"
                          >
                            <Link
                              href={resultHref}
                              aria-label={`Open workspace for ${item.file_name}`}
                            >
                              Open Workspace
                            </Link>
                          </Button>
                        ) : isProcessing ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled
                            className="min-h-touch-target w-full"
                          >
                            Wait
                          </Button>
                        ) : isFailed ? (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="min-h-touch-target w-full"
                          >
                            <Link href="/upload">Upload again</Link>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled
                            className="min-h-touch-target w-full"
                          >
                            Not ready
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Summary Footer Bar */}
      {!workspaceError && workspaceItems.length > 0 && (
        <div className="mt-gutter-lg border-t border-divider pt-gutter-md text-body-sm text-text-secondary">
          <p>
            Showing {filteredItems.length} of {workspaceItems.length}{" "}
            {workspaceItems.length === 1 ? "video" : "videos"}
          </p>
        </div>
      )}
    </div>
  );
}
