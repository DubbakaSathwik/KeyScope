import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "out/**", "next-env.d.ts", "src/lib/api-types.ts"] },
  ...next,
  ...typescript,
  { rules: { "no-console": "error", "@next/next/no-img-element": "off" } },
];

export default config;
