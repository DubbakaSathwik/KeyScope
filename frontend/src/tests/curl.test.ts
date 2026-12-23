import { expect, test } from "vitest";
import {
  KEY_MARK,
  blanksOf,
  complete,
  messageOf,
  modelOf,
  readCurl,
  takesModel,
  withModel,
} from "@/lib/curl";

const none = { model: "", message: null, blanks: {} };

const GROQ = String.raw`$ curl -X POST "https://api.groq.com/openai/v1/chat/completions" \
  -H "Authorization: Bearer $GROQ_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "llama-x", "stream": true, "messages": [{"role": "system", "content": "Be kind"}, {"role": "user", "content": "It'\''s <b>me</b>"}]}' | jq .`;

test("a chat example is read and filled with the visitor's choices", () => {
  const example = readCurl(GROQ);
  expect(example.headers).toEqual({
    Authorization: `Bearer ${KEY_MARK}`,
    "Content-Type": "application/json",
  });
  expect([modelOf(example), messageOf(example), blanksOf(example)]).toEqual([
    "llama-x",
    "It's <b>me</b>",
    [],
  ]);
  const { body, method, url } = complete(example, { model: "new", message: "Hi", blanks: {} });
  expect([method, url]).toEqual(["POST", "https://api.groq.com/openai/v1/chat/completions"]);
  expect(body).toEqual({
    model: "new",
    stream: false,
    messages: [
      { role: "system", content: "Be kind" },
      { role: "user", content: "Hi" },
    ],
  });
  expect(messageOf(example)).toBe("It's <b>me</b>"); // The example itself is not changed.
});

test("Anthropic: the key has its own header, and the block may follow the command", () => {
  const example = readCurl(`curl https://api.anthropic.com/v1/messages \\
  --header "x-api-key: $ANTHROPIC_API_KEY" --header "anthropic-version: 2023-06-01" \\
  --data @- <<EOF
{"model": "claude", "max_tokens": 9, "messages": [{"role": "user", "content": [{"type": "text", "text": "Don't stop"}]}]}
EOF`);
  expect(example.headers).toEqual({ "x-api-key": KEY_MARK, "anthropic-version": "2023-06-01" });
  expect(messageOf(example)).toBe("Don't stop");
});

test("Gemini: the key and model are in the address", () => {
  const example = readCurl(
    `curl "https://g.example.com/v1beta/models/gemini-a:generateContent?key=\${API_KEY}" -H 'Content-Type: application/json' -d '{"contents":[{"parts":[{"text":"Hi"}]}]}'`,
  );
  expect([modelOf(example), messageOf(example)]).toEqual(["gemini-a", "Hi"]);
  expect(complete(example, { ...none, model: "b?x" }).url).toBe(
    `https://g.example.com/v1beta/models/b%3Fx:generateContent?key=${KEY_MARK}`,
  );
});

test("Cloudflare: the account number is asked for", () => {
  const example = readCurl(
    `curl https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --data '{"model": "black-forest-labs/flux-3.1-image", "input": {"prompt": "A boat"}}'`,
  );
  expect([blanksOf(example), modelOf(example), messageOf(example)]).toEqual([
    ["CLOUDFLARE_ACCOUNT_ID"],
    "black-forest-labs/flux-3.1-image",
    "A boat",
  ]);
  const done = complete(example, { ...none, blanks: { CLOUDFLARE_ACCOUNT_ID: "a/b" } });
  expect(done.url).toBe("https://api.cloudflare.com/client/v4/accounts/a%2Fb/ai/run");
  const path = `curl https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/@cf/meta/x -H "Authorization: Bearer <API_TOKEN>" -d '{"prompt":"Hi"}'`;
  expect(blanksOf(readCurl(path))).toEqual(["account_id"]);
  expect(withModel(readCurl(path), "@cf/a/b").url).toMatch(/\/ai\/run\/@cf\/a\/b$/);
});

test("other shapes: Replicate, a list of models, Windows and joined options", () => {
  const replicate = readCurl(
    `curl -s -XPOST https://api.replicate.com/v1/models/a/b/predictions -H "Authorization: Bearer $REPLICATE_API_TOKEN" -d '{"input":{"prompt":"Hi"}}'`,
  );
  expect([modelOf(replicate), messageOf(replicate)]).toEqual(["a/b", "Hi"]);
  const list = readCurl(`curl api.example.com/v1/models -H "Authorization: Bearer $API_KEY"`);
  expect(list).toEqual({
    method: "GET",
    url: "https://api.example.com/v1/models",
    headers: { Authorization: `Bearer ${KEY_MARK}` },
    body: null,
  });
  expect([takesModel(list), messageOf(list)]).toEqual([false, null]);
  const windows = readCurl(
    'curl.exe "https://a.example/x" ^\r\n -H "api-key: %KEY%" ^\r\n -d "{\\"prompt\\": \\"Hi\\"}"',
  );
  expect([windows.headers, messageOf(windows)]).toEqual([{ "api-key": KEY_MARK }, "Hi"]);
});

test.each([
  ["const x = await env.AI.run('m')", /starts with the word curl/],
  ["curl -H 'Authorization: Bearer x'", /No address/],
  ["curl https://a.example -d '{\"a\": 1}'", /where the key goes/],
  ["curl https://a.example -H 'Authorization: Bearer x' -d '{\"a\": '", /not valid/],
  ["curl https://a.example -H 'Authorization: Bearer x", /quote is not closed/],
  ["curl https://a.example -H 'Authorization: Bearer x' -d @file.json", /reads a file/],
  ["curl https://a.example -H 'Authorization: Bearer x' -F image=@a.png", /send files/],
  ["curl https://a.example -H 'Authorization: Basic x'", /user name/],
  ["curl -X DELETE https://a.example -H 'Authorization: Bearer x'", /not DELETE/],
])("a problem is explained: %s", (text, words) => {
  expect(() => readCurl(text)).toThrow(words);
});
