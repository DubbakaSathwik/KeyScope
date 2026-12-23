/* Reads a provider's cURL example. It is only ever read as text, never run. */

/** Marks where the key goes. The server puts the real key there. */
export const KEY_MARK = "KEYSCOPE_KEY_HERE";

export type Json = string | number | boolean | null | Json[] | { [name: string]: Json };
export type Body = { [name: string]: Json };
type Path = (string | number)[];

export interface Example {
  method: "GET" | "POST";
  url: string;
  headers: Record<string, string>;
  body: Body | null;
}

/** A problem with the example, in words for the visitor. */
export class ExampleProblem extends Error {}

type Values = Record<string, string>;
const VARIABLE = /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/;

/** Splits a command as a shell would: quotes, escapes, variables and line breaks. */
function split(text: string, values: Values, onlyFirst = false): { words: string[]; end: number } {
  const words: string[] = [];
  // A variable that is not set stays visible, so the visitor can be asked for it.
  const variable = (at: number) => {
    const found = text[at] === "$" && VARIABLE.exec(text.slice(at, at + 100));
    if (!found) return null;
    const name = (found[1] ?? found[2])!;
    const value = Object.hasOwn(values, name) ? values[name]! : `\${${name}}`;
    return { value, length: found[0].length };
  };
  let word: string | null = null;
  let i = 0;
  while (i < text.length) {
    const char = text[i]!;
    if (char === "'" || (char === "$" && text[i + 1] === "'")) {
      const escapes = char === "$";
      if (escapes) i += 1;
      word ??= "";
      for (i += 1; i < text.length && text[i] !== "'"; i += 1) {
        if (escapes && text[i] === "\\") {
          i += 1;
          const next = text[i] ?? "";
          word += { n: "\n", t: "\t", r: "\r" }[next] ?? next;
        } else word += text[i];
      }
      if (i >= text.length) throw new ExampleProblem("A quote is not closed. Copy all of it.");
    } else if (char === '"') {
      word ??= "";
      for (i += 1; i < text.length && text[i] !== '"'; i += 1) {
        if (text[i] === "\\" && /["\\$`\n]/.test(text[i + 1] ?? "")) {
          i += 1;
          if (text[i] !== "\n") word += text[i];
          continue;
        }
        const set = variable(i);
        word += set?.value ?? text[i];
        if (set) i += set.length - 1;
      }
      if (i >= text.length) throw new ExampleProblem("A quote is not closed. Copy all of it.");
    } else if ((char === "\\" || char === "^") && /^\r?\n/.test(text.slice(i + 1))) {
      i += text[i + 1] === "\r" ? 2 : 1; // The command continues on the next line.
    } else if (char === "\\" && i + 1 < text.length) {
      i += 1;
      word = (word ?? "") + text[i];
    } else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
      if (onlyFirst) break;
    } else if (/[)`]/.test(char) || (word === null && /[|>;&]/.test(char))) {
      break; // The rest belongs to another command.
    } else {
      const set = variable(i);
      word = (word ?? "") + (set?.value ?? char);
      if (set) i += set.length - 1;
    }
    i += 1;
  }
  if (word !== null) words.push(word);
  return { words, end: i };
}

/** Values set on the lines before the command, such as MODEL="name". They can span lines. */
function readValues(text: string): Values {
  const values: Values = {};
  const start = /^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)=(?!\$\(|`)/gm;
  for (let found = start.exec(text); found; found = start.exec(text)) {
    const { words, end } = split(text.slice(start.lastIndex), values, true);
    start.lastIndex += end;
    const value = words[0] ?? "";
    if (value && !/^(<.*>|your[ _-].*|x{3,}|\S*\.\.\.)$/i.test(value)) values[found[1]!] = value;
  }
  return values;
}

const DATA = ["-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--json"];
const SKIP_NEXT = ["-o", "--output", "-w", "--write-out", "-m", "--max-time", "-A", "-e"];

export function readCurl(text: string): Example {
  const line = /^\s*(?:[$>%]\s+)?(?=curl(\.exe)?\s)/m.exec(text);
  const at = line ? line.index + line[0].length : text.search(/\bcurl(\.exe)?\s/);
  if (at < 0) throw new ExampleProblem("Paste a cURL example. It starts with the word curl.");
  // Data can also come as a block of lines between two markers.
  const command = text
    .slice(at)
    .replace(
      /@?-\s*<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\b/,
      (_, _quote, _name, block: string) => `'${block.replaceAll("'", "'\\''")}'`,
    );
  const values = readValues(text.slice(0, at));
  const words = split(command, values).words.slice(1);
  let url = "";
  let method = "";
  let data: string | null = null;
  const headers: Record<string, string> = {};
  while (words.length) {
    let word = words.shift()!;
    if (word === "curl") break; // A second example follows.
    const joined = /^(-[HdXuF])(.+)$/s.exec(word);
    if (joined) {
      word = joined[1]!;
      words.unshift(joined[2]!);
    }
    if (word === "-H" || word === "--header") {
      const [name, ...rest] = (words.shift() ?? "").split(":");
      if (name && rest.length) headers[name.trim()] = rest.join(":").trim();
    } else if (DATA.includes(word)) data = (data ?? "") + (words.shift() ?? "");
    else if (word === "-X" || word === "--request") method = (words.shift() ?? "").toUpperCase();
    else if (word === "--url") url = words.shift() ?? "";
    else if (["-F", "--form", "-u", "--user", "-T", "--upload-file"].includes(word))
      throw new ExampleProblem(
        "Examples that send files, forms or a user name do not work here yet. Choose one that sends JSON.",
      );
    else if (SKIP_NEXT.includes(word)) words.shift();
    else if (!word.startsWith("-") && !url) url = word;
  }
  if (!url) throw new ExampleProblem("No address was found in the example.");
  method ||= data === null ? "GET" : "POST";
  const example = finish({ method, url, headers, data });
  return fill(example, (name) => values[name] ?? "");
}

interface Found {
  method: string;
  url: string;
  headers: Record<string, string>;
  data: Json;
}

/** The last steps, the same for every language. */
export function finish({ method, url, headers, data }: Found): Example {
  const verb = method.toUpperCase();
  if (verb !== "GET" && verb !== "POST")
    throw new ExampleProblem(`Only GET and POST examples work here, not ${verb}.`);
  const address = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return placeKey({
    method: verb,
    url: address.replace(/#.*$/, ""),
    headers,
    body: typeof data === "string" ? parseBody(data) : cleanBody(data),
  });
}

function parseBody(data: string): Body | null {
  if (!data.trim()) return null;
  if (data.startsWith("@"))
    throw new ExampleProblem("This example reads a file. Choose one that shows the JSON itself.");
  try {
    return cleanBody(JSON.parse(data) as Json);
  } catch (error) {
    if (error instanceof ExampleProblem) throw error;
    throw new ExampleProblem(
      "The JSON in this example is not valid. Copy the whole example again.",
    );
  }
}

function cleanBody(body: Json): Body | null {
  if (body === null) return null;
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new ExampleProblem("The JSON in this example must start with {.");
  // The answer is read in one piece, so it is asked for in one piece.
  if (body.stream === true) body.stream = false;
  delete body.stream_options;
  return body;
}

const KEY_HEADER = /(api-?key|token|subscription-key|secret|access-key)$/i;
const KEY_IN_URL = /([?&](?:key|api[-_]?key|token|access_token|auth)=)[^&]*/i;
const KEY_NAME = /\$\{?\w*(KEY|TOKEN)\w*\}?|<[^<>]*(key|token)[^<>]*>|YOUR[_-]\w*(KEY|TOKEN)\w*/gi;

function placeKey(example: Example): Example {
  let placed = false;
  const mark = () => {
    placed = true;
    return KEY_MARK;
  };
  const headers = Object.entries(example.headers).map(([name, value]) => {
    if (/authorization$/i.test(name)) {
      if (/^basic\s/i.test(value))
        throw new ExampleProblem("Examples that send a user name do not work here yet.");
      const scheme = /^([A-Za-z-]+)\s+\S/.exec(value)?.[1];
      return [name, scheme ? `${scheme} ${mark()}` : mark()];
    }
    return [name, KEY_HEADER.test(name) ? mark() : value];
  });
  const url = example.url.replace(KEY_IN_URL, (_, start: string) => start + mark());
  let body = example.body;
  if (!placed && body) body = mapText(body, (text) => text.replace(KEY_NAME, mark)) as Body;
  if (!placed)
    throw new ExampleProblem(
      "This example does not show where the key goes. Choose one with an Authorization or API key line.",
    );
  return { ...example, url, headers: Object.fromEntries(headers) as Record<string, string>, body };
}

function mapText(value: Json, change: (text: string) => string): Json {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((item) => mapText(item, change));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, mapText(item, change)]),
    );
  return value;
}

/** Where the model name sits in an address, for providers that do not put it in the JSON. */
const MODEL_IN_URL = [
  /(\/ai\/run\/)([^?]+)()/,
  /(\/genai\/)([^?]+)()/,
  /(\/deployments\/)([^/?]+)()/,
  /(\/models\/)([^/?:]+(?:\/(?!predictions|infer|invoke|chat|generate|v\d)[^/?:]+)?)()/,
];
const modelInUrl = (url: string) => MODEL_IN_URL.find((pattern) => pattern.test(url));

export function modelOf({ body, url }: Example): string {
  if (typeof body?.model === "string") return body.model;
  return modelInUrl(url)?.exec(url)?.[2] ?? "";
}

export const takesModel = ({ body, url }: Example) =>
  body?.model !== undefined || Boolean(modelInUrl(url));

/** Finds the words sent to the model, wherever this provider keeps them. */
function messagePath(body: Body | null): Path | null {
  if (!body) return null;
  for (const name of ["messages", "contents", "input"]) {
    const list = body[name];
    if (!Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const item = list[i];
      if (typeof item === "string") return [name, i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      if (item.role && item.role !== "user") continue;
      for (const inner of ["content", "parts"]) {
        const content = item[inner];
        if (typeof content === "string") return [name, i, inner];
        if (!Array.isArray(content)) continue;
        const at = content.findIndex(
          (part) => part && typeof part === "object" && !Array.isArray(part) && "text" in part,
        );
        if (at >= 0) return [name, i, inner, at, "text"];
      }
    }
  }
  for (const name of ["prompt", "input", "text", "inputs", "query", "message", "question"])
    if (typeof body[name] === "string") return [name];
  const { input } = body;
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const inner = messagePath(input);
    if (inner) return ["input", ...inner];
  }
  return null;
}

/** The message in the example, or null when it has none. */
export function messageOf({ body }: Example): string | null {
  const path = messagePath(body);
  if (!path) return null;
  return String(path.reduce((value: Json, step) => (value as Body)[step as string]!, body as Json));
}

const BLANK_IN_BODY = /\$\{([A-Za-z_]\w*)\}|\$([A-Z_][A-Z0-9_]{2,})|\b(YOUR[_-][A-Z0-9_-]+)/g;
const BLANK = new RegExp(
  `${BLANK_IN_BODY.source}|<([A-Za-z][\\w -]{1,40})>|\\{([A-Za-z_][\\w-]{1,40})\\}`,
  "g",
);

function fill({ url, headers, body, method }: Example, change: (name: string) => string): Example {
  const swap =
    (pattern: RegExp, clean = (text: string) => text) =>
    (text: string) =>
      text.replace(pattern, (whole: string, ...found: (string | undefined)[]) => {
        const name = found.slice(0, 5).find((item) => typeof item === "string") ?? "";
        const value = change(name);
        return value ? clean(value) : whole;
      });
  return {
    method,
    url: swap(BLANK, encodeURIComponent)(url),
    headers: Object.fromEntries(
      Object.entries(headers).map(([name, value]) => [name, swap(BLANK)(value)]),
    ),
    body: body && (mapText(body, swap(BLANK_IN_BODY)) as Body),
  };
}

/** Parts the visitor still has to fill in, such as an account number. */
export function blanksOf(example: Example): string[] {
  const names = new Set<string>();
  fill(example, (name) => {
    names.add(name);
    return "";
  });
  return [...names];
}

export interface Choices {
  model: string;
  message: string | null;
  blanks: Record<string, string>;
}

/** Puts the visitor's choices into the example. */
export function complete(example: Example, choices: Choices): Example {
  return fill(withModel(withMessage(example, choices.message), choices.model), (name) =>
    (choices.blanks[name] ?? "").trim(),
  );
}

export function withModel(example: Example, model: string): Example {
  const name = model.trim();
  if (!name) return example;
  if (example.body?.model !== undefined)
    return { ...example, body: { ...example.body, model: name } };
  const pattern = modelInUrl(example.url);
  if (!pattern) return example;
  const safe = encodeURIComponent(name).replace(/%(2F|40|3A)/gi, decodeURIComponent);
  return { ...example, url: example.url.replace(pattern, (_, start: string) => start + safe) };
}

function withMessage(example: Example, message: string | null): Example {
  const path = messagePath(example.body);
  if (!path || !message?.trim()) return example;
  const body = structuredClone(example.body)!;
  const parent = path
    .slice(0, -1)
    .reduce((value: Json, step) => (value as Body)[step as string]!, body as Json) as Body;
  parent[path.at(-1) as string] = message;
  return { ...example, body };
}
