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
          backgroundColor: "#EAEFF5",
          backgroundImage:
            "radial-gradient(circle at 28% 22%, rgba(20, 71, 230, 0.18), transparent 62%), radial-gradient(circle at 78% 82%, rgba(2, 132, 199, 0.16), transparent 55%)",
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
            backgroundColor: "#FFFFFF",
            border: "2px solid rgba(20, 71, 230, 0.35)",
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
              fill="rgba(20, 71, 230, 0.14)"
              stroke="#1447E6"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M9 12.2L11.1 14.3L15.4 10"
              stroke="#1447E6"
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
