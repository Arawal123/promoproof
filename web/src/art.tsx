export function Product({ sku }: { sku: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 60 60" width="50" height="50">
      <ellipse cx="31" cy="49" rx="20" ry="3" fill="#29221b" opacity=".09" />
      {sku === "MANGO" || sku === "MINI" ? (
        <g transform={sku === "MINI" ? "translate(7 10) scale(.8)" : ""}>
          <defs>
            <linearGradient id={"fruit" + sku} x1="0" y1=".75" x2=".9" y2=".25">
              <stop stopColor="#ec7810" />
              <stop offset=".55" stopColor="#ffb926" />
              <stop offset=".84" stopColor="#ffd34e" />
              <stop offset="1" stopColor="#a6b433" />
            </linearGradient>
          </defs>
          <path
            fill={"url(#fruit" + sku + ")"}
            d="M8 41C18 34 11 18 29 15Q48 10 49 29C51 46 29 54 13 48Q4 45 8 41"
          />
          <path
            fill="#477738"
            d="M36 15Q22 0 11 11Q18 20 36 15M36 15Q44 2 54 8Q51 19 36 15"
          />
          <path
            d="M36 18Q36 10 31 6"
            fill="none"
            stroke="#5c4820"
            strokeWidth="2"
          />
          <path
            fill="none"
            stroke="#ffe68d"
            strokeWidth="3"
            strokeLinecap="round"
            d="M24 24Q27 20 32 20"
          />
        </g>
      ) : sku === "BAG" ? (
        <g>
          <path
            d="M18 23V14C18 3 31 3 31 14V23M28 25V15C28 3 40 3 40 15V25"
            stroke="#aa7638"
            strokeWidth="2"
            fill="none"
          />
          <path fill="#c08c56" d="M12 18L40 14 48 20 48 48 20 52 11 45Z" />
          <path fill="#e1b378" d="M20 23L48 20V48L20 52Z" />
          <path fill="#fcd698" d="M12 18L40 14 48 20 20 23Z" />
          <path
            d="M28 25V15C28 3 40 3 40 15V24"
            fill="none"
            stroke="#ab753f"
            strokeWidth="2"
          />
        </g>
      ) : sku === "SOAP" ? (
        <g transform="rotate(-18 30 30)">
          <rect x="7" y="20" width="45" height="26" rx="8" fill="#629b77" />
          <rect x="7" y="16" width="45" height="24" rx="8" fill="#a2d5a4" />
          <rect x="19" y="16" width="21" height="30" fill="#f9f8df" />
          <path fill="#43815b" d="M24 33Q20 24 36 22Q36 34 24 33" />
          <path stroke="#fafee4" d="M23 34L32 27" />
        </g>
      ) : (
        <g>
          <rect
            x="17"
            y="12"
            width="26"
            height="38"
            rx="6"
            fill={
              sku === "WASH"
                ? "#66b6c2"
                : sku === "BALM"
                  ? "#da815b"
                  : "#9e9bb4"
            }
          />
          <rect x="21" y="6" width="18" height="9" rx="2" fill="#353732" />
          <path stroke="#fff" strokeWidth="4" d="M20 28H40M20 35H35" />
        </g>
      )}
    </svg>
  );
}
