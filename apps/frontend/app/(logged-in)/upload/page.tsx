import UploadForm from "@/components/upload/upload-form";
import YouTubeUrlForm from "@/components/upload/youtube-url-form";

export default function UploadPage() {
  return (
    <section id="upload-hero" className="w-full bg-white">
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
              <div className="w-full border-t border-[#dee1e6]" />
              <span className="bg-white px-3 text-xs font-medium text-[#5f6368]">
                or
              </span>
              <div className="w-full border-t border-[#dee1e6]" />
            </div>
          </>
        }
      />
    </section>
  );
}
