import { Play } from "lucide-react";
import { redirect } from "next/navigation";
import { currentUser } from "@clerk/nextjs/server";
import ContentEditor from "@/components/content/content-editor";
import VideoThumbnail from "@/components/videos/video-thumbnail";
import getDbConnection from "@/lib/db";
import { parseYouTubeUrl } from "@/lib/youtube";

type RelatedWorkspaceItem = {
  file_url: string | null;
  youtube_video_id: string | null;
  file_type: string | null;
};

export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const user = await currentUser();
  if (!user) {
    redirect("/sign-in");
    return null;
  }

  const sql = await getDbConnection();
  const posts = await sql`
    SELECT * FROM posts
    WHERE user_id = ${user.id} AND id = ${id}
  `;

  if (!posts?.length) {
    return (
      <div className="text-center text-white mt-28">
        <p>No post found.</p>
      </div>
    );
  }

  // Cast to the shape ContentEditor expects
  const post = posts[0] as { id: string; title: string; content: string };

  let relatedWorkspaceItem: RelatedWorkspaceItem | null = null;
  try {
    const [workspaceItem] = await sql`
      SELECT file_url, youtube_video_id, file_type
      FROM workspace_items
      WHERE post_id = ${id} AND user_id = ${user.id}
      ORDER BY updated_at DESC, created_at DESC, id DESC
      LIMIT 1
    `;
    relatedWorkspaceItem =
      (workspaceItem as RelatedWorkspaceItem | undefined) ?? null;
  } catch (error) {
    console.error("Failed to load post thumbnail workspace item:", error);
  }

  const isYouTubeItem =
    relatedWorkspaceItem !== null &&
    (relatedWorkspaceItem.file_type === "video/youtube" ||
      Boolean(relatedWorkspaceItem.youtube_video_id?.trim()) ||
      Boolean(parseYouTubeUrl(relatedWorkspaceItem.file_url ?? "")?.videoId));

  return (
    <div className="mx-auto w-full max-w-screen-xl px-2.5 lg:px-0 mb-12 mt-28">
      {isYouTubeItem && relatedWorkspaceItem && (
        <div className="mx-auto max-w-4xl px-4 pt-6">
          <div className="overflow-hidden rounded-2xl border border-border bg-[rgba(255,255,255,0.03)] shadow-lg backdrop-blur-md">
            <VideoThumbnail
              youtubeVideoId={relatedWorkspaceItem.youtube_video_id}
              fileUrl={relatedWorkspaceItem.file_url}
              alt=""
              className="aspect-video w-full object-cover"
              fallback={
                <div
                  aria-hidden="true"
                  className="flex aspect-video w-full items-center justify-center bg-[rgba(255,255,255,0.03)] text-teal-400"
                >
                  <Play className="h-10 w-10" />
                </div>
              }
            />
          </div>
        </div>
      )}
      <ContentEditor post={post} />
    </div>
  );
}
