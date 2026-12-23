import { TopBar } from "@/components/Brand";
import type { ScanResult } from "@/lib/api";
import { PAGES, STATUS_TEXT, firstOpenPage, type PageId } from "@/lib/capabilities";

interface Props {
  scan: ScanResult;
  onHome: () => void;
  onChangeKey: () => void;
  onRescan: () => void;
  onOpen: (page: PageId) => void;
}

export function Results({ scan, onHome, onChangeKey, onRescan, onOpen }: Props) {
  const first = firstOpenPage(scan.capabilities);
  const text = scan.capabilities.find((item) => item.id === "text");
  return (
    <>
      <TopBar onHome={onHome}>
        <button className="t" onClick={onChangeKey}>
          Change key
        </button>
      </TopBar>
      <main className="mid r max-w-[640px]">
        <h1 tabIndex={-1}>Scan results</h1>
        <p className="q">Result for {scan.display_name}</p>
        <div className="note">
          <b>Reading this list</b>
          <p className="q">
            Supported pages are open. Needs a paid plan means your current plan does not include it.
            Not yet verified means it has not been tried, to avoid cost. You can still try it.
          </p>
        </div>
        <ul className="m-0 list-none p-0">
          {scan.capabilities.map((item) => (
            <li className="row r" key={item.id}>
              <span>{PAGES[item.id].name}</span>
              <span className="m">{STATUS_TEXT[item.status]}</span>
            </li>
          ))}
        </ul>
        {first ? (
          <button className="b" onClick={() => onOpen(first)}>
            Open test pages
          </button>
        ) : (
          <>
            <div className="alert">
              <b>No page fits this model yet</b>
              <p>
                {text?.reason}{" "}
                {text?.status === "needs_paid_plan"
                  ? "Try a model that your plan includes."
                  : "To chat or ask questions, choose a model that writes text."}
              </p>
            </div>
            <button className="b" onClick={onChangeKey}>
              Try another model
            </button>
          </>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <button className="t" onClick={onRescan}>
            Re-scan
          </button>
        </div>
      </main>
    </>
  );
}
