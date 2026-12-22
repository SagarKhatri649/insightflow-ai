import UploadForm from "@/components/upload/upload-form";
import YouTubeUrlForm from "@/components/upload/youtube-url-form";

export default function UploadPage() {
  return (
    <section id="upload-hero" className="w-full bg-canvas">
      <UploadForm
        cardHeader={
          <>
            <section
              id="upload-youtube"
              aria-label="Import from YouTube"
              className="w-full"
            >
              <YouTubeUrlForm variant="bare" />
            </section>

            <div
              role="separator"
              aria-label="or"
              className="relative my-6 flex items-center justify-center"
            >
              <div className="w-full border-t border-divider" />
              <span className="bg-surface-1 px-3 text-xs font-medium text-text-muted">
                or
              </span>
              <div className="w-full border-t border-divider" />
            </div>
          </>
        }
      />
    </section>
  );
}
