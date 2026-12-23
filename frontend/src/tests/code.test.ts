import { expect, test } from "vitest";
import { readExample } from "@/lib/code";
import { KEY_MARK, blanksOf, messageOf, modelOf } from "@/lib/curl";

const BEARER = { Authorization: `Bearer ${KEY_MARK}` };
const summary = (code: string) => {
  const example = readExample(code);
  return [example.url, modelOf(example), messageOf(example), blanksOf(example)];
};

test("the Cloudflare example that has no address", () => {
  const example = readExample(`const response = await env.AI.run(
  'black-forest-labs/flux-3.1-image',
  {
    prompt:
      'Ultra-wide shot, soft light',
    aspect_ratio: '21:9',
    resolution: '2k',
  },
)
console.log(response)`);
  expect(example).toEqual({
    method: "POST",
    url: "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run",
    headers: BEARER,
    body: {
      model: "black-forest-labs/flux-3.1-image",
      input: { prompt: "Ultra-wide shot, soft light", aspect_ratio: "21:9", resolution: "2k" },
    },
  });
  expect(blanksOf(example)).toEqual(["CLOUDFLARE_ACCOUNT_ID"]);
  expect(summary(`await env.AI.run("@cf/meta/x", { prompt: "Hi" })`).slice(1)).toEqual([
    "@cf/meta/x",
    "Hi",
    ["CLOUDFLARE_ACCOUNT_ID"],
  ]);
});

test("TypeScript fetch with variables, comments and a template", () => {
  const example = readExample(`import fs from "fs";
interface Reply { ok: boolean }
const accountId: string = "your-account-id"; // from the dashboard
const model = \`big-model\`;
const options: RequestInit = {
  method: "POST",
  headers: { Authorization: \`Bearer \${process.env.API_KEY!}\`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model, temperature: -0.5, stream: true, /* one */ stop: null,
    messages: [{ role: "user" as const, content: "It's " + "me" }],
  }),
  signal: AbortSignal.timeout(5_000),
};
const res = await fetch(\`https://api.example.com/\${accountId}/chat\`, options);
const data = (await res.json()) as Reply;`);
  expect(example).toEqual({
    method: "POST",
    url: "https://api.example.com/${ACCOUNT_ID}/chat",
    headers: { ...BEARER, "Content-Type": "application/json" },
    body: {
      model: "big-model",
      temperature: -0.5,
      stream: false,
      stop: null,
      messages: [{ role: "user", content: "It's me" }],
    },
  });
});

test("Python requests with variables, f-strings and joined text", () => {
  const example = readExample(`import os, requests
API_KEY = os.environ["EXAMPLE_KEY"]
ACCOUNT = "abc"
url = f"https://api.example.com/{ACCOUNT}/run"
payload = {
    "model": "small",  # the cheap one
    "stream": False,
    "input": None,
    "prompt": ("Say "
               "hi {name}"),
}
headers = {"Authorization": f"Bearer {API_KEY}"}
response = requests.post(url, headers=headers, json=payload, timeout=60)
print(response.json()["result"])`);
  expect(example).toEqual({
    method: "POST",
    url: "https://api.example.com/abc/run",
    headers: BEARER,
    body: { model: "small", stream: false, input: null, prompt: "Say hi {name}" },
  });
  const other = summary(`import requests, json
r = requests.request("POST", "https://a.example/x", params={"key": KEY, "v": "1 2"},
  data=json.dumps({"prompt": """Two
lines"""}))`);
  expect(other).toEqual([`https://a.example/x?key=${KEY_MARK}&v=1%202`, "", "Two\nlines", []]);
});

test("a request inside a function uses what the function is called with", () => {
  const python = `API_URL = "https://a.example/models/org/name"
headers = {"Authorization": "Bearer hf_xxx"}
def query(payload):
    response = requests.post(API_URL, headers=headers, json=payload)
    return response.json()
output = query({"inputs": "Hi"})`;
  expect(summary(python)).toEqual(["https://a.example/models/org/name", "org/name", "Hi", []]);
  const script = `async function query(data) {
  const response = await fetch("https://a.example/x", {
    headers: { Authorization: "Bearer " + token }, method: "POST", body: JSON.stringify(data) });
  return response.json();
}
query({ "inputs": "Hi" }).then((response) => { console.log(JSON.stringify(response)); });`;
  expect(summary(script)).toEqual(["https://a.example/x", "", "Hi", []]);
});

test("libraries that hide the address", () => {
  const openai = readExample(`from openai import OpenAI
client = OpenAI(api_key=os.getenv("KEY"), base_url="https://api.deepseek.com/")
completion = client.chat.completions.create(model="d", messages=[{"role": "user", "content": "Hi"}],
  extra_body={"top_k": 1}, stream=True)`);
  expect(openai).toEqual({
    method: "POST",
    url: "https://api.deepseek.com/chat/completions",
    headers: BEARER,
    body: { model: "d", messages: [{ role: "user", content: "Hi" }], top_k: 1, stream: false },
  });
  expect(
    summary(
      `const openai = new OpenAI(); await openai.responses.create({ model: "g", input: "Hi" })`,
    ),
  ).toEqual(["https://api.openai.com/v1/responses", "g", "Hi", []]);
  const anthropic = readExample(`import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic({ apiKey: process.env["K"] });
const m = await client.messages.create({ model: "c", max_tokens: 9, messages: [{ role: "user", content: "Hi" }] });`);
  expect(anthropic.url).toBe("https://api.anthropic.com/v1/messages");
  expect(anthropic.headers).toEqual({ "x-api-key": KEY_MARK, "anthropic-version": "2023-06-01" });
  expect(
    summary(`client = genai.Client()\nclient.models.generate_content(model="gem", contents="Hi")`),
  ).toEqual([
    "https://generativelanguage.googleapis.com/v1beta/models/gem:generateContent",
    "gem",
    "Hi",
    [],
  ]);
  expect(
    summary(`const out = await replicate.run("a/b", { input: { prompt: "Hi" } })`).slice(0, 3),
  ).toEqual(["https://api.replicate.com/v1/models/a/b/predictions", "a/b", "Hi"]);
});

test("axios in both forms", () => {
  const url = "https://a.example/x";
  const headers = `headers: { "x-api-key": KEY }`;
  expect(summary(`axios.post("${url}", { prompt: "Hi" }, { ${headers} })`)).toEqual([
    url,
    "",
    "Hi",
    [],
  ]);
  expect(
    summary(`axios({ method: "post", url: "${url}", data: { prompt: "Hi" }, ${headers} })`),
  ).toEqual([url, "", "Hi", []]);
});

test("Shell: a mention of curl, values set first, and a call inside brackets", () => {
  const shell = `#!/bin/bash
# This curl example needs a key
export TOKEN="your-token"
export ACCOUNT_ID=abc
MODEL='small'
reply=$(curl -s "https://a.example/$ACCOUNT_ID/x" -H "Authorization: Bearer $TOKEN" -d '{"model":"'"$MODEL"'","prompt":"Hi (you)"}')
echo "$reply"`;
  // The comment comes first, so the call is found by its own line.
  expect(summary(shell.replace("reply=$(", "").replace("}')", "}'"))).toEqual([
    "https://a.example/abc/x",
    "small",
    "Hi (you)",
    [],
  ]);
  expect(summary(shell.replace(/^#.*\n/gm, "")).slice(1)).toEqual(["small", "Hi (you)", []]);
});

test("Shell: NVIDIA keeps the address, headers and JSON in variables", () => {
  const example = readExample(`invoke_url='https://ai.api.nvidia.com/v1/genai/maker/flux'

authorization_header="Authorization: Bearer $NVIDIA_API_KEY"
accept_header='Accept: application/json'

data='{
  "prompt": "a coffee shop",
  "image": ["data:image/png;example_id,0"],
  "steps": 50
}'

response=$(curl --silent -i -w "\\n%{http_code}" --request POST \\
  --url "$invoke_url" \\
  --header "$authorization_header" \\
  --header "$accept_header" \\
  --data "$data"
)

http_code=$(echo "$response" | tail -n 1)

echo "$response" | awk '/{/,EOF-1'`);
  expect(example).toEqual({
    method: "POST",
    url: "https://ai.api.nvidia.com/v1/genai/maker/flux",
    headers: { ...BEARER, Accept: "application/json" },
    body: { prompt: "a coffee shop", image: ["data:image/png;example_id,0"], steps: 50 },
  });
  expect([modelOf(example), blanksOf(example)]).toEqual(["maker/flux", []]);
});

test("Shell: a variable that is not set is asked for", () => {
  expect(
    summary(
      `curl "https://$region.a.example/x" -H "api-key: $k" -d "{\\"prompt\\": \\"$words\\"}"`,
    ),
  ).toEqual(["https://${region}.a.example/x", "", "${words}", ["region", "words"]]);
});

test.each([
  ["print('hi')", /No request was found/],
  ["npx wrangler deploy", /No request was found/],
  [
    "requests.post('https://a.example', headers={'x-api-key': K}, files={'f': open('a')})",
    /send files/,
  ],
  [
    "fetch('https://a.example', {method:'POST', headers:{'x-api-key': K}, body: JSON.stringify({image: load('a')})})",
    /cannot be read here/,
  ],
  ["requests.post('https://a.example', json={'a': 1", /not closed/],
  ["requests.post('https://a.example", /quote is not closed/],
  ["requests.post('https://a.example', json={'a': 1})", /where the key goes/],
])("a problem is explained: %s", (code, words) => {
  expect(() => readExample(code)).toThrow(words);
});

test("strange input ends quickly and never runs", () => {
  const started = performance.now();
  for (const code of ["a = a + a\n".repeat(3000) + "fetch(a)", "[".repeat(3000), "`${".repeat(500)])
    expect(() => readExample(code)).toThrow();
  expect(() =>
    readExample("a = b\nb = a\nfetch(`https://${a}`, {headers: {token: b}})"),
  ).not.toThrow();
  expect(performance.now() - started).toBeLessThan(3000);
});
