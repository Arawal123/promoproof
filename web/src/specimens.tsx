import { useId } from "react";
import { Product } from "./art";
export function Specimen({ sku }: { sku: string }) {
  const id = useId(),
    fill = (k: string) => "url(#" + id + k + ")";
  const stops = (colors: string[]) =>
    colors.map((c, i) => (
      <stop key={i} offset={i / (colors.length - 1)} stopColor={c} />
    ));
  if (!["MANGO", "MINI", "SOAP", "BAG"].includes(sku))
    return <Product sku={sku} />;
  return (
    <svg viewBox="0 0 220 220" aria-hidden="true" className="specimen">
      <defs>
        <filter id={id + "blur"} x="-50%" y="-100%" width="200%" height="300%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id={id + "grain"} colorInterpolationFilters="sRGB">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".68"
            numOctaves="3"
            stitchTiles="stitch"
            result="noise"
          />
          <feColorMatrix in="noise" type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncA type="linear" slope=".32" />
          </feComponentTransfer>
          <feComposite in2="SourceGraphic" operator="in" />
          <feBlend in2="SourceGraphic" mode="soft-light" />
        </filter>
        <radialGradient id={id + "mango"} cx=".37" cy=".25" r=".8">
          {stops([
            "#ffe497",
            "#ffcc38",
            "#ffb200",
            "#f88a04",
            "#db500c",
            "#aa3d0c",
          ])}
        </radialGradient>
        <radialGradient id={id + "pink"} cx=".99" cy=".43" r=".63">
          <stop stopColor="#e02e11" />
          <stop offset="1" stopColor="#ef4220" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "leaf"} x2=".35" y2="1">
          {stops(["#243913", "#48691c", "#84a225", "#465b1f"])}
        </linearGradient>
        <linearGradient id={id + "green"} x1="0" x2=".3" y2="1">
          {stops(["#dcf1cb", "#a7cca1", "#6c9e7a", "#44785c"])}
        </linearGradient>
        <linearGradient id={id + "face"} x2=".95" y2=".45">
          {stops(["#d7e7bc", "#aac999", "#82ae81"])}
        </linearGradient>
        <linearGradient id={id + "paper"} x2=".85" y2=".35">
          {stops(["#fffbea", "#faf7e3", "#efead7", "#e1d9bd"])}
        </linearGradient>
        <linearGradient id={id + "kraft"} x2=".8" y2=".95">
          {stops(["#f3d5a5", "#dbaf78", "#ca965a", "#deb071", "#b7834d"])}
        </linearGradient>
        <linearGradient id={id + "edge"} x2=".9" y2="0">
          {stops(["#c69760", "#976337", "#84532f", "#b78953"])}
        </linearGradient>
        <path
          id={id + "fruit"}
          d="M39 144C51 120 49 89 74 66C100 41 141 44 164 69C193 99 184 147 157 172C122 205 64 201 38 181C27 171 29 163 39 144Z"
        />
        <clipPath id={id + "clip"}>
          <use href={"#" + id + "fruit"} />
        </clipPath>
      </defs>
      <ellipse
        cx="113"
        cy="194"
        rx="70"
        ry="8"
        fill="#522e10"
        opacity=".23"
        filter={fill("blur")}
      />
      <g filter={fill("grain")}>
        {sku === "BAG" ? (
          <g>
            <path
              d="M90 82V45Q88 23 108 19Q130 14 130 43V77"
              fill="none"
              stroke="#a37642"
              strokeWidth="6"
            />
            <path d="M33 67L149 54L185 71L67 91Z" fill="#81522e" />
            <path d="M33 67L70 82L75 201L37 179Z" fill={fill("edge")} />
            <path d="M34 68L55 79L53 159L37 179Z" fill="#d3a26a" />
            <path d="M36 179L53 159L75 201Z" fill="#88522b" />
            <path d="M70 82L185 71L181 184L75 201Z" fill={fill("kraft")} />
            <path
              d="M69 82L185 71"
              stroke="#f3d19e"
              strokeWidth="3"
              strokeDasharray="1 1"
            />
            <path
              d="M73 194L182 179M74 175L182 161M41 80L44 169"
              stroke="#865325"
              opacity=".32"
              fill="none"
            />
            <path
              d="M97 99L97 64C97 26 147 22 148 60L148 91"
              stroke="#865429"
              strokeWidth="7"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M97 99L97 64C97 26 147 22 148 60L148 91"
              stroke="#f3d4a3"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
            <g fill="#634522">
              <path d="M128 149Q104 120 148 112Q148 139 128 149M124 150Q102 149 102 126Q124 130 124 150" />
            </g>
          </g>
        ) : sku === "SOAP" ? (
          <g transform="rotate(-15 110 125)">
            <rect
              x="21"
              y="76"
              width="178"
              height="107"
              rx="31"
              fill={fill("green")}
            />
            <rect
              x="21"
              y="54"
              width="178"
              height="101"
              rx="29"
              fill={fill("face")}
              stroke="#b6d4a4"
              strokeWidth="2"
            />
            <path
              d="M27 90Q25 60 54 60H161"
              fill="none"
              stroke="#eefade"
              strokeWidth="4"
              opacity=".65"
              strokeLinecap="round"
            />
            <path d="M65 54H155V183H65Z" fill={fill("paper")} />
            <path d="M65 155H155V183H65Z" fill="#958565" opacity=".32" />
            <path
              d="M65 152H155M65 58H155M65 146H155"
              stroke="#827c61"
              strokeWidth=".8"
            />
            <g fill="#295533" textAnchor="middle">
              <path d="M109 93Q85 94 90 73Q110 77 109 93M111 93Q108 71 130 68Q133 86 111 93" />
              <text
                x="110"
                y="118"
                fontFamily="Georgia"
                fontSize="23"
                letterSpacing="1"
              >
                NEEM
              </text>
              <text x="110" y="133" fontSize="7" letterSpacing="2">
                PURE SOAP
              </text>
            </g>
          </g>
        ) : (
          <g transform={sku === "MINI" ? "translate(22 39) scale(.8)" : ""}>
            <use href={"#" + id + "fruit"} fill={fill("mango")} />
            <use href={"#" + id + "fruit"} fill={fill("pink")} />
            <g clipPath={fill("clip")}>
              {Array.from({ length: 210 }, (_, i) => (
                <circle
                  key={i}
                  cx={((i * 71.11) % 164) + 29}
                  cy={((i * i * 47.37) % 154) + 45}
                  r={(i % 3) * 0.25 + 0.52}
                  fill={i % 3 ? "#ffedab" : "#b43c06"}
                  opacity=".45"
                />
              ))}
            </g>
            <path
              d="M72 97Q79 76 97 72"
              fill="none"
              stroke="#fff3ac"
              strokeLinecap="round"
              strokeWidth="8"
              opacity=".55"
              filter={fill("blur")}
            />
            <path
              d="M117 54Q117 39 103 26"
              stroke="#664620"
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M112 42C82 7 34 33 14 23Q60 79 112 42M114 43Q154 -9 202 43Q153 31 141 48Q124 58 114 43"
              fill={fill("leaf")}
            />
            <path
              d="M111 42Q65 46 18 26M115 43Q150 18 195 39"
              stroke="#c6c960"
              strokeWidth="1.6"
              fill="none"
            />
          </g>
        )}
      </g>
    </svg>
  );
}
