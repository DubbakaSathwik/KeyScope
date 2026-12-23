/* Pretends to be Gemini and NVIDIA, for tests only. The model name decides the reply. */
import { createServer } from "node:http";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIKMb3RD77SAA6VEEAoFAIBAIBAKBQCAQfA8G320AeXC6efoAAAAASUVORK5CYII=";
const TONE = Buffer.alloc(48_000);
for (let i = 0; i < 24_000; i++) TONE.writeInt16LE(Math.round(6000 * Math.sin(i / 9)), i * 2);
const MODELS = ["gemini-demo", "gemini-demo-tts", "gemini-demo-image"];
export const calls = [];

const answer = (parts, finishReason = "STOP") => ({
  candidates: [{ content: { parts }, finishReason }],
});

function reply(path, headers, body) {
  if (path === "/calls") return [200, calls];
  const key = headers["x-goog-api-key"] ?? headers.authorization ?? "";
  calls.push({ path, body });
  if (key.includes("bad")) return [403, {}];
  if (path.startsWith("/nvidia/chat/completions")) {
    const system = body.messages.find((message) => message.role === "system")?.content ?? "";
    let content = "Hello from the NVIDIA stand-in.";
    if (system.includes("fair judge"))
      content = '{"accuracy": 8, "clarity": 9, "instructions": 8, "comment": "Short and correct."}';
    else if (system) content = "Check the provider's pricing page.";
    if (JSON.stringify(body.messages).includes("image_url") && body.model.includes("textonly"))
      return [400, {}];
    return [200, { choices: [{ message: { content }, finish_reason: "stop" }] }];
  }
  if (path.startsWith("/nvidia/image/"))
    return [200, { artifacts: [{ base64: PNG, finishReason: "SUCCESS" }] }];
  if (path.startsWith("/gemini/models?"))
    return [
      200,
      {
        models: MODELS.map((name) => ({
          name: `models/${name}`,
          supportedGenerationMethods: ["generateContent"],
        })),
      },
    ];
  if (path.includes("missing")) return [404, { error: { message: "not found" } }];
  if (path.endsWith(":generateContent")) {
    const config = body.generationConfig ?? {};
    const text = body.contents[0].parts.map((part) => part.text ?? "").join(" ");
    if (text.includes("quota")) return [429, { error: { message: "limit: 20" } }];
    if (config.responseModalities) {
      if (path.includes("paid")) return [429, { error: { message: "limit: 0" } }];
      if (config.speechConfig) {
        const data = TONE.toString("base64");
        return [
          200,
          answer([{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data } }]),
        ];
      }
      return [200, answer([{ inlineData: { mimeType: "image/png", data: PNG } }])];
    }
    if (text.includes("long"))
      return [200, answer([{ text: "A line of the answer.\n".repeat(200) }])];
    const seen = body.contents[0].parts.find((part) => part.inlineData)?.inlineData.mimeType;
    return [
      200,
      answer([
        {
          text: seen?.startsWith("audio/")
            ? "The recording is a steady tone."
            : seen
              ? "A paper boat floating on calm water."
              : "I am gemini-demo. A rate limit is the most requests a service accepts in a set period.",
        },
      ]),
    ];
  }
  return [200, { displayName: "Gemini Demo", supportedGenerationMethods: ["generateContent"] }];
}

createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    const text = Buffer.concat(chunks).toString();
    const [status, data] = reply(request.url, request.headers, text ? JSON.parse(text) : {});
    const wait = request.url.includes("slow") ? 4000 : 150;
    setTimeout(() => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(data));
    }, wait);
  });
}).listen(Number(process.env.STAND_IN_PORT ?? 9009), "127.0.0.1");
