import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Rehearsal — practice the conversation before it matters";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        height: "100%",
        width: "100%",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#1B1F1D",
        color: "#F1EDE4",
        padding: 80,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 24,
          letterSpacing: 4,
          color: "#B9B4A8",
        }}
      >
        BEFORE YOU&apos;RE ON STAGE FOR REAL
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ fontSize: 112, fontStyle: "italic", lineHeight: 1 }}>
          Rehearsal
        </div>
        <div
          style={{
            display: "flex",
            maxWidth: 900,
            fontSize: 38,
            lineHeight: 1.35,
            color: "#B9B4A8",
          }}
        >
          Practice interviews, negotiations, and difficult conversations with AI
          personas.
        </div>
      </div>
      <div
        style={{
          display: "flex",
          gap: 18,
          fontSize: 26,
          color: "#C9A227",
        }}
      >
        <span>5 scenarios</span>
        <span>·</span>
        <span>Resume-aware interviews</span>
        <span>·</span>
        <span>Instant feedback</span>
      </div>
    </div>,
    { ...size },
  );
}
