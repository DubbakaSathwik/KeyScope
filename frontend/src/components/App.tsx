"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  isCancelled,
  toApiError,
  watchLog,
  watchWaking,
  type ApiError,
  type ScanRequest,
  type ScanResult,
} from "@/lib/api";
import { afterRun, type PageId } from "@/lib/capabilities";
import { LOG_SIZE, type LogEntry } from "@/lib/log";
import { detectProvider } from "@/lib/provider";
import {
  forgetModel,
  hasAcceptedTerms,
  lastModel,
  rememberModel,
  rememberTerms,
} from "@/lib/storage";
import { ErrorLog } from "./ErrorLog";
import { Landing } from "@/screens/Landing";
import { Results } from "@/screens/Results";
import { Scan } from "@/screens/Scan";
import { Setup, type Entry } from "@/screens/Setup";
import { Terms } from "@/screens/Terms";
import { Workspace } from "@/screens/Workspace";

type Screen = "landing" | "terms" | "setup" | "scan" | "results" | "work";
interface Place {
  screen: Screen;
  page: PageId;
}

const HOME: Place = { screen: "landing", page: "text" };
const EMPTY: Entry = { apiKey: "", model: "", provider: "", curl: "" };

/** All state lives here, in memory. The key and access code are never written anywhere else. */
export function App() {
  const [place, setPlace] = useState<Place>(HOME);
  const [entry, setEntry] = useState<Entry>(EMPTY);
  const [target, setTarget] = useState<ScanRequest | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [code, setCode] = useState("");
  const [toast, setToast] = useState("");
  const [waking, setWaking] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const request = useRef<AbortController>(null);
  const first = useRef(true);

  useEffect(() => {
    watchWaking(setWaking);
    watchLog((entry) => setLog((now) => [entry, ...now].slice(0, LOG_SIZE)));
    const onBack = (event: PopStateEvent) => {
      request.current?.abort();
      const saved = (event.state as { keyscope?: Place } | null)?.keyscope;
      setPlace(saved ?? HOME);
    };
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("popstate", onBack);
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Move to the top and announce the new screen, except on first load.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [place]);

  /** Browser history holds only the screen and page name. */
  const go = useCallback((screen: Screen, page: PageId = "text", replace = false) => {
    const next = { screen, page };
    const method = replace ? "replaceState" : "pushState";
    window.history[method]({ keyscope: next }, "", window.location.pathname);
    setPlace(next);
  }, []);
  const backToSetup = () => go("setup", "text", true);

  function openSetup() {
    if (!entry.apiKey && !entry.model) {
      const last = lastModel();
      if (last) setEntry({ ...EMPTY, model: last.model, provider: last.provider });
    }
    go("setup");
  }

  async function startScan(request_: ScanRequest) {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setProblem(null);
    setPlace({ screen: "scan", page: "text" }); // Not in history: Back must not restart a scan.
    try {
      const result = await api.scan(request_, current.signal);
      if (current.signal.aborted) return;
      setTarget({ ...request_, model: result.model });
      setScan(result);
      rememberModel(result.provider, result.model);
      go("results");
    } catch (error) {
      if (isCancelled(error) || current.signal.aborted) return;
      setProblem(toApiError(error));
      backToSetup();
    }
  }

  function scanEntry() {
    const provider = entry.provider || detectProvider(entry.apiKey);
    if (!entry.apiKey.trim() || !entry.model.trim()) return setToast("Add a key and a model name");
    if (!provider || provider === "any") return setToast("Choose a provider first");
    void startScan({ provider, api_key: entry.apiKey.trim(), model: entry.model.trim() });
  }

  function clearSession() {
    request.current?.abort();
    setEntry(EMPTY);
    setTarget(null);
    setScan(null);
    setProblem(null);
    setCode("");
    setLog([]);
    forgetModel();
    go("landing");
    setToast("Session cleared");
  }

  const goHome = () => go("landing");
  const changeKey = () => {
    setProblem(null);
    go("setup");
  };
  const rescan = () => target && void startScan(target);
  const errorLog = <ErrorLog log={log} onClear={() => setLog([])} onToast={setToast} />;
  const setup = (
    <Setup
      entry={entry}
      problem={problem}
      errorLog={(problem || entry.provider === "any") && errorLog}
      onToast={setToast}
      code={code}
      onChange={(change) => {
        // A new key may belong to another provider, so an earlier choice is dropped.
        const reset =
          entry.provider !== "any" && change.apiKey !== undefined && detectProvider(change.apiKey);
        setEntry({ ...entry, ...change, ...(reset && { provider: "" as const }) });
      }}
      onCode={setCode}
      onScan={scanEntry}
      onHome={goHome}
      onClear={clearSession}
    />
  );

  function screen() {
    switch (place.screen) {
      case "landing":
        return (
          <Landing
            onHome={goHome}
            onStart={() => (hasAcceptedTerms() ? openSetup() : go("terms"))}
          />
        );
      case "terms":
        return (
          <Terms
            onHome={goHome}
            onAccept={() => {
              rememberTerms();
              openSetup();
            }}
          />
        );
      case "scan":
        return (
          <Scan
            onCancel={() => {
              request.current?.abort();
              backToSetup();
            }}
          />
        );
      case "results":
        if (!scan) return setup;
        return (
          <Results
            scan={scan}
            onHome={goHome}
            onChangeKey={changeKey}
            onRescan={rescan}
            onOpen={(page) => go("work", page)}
          />
        );
      case "work":
        if (!scan || !target) return setup;
        return (
          <Workspace
            scan={scan}
            target={target}
            page={place.page}
            code={code}
            errorLog={errorLog}
            onCode={setCode}
            onOpen={(page) => page !== place.page && go("work", page)}
            onOutcome={(page, outcome) =>
              setScan(
                (now) => now && { ...now, capabilities: afterRun(now.capabilities, page, outcome) },
              )
            }
            onToast={setToast}
            onHome={goHome}
            onRescan={rescan}
            onChangeKey={changeKey}
            onClear={clearSession}
          />
        );
      default:
        return setup;
    }
  }

  return (
    <div className="app">
      <div role="status">{toast && <div className="toast r">{toast}</div>}</div>
      <div role="status">
        {waking && <div className="waking">The server is waking up. This can take a minute.</div>}
      </div>
      {screen()}
    </div>
  );
}
