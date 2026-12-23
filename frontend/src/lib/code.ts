/* Reads Python, TypeScript and JavaScript examples. Code is only ever read as text, never run:
   this understands plain values, simple variables and the calls providers use in their docs. */

import { ExampleProblem, finish, readCurl, type Body, type Example, type Json } from "./curl";

type Part = string | Token[];
type Token =
  | { kind: "text"; parts: Part[]; at: number }
  | { kind: "number"; value: number; at: number }
  | { kind: "name" | "sign"; value: string; at: number };

/** Something this reader does not understand, such as a call to another library. */
const UNKNOWN = Symbol("unknown");
type Value = Json | typeof UNKNOWN | undefined | Value[] | { [name: string]: Value };
type Fields = { [name: string]: Value };

const isFields = (value: Value): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asText = (value: Value) => (typeof value === "string" ? value : undefined);

/** A name the visitor has to fill in, written the way the rest of the reader expects. */
const blank = (name: string) =>
  `\${${name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/\W/g, "_")
    .toUpperCase()}}`;
const PLACEHOLDER = /^(<[^<>]+>|\{[\w -]+\}|your[ _-][\w -]{1,40}|x{3,}|\S*\.\.\.)$/i;

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "0": "\0" };

function tokenize(code: string, from = 0): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < code.length) {
    const rest = code.slice(i, i + 200);
    const at = from + i;
    const skip = /^(\s+|#[^\n]*|\/\/[^\n]*)/.exec(rest);
    if (skip) {
      // A long comment is skipped in pieces, so its end must be found in the whole text.
      if (/^\s/.test(rest)) i += skip[0].length;
      else i = code.indexOf("\n", i) < 0 ? code.length : code.indexOf("\n", i);
      continue;
    }
    if (rest.startsWith("/*")) {
      const end = code.indexOf("*/", i);
      i = end < 0 ? code.length : end + 2;
      continue;
    }
    const quote = /^([rbuf]{0,2})("""|'''|"|'|`)/i.exec(rest);
    if (quote) {
      const text = readText(code, i + quote[0].length, quote[2]!, quote[1]!.toLowerCase(), from);
      tokens.push({ kind: "text", parts: text.parts, at });
      i = text.end;
      continue;
    }
    const number = /^\d[\d_]*(\.\d+)?(e[+-]?\d+)?/i.exec(rest);
    const name = /^[A-Za-z_$][\w$]*/.exec(code.slice(i, i + 1000));
    if (number) {
      tokens.push({ kind: "number", value: Number(number[0].replaceAll("_", "")), at });
      i += number[0].length;
    } else if (name) {
      tokens.push({ kind: "name", value: name[0], at });
      i += name[0].length;
    } else {
      const sign = /^(\.\.\.|\*\*|===?|!==?|=>|<=|>=|\|\||&&|\?\?|\?\.|:=)/.exec(rest)?.[0];
      tokens.push({ kind: "sign", value: sign ?? code[i]!, at });
      i += sign?.length ?? 1;
    }
  }
  return tokens;
}

function readText(code: string, start: number, quote: string, prefix: string, from: number) {
  const parts: Part[] = [];
  const formatted = prefix.includes("f");
  let text = "";
  let i = start;
  for (; !code.startsWith(quote, i); i += 1) {
    if (i >= code.length) throw new ExampleProblem("A quote is not closed. Copy all of it.");
    const char = code[i]!;
    const opens = quote === "`" ? code.startsWith("${", i) : formatted && char === "{";
    if (formatted && (code.startsWith("{{", i) || code.startsWith("}}", i))) {
      text += char;
      i += 1;
    } else if (opens) {
      const begin = i + (quote === "`" ? 2 : 1);
      const end = code.indexOf("}", begin);
      if (end < 0) throw new ExampleProblem("A bracket is not closed. Copy all of it.");
      parts.push(text, tokenize(code.slice(begin, end), from + begin));
      text = "";
      i = end;
    } else if (char === "\\" && !prefix.includes("r")) {
      i += 1;
      const code16 = /^(?:u([\da-f]{4})|x([\da-f]{2}))/i.exec(code.slice(i, i + 5));
      const next = code[i] ?? "";
      if (code16) {
        text += String.fromCharCode(parseInt((code16[1] ?? code16[2])!, 16));
        i += code16[0].length - 1;
      } else if (next !== "\n") text += ESCAPES[next] ?? next;
    } else text += char;
  }
  return { parts: [...parts, text], end: i + quote.length };
}

interface Call {
  name: string;
  /** Position of the opening bracket. */
  open: number;
}
interface Given {
  list: Value[];
  named: Fields;
}

const WORDS: Record<string, Value> = {
  true: true,
  True: true,
  false: false,
  False: false,
  null: null,
  None: null,
  undefined: undefined,
};

class Reader {
  readonly calls: Call[] = [];
  private readonly sets: { name: string; value: number; at: number }[] = [];
  private readonly functions: { name: string; inputs: string[]; at: number }[] = [];
  private position = 0;
  private steps = 0;

  constructor(private tokens: Token[]) {
    let depth = 0;
    tokens.forEach((token, i) => {
      if (token.kind === "sign") {
        if ("([{".includes(token.value)) depth += 1;
        if (")]}".includes(token.value)) depth -= 1;
      }
      if (token.kind !== "name" || this.sign(i - 1, ".") || this.sign(i - 1, "?.")) return;
      if (["const", "let", "var"].includes(token.value)) this.noteDeclared(i + 1);
      else if (["def", "function"].includes(token.value)) this.noteFunction(i + 1);
      else if (this.sign(i + 1, "=") && (depth === 0 || !this.sign(i - 1, ",", "(")))
        this.sets.push({ name: token.value, value: i + 2, at: i });
      else if (this.sign(i + 1, "=") === false && this.sign(i + 1, ":") && depth === 0) {
        // Python: name: type = value
        const equals = this.equalsAfter(i + 2);
        if (equals) this.sets.push({ name: token.value, value: equals + 1, at: i });
      }
      const chain = this.chain(i);
      if (this.sign(chain.end, "(")) this.calls.push({ name: chain.name, open: chain.end });
    });
  }

  private sign(i: number, ...values: string[]): boolean {
    const token = this.tokens[i];
    return token?.kind === "sign" && values.includes(token.value);
  }
  private name(i: number): string {
    const token = this.tokens[i];
    return token?.kind === "name" ? token.value : "";
  }
  private equalsAfter(i: number): number {
    for (let n = i; n < i + 12; n += 1) {
      if (this.sign(n, "=")) return n;
      if (this.sign(n, ";", "(", ")", "{")) return 0;
    }
    return 0;
  }
  private noteDeclared(i: number) {
    const name = this.name(i);
    const equals = name && this.equalsAfter(i + 1);
    if (equals) {
      this.sets.push({ name, value: equals + 1, at: i });
      // const query = async (data) => ...
      let start = equals + 1;
      if (["async", "function"].includes(this.name(start))) start += 1;
      if (this.sign(start, "(")) this.noteInputs(name, start);
    }
  }
  private noteFunction(i: number) {
    if (this.name(i) && this.sign(i + 1, "(")) this.noteInputs(this.name(i), i + 1);
  }
  private noteInputs(name: string, open: number) {
    const inputs: string[] = [];
    let depth = 0;
    for (let i = open; i < this.tokens.length; i += 1) {
      if (this.sign(i, "(", "[", "{")) depth += 1;
      if (this.sign(i, ")", "]", "}") && (depth -= 1) === 0) break;
      if (depth === 1 && this.name(i) && this.sign(i - 1, "(", ",")) inputs.push(this.name(i));
    }
    this.functions.push({ name, inputs, at: open });
  }
  private chain(i: number): { name: string; end: number } {
    let name = this.name(i);
    let end = i + 1;
    while (this.sign(end, ".", "?.") && this.name(end + 1)) {
      name += `.${this.name(end + 1)}`;
      end += 2;
    }
    return { name, end };
  }

  /** What a call was given, in order and by name. */
  given(call: Call): Given {
    return this.from(call.open, () => this.inputs());
  }

  private from<T>(position: number, work: () => T): T {
    const before = this.position;
    this.position = position;
    try {
      return work();
    } finally {
      this.position = before;
    }
  }

  /** Reads from an opening bracket to just after its closing one. */
  private inputs(): Given {
    const given: Given = { list: [], named: {} };
    this.position += 1;
    while (this.position < this.tokens.length && !this.sign(this.position, ")")) {
      const name = this.name(this.position);
      if (name && this.sign(this.position + 1, "=")) {
        this.position += 2;
        given.named[name] = this.item();
      } else if (this.sign(this.position, "**", "*", "...")) {
        this.position += 1;
        const spread = this.item();
        if (isFields(spread)) Object.assign(given.named, spread);
      } else given.list.push(this.item());
      if (this.sign(this.position, ",")) this.position += 1;
    }
    this.position += 1;
    return given;
  }

  /** One value inside brackets. Anything not understood is skipped as a whole. */
  private item(): Value {
    const start = this.position;
    let value = this.value();
    if (this.position >= this.tokens.length)
      throw new ExampleProblem("A bracket is not closed. Copy the whole example again.");
    if (this.position === start || !this.sign(this.position, ",", ")", "]", "}")) {
      value = UNKNOWN;
      let depth = 0;
      for (; this.position < this.tokens.length; this.position += 1) {
        if (this.sign(this.position, "(", "[", "{")) depth += 1;
        else if (depth === 0 && this.sign(this.position, ",", ")", "]", "}")) break;
        else if (this.sign(this.position, ")", "]", "}")) depth -= 1;
      }
    }
    return value;
  }

  private value(): Value {
    if ((this.steps += 1) > 20_000) throw new ExampleProblem("This example is too long to read.");
    let value = this.single();
    for (;;) {
      if (this.sign(this.position, "!")) this.position += 1;
      else if (this.name(this.position) === "as") {
        const { end } = this.chain(this.position + 1);
        this.position = Math.max(end, this.position + 2);
      } else if (this.sign(this.position, "+")) {
        this.position += 1;
        const next = this.single();
        value =
          (typeof value === "string" || typeof value === "number") &&
          (typeof next === "string" || typeof next === "number")
            ? `${value}${next}`
            : UNKNOWN;
      } else if (this.sign(this.position, "||", "??") || this.name(this.position) === "or") {
        this.position += 1;
        const other = this.single();
        // process.env.KEY || "default": a real default is better than an empty box.
        const missing = value === undefined || value === UNKNOWN || value === "";
        const isBlank = typeof value === "string" && /^\$\{\w+\}$/.test(value);
        if (missing || (isBlank && typeof other === "string" && other && !PLACEHOLDER.test(other)))
          value = other;
      } else return value;
    }
  }

  private single(): Value {
    const token = this.tokens[this.position];
    if (!token) return UNKNOWN;
    if (token.kind === "number") {
      this.position += 1;
      return token.value;
    }
    if (token.kind === "text") {
      let text = "";
      for (;;) {
        const next = this.tokens[this.position];
        if (next?.kind !== "text") return text;
        text += next.parts.map((part) => this.part(part)).join("");
        this.position += 1; // Python joins neighbouring texts.
      }
    }
    if (token.kind === "name") return this.named();
    if (token.value === "-" && this.tokens[this.position + 1]?.kind === "number") {
      this.position += 1;
      return -(this.single() as number);
    }
    if (token.value === "[") return this.list();
    if (token.value === "{") return this.fields();
    if (token.value === "(") {
      this.position += 1;
      const value = this.value();
      if (!this.sign(this.position, ")")) return UNKNOWN;
      this.position += 1;
      return value;
    }
    return UNKNOWN;
  }

  private part(part: Part): string {
    if (typeof part === "string") return part;
    // Values inside a text are read on their own, but know the same variables.
    const outer = this.tokens;
    const place = outer[this.position]!.at;
    const inner = [...part, { kind: "sign", value: ";", at: place } as Token];
    const value = this.from(0, () => {
      this.tokens = inner;
      this.limits.push({ tokens: outer, at: this.indexAt(outer, place) });
      try {
        return this.value();
      } finally {
        this.limits.pop();
        this.tokens = outer;
      }
    });
    if (typeof value === "string" || typeof value === "number") return String(value);
    return part[0]?.kind === "name" ? blank(part[0].value) : "";
  }
  private readonly limits: { tokens: Token[]; at: number }[] = [];
  private indexAt(tokens: Token[], place: number): number {
    return tokens.findIndex((token) => token.at >= place);
  }

  private list(): Value {
    const items: Value[] = [];
    this.position += 1;
    while (this.position < this.tokens.length && !this.sign(this.position, "]")) {
      items.push(this.item());
      if (this.sign(this.position, ",")) this.position += 1;
    }
    this.position += 1;
    return items;
  }

  private fields(): Value {
    const fields: Fields = {};
    this.position += 1;
    while (this.position < this.tokens.length && !this.sign(this.position, "}")) {
      if (this.sign(this.position, "...", "**")) {
        this.position += 1;
        const spread = this.item();
        if (isFields(spread)) Object.assign(fields, spread);
      } else {
        const token = this.tokens[this.position]!;
        if (token.kind === "name" && this.sign(this.position + 1, ",", "}")) {
          fields[token.value] = this.item(); // { model } means { model: model }
        } else {
          const name = token.kind === "text" ? asText(this.single()) : this.name(this.position);
          if (token.kind !== "text") this.position += 1;
          if (name && this.sign(this.position, ":")) {
            this.position += 1;
            fields[name] = this.item();
          } else this.item(); // Not a plain field, such as a method.
        }
      }
      if (this.sign(this.position, ",")) this.position += 1;
      else if (!this.sign(this.position, "}")) this.position += 1;
    }
    this.position += 1;
    return fields;
  }

  private named(): Value {
    let start = this.position;
    if (["await", "new"].includes(this.name(start))) start += 1;
    const { name, end } = this.chain(start);
    this.position = end;
    if (name in WORDS && end === start + 1) return WORDS[name];

    const setting = /^(?:process\.env|import\.meta\.env|env|Deno\.env|Bun\.env)\.(\w+)$/.exec(name);
    if (setting && setting[1] !== "get" && !this.sign(end, "(")) return blank(setting[1]!);
    if (/(^|\.)(env|environ)$/.test(name) && this.sign(end, "[")) {
      const [key] = this.list() as Value[];
      return blank(asText(key) ?? "value");
    }
    if (this.sign(end, "(")) {
      const { list } = this.inputs();
      if (/(^|\.)(getenv|environ\.get|env\.get|userdata\.get)$/.test(name))
        return blank(asText(list[0]) ?? "value");
      if (/^(JSON\.stringify|json\.dumps|URL|Headers|str|String|dict)$/.test(name)) return list[0];
      while (this.sign(this.position, ".")) {
        this.position = this.chain(this.position + 1).end;
        if (this.sign(this.position, "(")) this.inputs();
      }
      return UNKNOWN;
    }
    if (this.sign(end, "[")) {
      this.list();
      return UNKNOWN;
    }
    if (end > start + 1) return UNKNOWN;
    return this.lookUp(name, this.limits.length ? this.limits.at(-1)! : undefined, start);
  }

  /** The value a variable had at this place in the example. */
  private lookUp(name: string, outer: { tokens: Token[]; at: number } | undefined, at: number) {
    const place = outer?.at ?? at;
    const inner = this.tokens;
    this.tokens = outer?.tokens ?? inner;
    const kept = this.limits.splice(0);
    try {
      const set = this.sets.filter((item) => item.name === name && item.at < place).at(-1);
      if (set) {
        const value = this.from(set.value, () => this.value());
        return typeof value === "string" && PLACEHOLDER.test(value) ? blank(name) : value;
      }
      // An input of a function: use what the function is called with further on.
      const owner = this.functions
        .filter((item) => item.at < place && item.inputs.includes(name))
        .at(-1);
      const call =
        owner && this.calls.find((item) => item.name === owner.name && item.open !== owner.at);
      if (owner && call) {
        const { list, named } = this.given(call);
        return named[name] ?? list[owner.inputs.indexOf(name)];
      }
      return blank(name);
    } finally {
      this.limits.push(...kept);
      this.tokens = inner;
    }
  }
}

interface Raw {
  method?: Value;
  url: Value;
  headers?: Value;
  body?: Value;
  params?: Value;
}

/** Libraries that hide the address. Their own documentation gives these. */
const LIBRARIES: Record<string, string> = {
  OpenAI: "https://api.openai.com/v1",
  AsyncOpenAI: "https://api.openai.com/v1",
  Groq: "https://api.groq.com/openai/v1",
  Together: "https://api.together.xyz/v1",
  Cerebras: "https://api.cerebras.ai/v1",
  Mistral: "https://api.mistral.ai/v1",
  Anthropic: "https://api.anthropic.com",
};
const PATHS: [RegExp, string][] = [
  [/\.chat\.completions\.(create|parse|stream)$/, "/chat/completions"],
  [/\.chat\.(complete|stream)$/, "/chat/completions"],
  [/\.responses\.(create|parse|stream)$/, "/responses"],
  [/\.images\.generate$/, "/images/generations"],
  [/\.embeddings\.create$/, "/embeddings"],
  [/\.audio\.speech\.create$/, "/audio/speech"],
  [/\.completions\.create$/, "/completions"],
];
const NOT_JSON = ["extra_body", "extra_headers", "extra_query", "timeout"];

function libraryCall(reader: Reader, call: Call): Raw | null {
  const { list, named } = reader.given(call);
  const input: Fields = { ...(isFields(list[0]) ? list[0] : {}), ...named };
  if (/(^|\.)AI\.run$/.test(call.name)) {
    const model = asText(list[0]) ?? "";
    const own = /^@(cf|hf)\//.test(model);
    const start = "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run";
    return {
      url: own ? `${start}/${model}` : start,
      headers: { Authorization: "Bearer ${CLOUDFLARE_API_TOKEN}" },
      body: own ? list[1] : { model, input: list[1] },
    };
  }
  if (/^replicate\.run$/.test(call.name)) {
    const [model = "", version] = (asText(list[0]) ?? "").split(":");
    const body: Fields = { input: input.input ?? (isFields(list[1]) ? list[1].input : undefined) };
    return {
      url: `https://api.replicate.com/v1/${version ? "" : `models/${model}/`}predictions`,
      headers: { Authorization: "Bearer ${REPLICATE_API_TOKEN}", Prefer: "wait" },
      body: version ? { version, ...body } : body,
    };
  }
  if (/\.models\.(generateContent|generate_content)$/.test(call.name)) {
    const contents = typeof input.contents === "string" ? [input.contents] : input.contents;
    const words = Array.isArray(contents) && contents.every((item) => typeof item === "string");
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${asText(input.model)}:generateContent`,
      headers: { "x-goog-api-key": "${GEMINI_API_KEY}" },
      body: {
        contents: words ? [{ role: "user", parts: contents.map((text) => ({ text })) }] : contents,
      },
    };
  }

  const anthropic = /\.messages\.(create|stream)$/.test(call.name);
  const path = anthropic ? "/v1/messages" : PATHS.find(([end]) => end.test(call.name))?.[1];
  if (!path) return null;
  const maker = reader.calls.find((item) => (item.name.split(".").at(-1) ?? "") in LIBRARIES);
  const library = maker?.name.split(".").at(-1) ?? (anthropic ? "Anthropic" : "OpenAI");
  const set = maker ? reader.given(maker) : { list: [], named: {} };
  const options: Fields = { ...(isFields(set.list[0]) ? set.list[0] : {}), ...set.named };
  const address = asText(options.base_url ?? options.baseURL) ?? LIBRARIES[library]!;
  const more = isFields(input.extra_body) ? input.extra_body : {};
  const kept = Object.entries(input).filter(([name]) => !NOT_JSON.includes(name));
  return {
    url: address.replace(/\/+$/, "") + path,
    headers: {
      ...(anthropic
        ? { "x-api-key": "${API_KEY}", "anthropic-version": "2023-06-01" }
        : { Authorization: "Bearer ${API_KEY}" }),
      ...fieldsOf(options.default_headers ?? options.defaultHeaders),
      ...fieldsOf(input.extra_headers),
    },
    body: { ...Object.fromEntries(kept), ...more },
  };
}
const fieldsOf = (value: Value): Fields => (isFields(value) ? value : {});

function webCall(reader: Reader, call: Call): Raw | null {
  const verb = /(^|\.)(fetch|post|get|request|axios)$/.exec(call.name)?.[2];
  if (!verb) return null;
  const { list, named } = reader.given(call);
  const axios = call.name.startsWith("axios");
  let method: Value = verb === "post" ? "POST" : "GET";
  // requests.request("POST", url)
  if (verb === "request" && /^[A-Z]+$/.test(asText(list[0]) ?? "")) method = list.shift();
  const whole = isFields(list[0]) ? list.shift() : undefined; // axios({ url, data })
  const url = whole ? fieldsOf(whole).url : (named.url ?? list.shift());
  if (typeof url !== "string" || !/^(https?:\/\/|\$\{)/.test(url)) return null;
  let sent: Value;
  if (axios && verb === "post") sent = list.shift();
  else if (
    isFields(list[0]) &&
    !["json", "headers", "body", "method"].some((n) => n in fieldsOf(list[0]))
  )
    sent = list.shift();
  const options: Fields = { ...fieldsOf(whole), ...fieldsOf(list[0]), ...named };
  if (options.files !== undefined || options.auth !== undefined)
    throw new ExampleProblem(
      "Examples that send files, forms or a user name do not work here yet. Choose one that sends JSON.",
    );
  const { json, data, body } = options;
  return {
    method: options.method ?? method,
    url,
    headers: options.headers,
    body: sent ?? json ?? data ?? body,
    params: options.params,
  };
}

/** Turns what was read into plain data, and stops at anything that was not understood. */
function plain(value: Value): Json | undefined {
  if (value === UNKNOWN)
    throw new ExampleProblem(
      "This example builds its message with code that cannot be read here. Choose the cURL one.",
    );
  if (Array.isArray(value)) return value.map((item) => plain(item) ?? null);
  if (isFields(value)) {
    const fields: Body = {};
    for (const [name, item] of Object.entries(value)) {
      const read = plain(item);
      if (read !== undefined) fields[name] = read;
    }
    return fields;
  }
  return value as Json | undefined;
}

function toExample({ method, url, headers, body, params }: Raw): Example {
  let address = asText(url)!;
  for (const [name, value] of Object.entries(fieldsOf(params))) {
    const text = String(plain(value));
    const safe = /^\$\{\w+\}$/.test(text) ? text : encodeURIComponent(text);
    address += `${address.includes("?") ? "&" : "?"}${encodeURIComponent(name)}=${safe}`;
  }
  const texts: Record<string, string> = {};
  for (const [name, value] of Object.entries(fieldsOf(headers)))
    if (typeof value === "string" || typeof value === "number") texts[name] = String(value);
  return finish({
    method: asText(method) ?? (body === undefined ? "GET" : "POST"),
    url: address,
    headers: texts,
    data: plain(body) ?? null,
  });
}

export function readCode(code: string): Example {
  const reader = new Reader(tokenize(code));
  let first: unknown;
  for (const call of reader.calls) {
    try {
      const raw = libraryCall(reader, call) ?? webCall(reader, call);
      if (raw) return toExample(raw);
    } catch (error) {
      first ??= error;
    }
  }
  throw (
    first ??
    new ExampleProblem(
      "No request was found. Paste a cURL, Shell, Python, TypeScript or JavaScript example that calls the provider.",
    )
  );
}

/** Reads an example in any of the supported languages. */
export function readExample(text: string): Example {
  if (/^\s*(?:[$>%]\s+)?curl(\.exe)?\s/m.test(text)) return readCurl(text);
  try {
    return readCode(text);
  } catch (error) {
    // Shell can call curl in the middle of a line, such as reply=$(curl ...).
    if (/\bcurl(\.exe)?\s+\S/.test(text) && !/\b(import|const|def)\b/.test(text))
      return readCurl(text);
    throw error;
  }
}
