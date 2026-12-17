import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B1220",
          color: "#F1F5F9",
          padding: "64px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              backgroundColor: "#F5B942",
              color: "#0B1220",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "32px",
              fontWeight: 800,
            }}
          >
            N
          </div>
          <div style={{ fontSize: "36px", fontWeight: 700 }}>Naradmuni.ai</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "58px", fontWeight: 800, lineHeight: 1.15 }}>
            Research any Indian share in seconds
          </div>
          <div style={{ fontSize: "28px", color: "#A9B6CC" }}>
            Charts · Technicals · Fundamentals · News · Backtests · Voice Assistant
          </div>
        </div>

        <div style={{ fontSize: "20px", color: "#A9B6CC" }}>
          Educational research signals for NSE &amp; BSE. Not investment advice.
        </div>
      </div>
    ),
    { ...size }
  );
}
