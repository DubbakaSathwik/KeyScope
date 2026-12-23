import type { Capability } from "./api";

export type PageId = Capability["id"];
export type Status = Capability["status"];

export interface PageInfo {
  name: string;
  about: string;
  action: string;
  hint: string;
  sample: string;
}

export const PAGES: Record<PageId, PageInfo> = {
  text: {
    name: "Text and research",
    about: "Send a prompt and read the answer. You can then ask the judge to score it.",
    action: "Send",
    hint: "Ask anything",
    sample: "Explain an API rate limit to a first-year student.",
  },
  chat: {
    name: "Conversation",
    about: "Talk with the model, message by message. It sees what you both said before.",
    action: "Send",
    hint: "Type a message",
    sample: "",
  },
  vision: {
    name: "Image analysis",
    about: "Add a picture and ask about it. Good for checking how well a model reads images.",
    action: "Analyze image",
    hint: "Ask about the image",
    sample: "What is in this picture?",
  },
  imagegen: {
    name: "Image generation",
    about: "Describe an image. Clear details about subject and style give better results.",
    action: "Generate",
    hint: "Describe the image",
    sample: "A paper boat on calm water, black and white.",
  },
  videogen: page("Video generation", "Describe a short clip and play what comes back."),
  videoan: page("Video analysis", "Add a short clip and ask about what happens in it."),
  audio: {
    name: "Audio",
    about: "Add a recording and ask about it, or get it written down.",
    action: "Send",
    hint: "Ask about the recording",
    sample: "Write down what is said in this recording.",
  },
  pdf: page("PDF", "Add a document and ask for a summary, a date or a detail."),
  tools: page("Tool use", "Ask something that needs a tool and see the call the model chooses."),
};

/** The Audio page for models that speak instead of listen. */
const SPEAK: PageInfo = {
  name: "Audio",
  about: 'Type text and hear the model say it. You can also say how: "Say cheerfully: hello".',
  action: "Speak",
  hint: "Type what to say",
  sample: "Welcome to Keyscope.",
};

export const pageFor = (item: Capability): PageInfo =>
  item.mode === "speak" ? SPEAK : PAGES[item.id];

function page(name: string, about: string): PageInfo {
  return { name, about, action: "", hint: "", sample: "" };
}

export const STATUS_TEXT: Record<Status, string> = {
  supported: "Supported",
  not_supported: "Not supported",
  needs_paid_plan: "Needs a paid plan",
  not_verified: "Not yet verified",
  coming_later: "Coming later",
};

/** Short label beside a page name in the menus. */
export const MENU_TEXT: Record<Status, string> = {
  supported: "",
  not_supported: "locked",
  needs_paid_plan: "locked",
  not_verified: "untried",
  coming_later: "later",
};

export const isOpen = (status: Status) => status === "supported" || status === "not_verified";

export function firstOpenPage(capabilities: Capability[]): PageId | undefined {
  const by = (status: Status) => capabilities.find((item) => item.status === status)?.id;
  return by("supported") ?? by("not_verified");
}

/** A real run settles a page that the scan could not. Pages already settled stay as they are. */
export function afterRun(
  capabilities: Capability[],
  id: PageId,
  outcome: "ok" | string,
): Capability[] {
  return capabilities.map((item) => {
    if (item.id !== id || item.status !== "not_verified") return item;
    if (outcome === "ok") return { ...item, status: "supported", reason: "Ready to test." };
    if (outcome === "needs_paid_plan")
      return { ...item, status: outcome, reason: "Needs a paid plan with your provider." };
    if (outcome === "unsupported")
      return { ...item, status: "not_supported", reason: "Not supported by this model." };
    return item;
  });
}
