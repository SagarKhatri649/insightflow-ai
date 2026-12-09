import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getVideoThumbnailCandidates } from "../lib/video-thumbnail";

const VIDEO_ID = "dQw4w9WgXcQ";
const MAXRES_URL = `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`;
const HQ_URL = `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`;

describe("getVideoThumbnailCandidates", () => {
  it("puts a valid stored thumbnail first", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        storedThumbnailUrl: "https://cdn.example.com/thumb.jpg",
        youtubeVideoId: VIDEO_ID,
      }),
      ["https://cdn.example.com/thumb.jpg", MAXRES_URL, HQ_URL],
    );
  });

  it("returns maxres then hq for a valid YouTube ID", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({ youtubeVideoId: VIDEO_ID }),
      [MAXRES_URL, HQ_URL],
    );
  });

  it("recovers the ID from a legacy canonical YouTube URL", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        fileUrl: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
      }),
      [MAXRES_URL, HQ_URL],
    );
  });

  it("prefers a valid ID over the file URL", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        youtubeVideoId: VIDEO_ID,
        fileUrl: "https://www.youtube.com/watch?v=abcdefghijk",
      }),
      [MAXRES_URL, HQ_URL],
    );
  });

  it("falls back to the file URL when the supplied ID is invalid", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        youtubeVideoId: "too-short",
        fileUrl: `https://www.youtube.com/watch?v=${VIDEO_ID}`,
      }),
      [MAXRES_URL, HQ_URL],
    );
  });

  it("does not generate URLs from an invalid supplied ID", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({ youtubeVideoId: "too-short" }),
      [],
    );
    assert.deepEqual(
      getVideoThumbnailCandidates({
        youtubeVideoId: `${VIDEO_ID}&v=abcdefghijk`,
      }),
      [],
    );
  });

  it("does not accept padded IDs", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({ youtubeVideoId: ` ${VIDEO_ID}` }),
      [],
    );
  });

  it("returns no candidates for a non-YouTube local upload URL", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        fileUrl: "https://utfs.io/f/abc123",
      }),
      [],
    );
  });

  it("returns an empty array for missing input", () => {
    assert.deepEqual(getVideoThumbnailCandidates({}), []);
    assert.deepEqual(
      getVideoThumbnailCandidates({
        youtubeVideoId: null,
        fileUrl: null,
        storedThumbnailUrl: null,
      }),
      [],
    );
  });

  it("deduplicates a stored URL that matches a derived candidate", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        storedThumbnailUrl: MAXRES_URL,
        youtubeVideoId: VIDEO_ID,
      }),
      [MAXRES_URL, HQ_URL],
    );
  });

  it("ignores invalid stored thumbnail URLs", () => {
    assert.deepEqual(
      getVideoThumbnailCandidates({
        storedThumbnailUrl: "javascript:alert(1)",
      }),
      [],
    );
    assert.deepEqual(
      getVideoThumbnailCandidates({ storedThumbnailUrl: "not-a-url" }),
      [],
    );
  });
});
