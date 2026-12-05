import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#09090B",
          backgroundImage:
            "radial-gradient(circle at 28% 22%, rgba(139, 92, 246, 0.45), transparent 62%), radial-gradient(circle at 78% 82%, rgba(16, 185, 129, 0.2), transparent 55%)",
          borderRadius: "40px",
        }}
      >
        <div
          style={{
            width: "136px",
            height: "136px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "32px",
            backgroundColor: "#121217",
            border: "2px solid rgba(139, 92, 246, 0.55)",
          }}
        >
          <svg
            width="84"
            height="84"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M12 2.5L4.5 5.8V11.4C4.5 16.35 7.7 20.92 12 22.2C16.3 20.92 19.5 16.35 19.5 11.4V5.8L12 2.5Z"
              fill="rgba(139, 92, 246, 0.28)"
              stroke="#A78BFA"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M9 12.2L11.1 14.3L15.4 10"
              stroke="#FAFAFA"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
