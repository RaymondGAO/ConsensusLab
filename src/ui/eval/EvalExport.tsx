import { useEffect, useMemo, useRef, useState } from "react";
import { rowsToCsv, type CompareSummaryRow, type PowBenchRow, type PosBenchRow, type PbftBenchRow } from "../../engine/benchmarks";
import { datasetFilename, reproductionCommand, seedRange, type Dataset as RawTab, type RunRecord } from "../../engine/benchmarkRun";
import { CollapsibleDrawer } from "../components/CollapsibleDrawer";
import { NumberPopIn } from "../components/NumberPopIn";
import { TermButton, TermSelect, type TermButtonFeedback } from "../components/Term";
import { downloadZip, type ZipEntry } from "./zipCsv";

const RAW_TABS: { value: RawTab; label: string }[] = [
  { value: "compare", label: "compare.csv" },
  { value: "pow", label: "pow.csv" },
  { value: "pos", label: "pos.csv" },
  { value: "pbft", label: "pbft.csv" },
];

function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  compareRows: CompareSummaryRow[];
  powRows: PowBenchRow[];
  posRows: PosBenchRow[];
  pbftRows: PbftBenchRow[];
  compareRun: RunRecord | null;
  suiteRun: RunRecord | null;
  lastElapsedMs: number | null;
}

/** Exports are derived only from completed dataset records. */
export function EvalExport({ compareRows, powRows, posRows, pbftRows, compareRun, suiteRun, lastElapsedMs }: Props) {
  const [rawTab, setRawTab] = useState<RawTab>("compare");
  const [copyStatus, setCopyStatus] = useState<Record<"cli" | "csv", TermButtonFeedback>>({
    cli: "idle",
    csv: "idle",
  });
  const copyTimersRef = useRef<Partial<Record<"cli" | "csv", number>>>({});

  useEffect(() => () => {
    for (const timer of Object.values(copyTimersRef.current)) window.clearTimeout(timer);
  }, []);
  const activeCsv = useMemo(() => {
    if (rawTab === "compare") return rowsToCsv(compareRows);
    if (rawTab === "pow") return rowsToCsv(powRows);
    if (rawTab === "pos") return rowsToCsv(posRows);
    return rowsToCsv(pbftRows);
  }, [rawTab, compareRows, powRows, posRows, pbftRows]);

  const selectedRun = rawTab === "compare" ? compareRun : suiteRun;

  const exportCurrentCsv = () => {
    if (!activeCsv || !selectedRun) return;
    downloadText(datasetFilename(rawTab, selectedRun), activeCsv);
  };

  const exportAllZip = () => {
    const entries: ZipEntry[] = [];
    const add = (name: string, csv: string) => {
      if (csv) entries.push({ name, content: csv });
    };
    add("compare.csv", rowsToCsv(compareRows));
    add("pow.csv", rowsToCsv(powRows));
    add("pos.csv", rowsToCsv(posRows));
    add("pbft.csv", rowsToCsv(pbftRows));
    if (entries.length === 0) return;
    entries.push({ name: "manifest.json", content: JSON.stringify({
      compare: compareRun && { ...compareRun, command: reproductionCommand("compare", compareRun) },
      sweeps: suiteRun && { ...suiteRun, environment: "Fixed scenario presets; comparison controls do not change sweeps" },
    }, null, 2) });
    downloadZip("consensuslab-results.zip", entries);
  };

  const copyText = (key: "cli" | "csv", text: string) => {
    const setResult = (status: TermButtonFeedback) => {
      setCopyStatus((prev) => ({ ...prev, [key]: status }));
      const prevTimer = copyTimersRef.current[key];
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      copyTimersRef.current[key] = window.setTimeout(() => {
        setCopyStatus((prev) => (prev[key] === status ? { ...prev, [key]: "idle" } : prev));
      }, 1600);
    };

    if (!text || !navigator.clipboard?.writeText) {
      setResult("error");
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => setResult("success"),
      () => setResult("error"),
    );
  };

  const cliCmd = selectedRun ? reproductionCommand(rawTab, selectedRun) : "Run this dataset to generate a reproduction command.";
  return (
    <CollapsibleDrawer
      className="eval-dev"
      title={
        <>
          Reproducibility &amp; Raw CSV Data — Completed results ·{" "}
          <NumberPopIn
            value={lastElapsedMs !== null ? `${(lastElapsedMs / 1000).toFixed(2)}s last run` : "standby"}
          />
        </>
      }
    >
      <div className="eval-repro-bar">
        <div className="eval-repro-cmd mono">
          <span className="muted">Reproduce dataset:</span>{" "}
          <code>
            {cliCmd}
          </code>
        </div>
        <div className="eval-repro-actions">
          <TermButton
            variant="ghost"
            morphWidth
            feedback={copyStatus.cli}
            disabled={!selectedRun}
            onClick={() => copyText("cli", cliCmd)}
          >
            {copyStatus.cli === "success" ? "Copied ✓" : copyStatus.cli === "error" ? "Failed ✕" : "Copy CLI"}
          </TermButton>
          <TermButton
            variant="ghost"
            morphWidth
            feedback={copyStatus.csv}
            onClick={() => copyText("csv", activeCsv)}
            disabled={!activeCsv}
          >
            {copyStatus.csv === "success" ? "Copied ✓" : copyStatus.csv === "error" ? "Failed ✕" : "Copy CSV"}
          </TermButton>
          <TermButton
            morphWidth
            onClick={exportCurrentCsv}
            disabled={!activeCsv}
          >
            ↓ Download&nbsp;
            <NumberPopIn value={rawTab} mode="char" />
            .csv
          </TermButton>
          <TermButton onClick={exportAllZip} disabled={!compareRows.length}>
            ↓ Export All (.zip)
          </TermButton>
        </div>
      </div>

      <div className="eval-repro-seeds mono">
        {RAW_TABS.map(({ value, label }) => {
          const run = value === "compare" ? compareRun : suiteRun;
          return <span key={value}>{label}: {run ? `${run.seeds} seeds · ${seedRange(value, run)} · run ${run.id}` : "Not run"}</span>;
        })}
      </div>

      <div className="eval-raw-tabs">
        <TermSelect label="Dataset" options={RAW_TABS} value={rawTab} onChange={setRawTab} />
      </div>

      <pre className="log">{activeCsv || "Run All to generate deterministic CSV rows."}</pre>
    </CollapsibleDrawer>

  );
}
