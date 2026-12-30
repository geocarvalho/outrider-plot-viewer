import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getAllPlots,
  getAllSampleOutliers,
  IS_DEMO,
  SAMPLE_OUTLIER_PAGE_SIZE,
  searchGenes,
  type GeneHit,
  type PlotData,
  type SampleOutlier,
} from "./api";
import { GenePlot } from "./GenePlot";
import { OutliersPerSample } from "./OutliersPerSample";
import { SampleOutlierTable } from "./SampleOutlierTable";
import { SampleVolcano } from "./SampleVolcano";
import "./App.css";

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export default function App() {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GeneHit[]>([]);
  const [plots, setPlots] = useState<PlotData[]>([]);
  const [geneTitle, setGeneTitle] = useState("");
  const [loadingPlot, setLoadingPlot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHits, setShowHits] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const plotsRef = useRef<HTMLDivElement>(null);
  const scrollToPlots = useRef(false);

  const [sampleQuery, setSampleQuery] = useState("");
  const [sampleOutliers, setSampleOutliers] = useState<SampleOutlier[] | null>(null);
  const [sampleTotal, setSampleTotal] = useState(0);
  const [sampleOffset, setSampleOffset] = useState(0);
  const [sampleTitle, setSampleTitle] = useState("");
  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleSearched, setSampleSearched] = useState(false);

  const debouncedQuery = useDebounced(query, 250);

  useEffect(() => {
    if (debouncedQuery.trim().length < 1) {
      setHits([]);
      return;
    }
    searchGenes(debouncedQuery)
      .then(setHits)
      .catch((err: Error) => setError(err.message));
  }, [debouncedQuery]);

  const loadGene = useCallback(async (gene: string, keepSampleTable = false) => {
    if (!gene.trim()) return;
    setLoadingPlot(true);
    setError(null);
    setShowHits(false);
    if (!keepSampleTable) {
      setSampleSearched(false);
      setSampleOutliers(null);
      setSampleTotal(0);
      setSampleOffset(0);
      setSampleTitle("");
      setSampleQuery("");
    }
    try {
      const results = await getAllPlots(gene);
      const found = results.find((r) => !r.missing);
      setPlots(results);
      setGeneTitle(found?.geneName || found?.geneId || gene);
      setQuery(found?.geneName || found?.geneId || gene);
    } catch (err) {
      setPlots([]);
      setGeneTitle("");
      setError(err instanceof Error ? err.message : "Failed to load plots");
    } finally {
      setLoadingPlot(false);
    }
  }, []);

  const loadSample = useCallback(async (sample: string) => {
    if (!sample.trim()) return;
    setLoadingSample(true);
    setError(null);
    setSampleSearched(true);
    setSampleOffset(0);
    setPlots([]);
    setGeneTitle("");
    setQuery("");
    setShowHits(false);
    try {
      const results = await getAllSampleOutliers(sample);
      setSampleOutliers(results.rows);
      setSampleTotal(results.total ?? results.rows.length);
      setSampleTitle(sample.trim());
      setSampleQuery(sample.trim());
    } catch (err) {
      setSampleOutliers([]);
      setSampleTotal(0);
      setSampleOffset(0);
      setSampleTitle(sample.trim());
      setError(err instanceof Error ? err.message : "Failed to load sample outliers");
    } finally {
      setLoadingSample(false);
    }
  }, []);

  const openSample = useCallback(
    (sampleId: string) => {
      window.scrollTo(0, 0);
      void loadSample(sampleId);
    },
    [loadSample],
  );

  const showOverview = useCallback(() => {
    setQuery("");
    setPlots([]);
    setGeneTitle("");
    setError(null);
    setSampleQuery("");
    setSampleSearched(false);
    setSampleOutliers(null);
    setSampleTitle("");
  }, []);

  // After a click in the volcano plot, bring the rank plots below into view.
  useEffect(() => {
    if (!scrollToPlots.current) return;
    scrollToPlots.current = false;
    plotsRef.current?.scrollIntoView();
  }, [plots]);

  const samplePageRows = useMemo(() => {
    if (!sampleOutliers) return [];
    return sampleOutliers.slice(
      sampleOffset,
      sampleOffset + SAMPLE_OUTLIER_PAGE_SIZE,
    );
  }, [sampleOutliers, sampleOffset]);

  const changeSamplePage = useCallback((offset: number) => {
    setSampleOffset(offset);
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowHits(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <h1>OUTRIDER Gene Plot Viewer</h1>
        <p>Expression-rank plots for OUTRIDER outlier results across all datasets</p>
        {(sampleSearched || plots.length > 0) && (
          <button type="button" className="overview-button" onClick={showOverview}>
            Back to overview
          </button>
        )}
      </header>

      {IS_DEMO && (
        <aside className="demo-banner">
          <p>
            <strong>Demo with synthetic data.</strong> Every sample and value here is
            randomly generated. Nothing comes from a real person, and gene results have
            no biological meaning. Only a selection of genes is included.
          </p>
          <div className="demo-examples">
            <button type="button" onClick={() => void loadGene("BAG3")}>
              Try gene BAG3
            </button>
            <button type="button" onClick={() => void loadSample("DEMO-001")}>
              Try sample DEMO-001
            </button>
          </div>
        </aside>
      )}

      <section className="controls">
        <div className="search" ref={searchRef}>
          <label>
            Gene
            <input
              type="text"
              value={query}
              placeholder="Gene symbol or Ensembl ID"
              onChange={(e) => {
                setQuery(e.target.value);
                setShowHits(true);
              }}
              onFocus={() => setShowHits(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  void loadGene(query);
                }
              }}
            />
          </label>
          <button
            type="button"
            disabled={!query.trim() || loadingPlot}
            onClick={() => void loadGene(query)}
          >
            {loadingPlot ? "Loading…" : "Plot"}
          </button>
          {showHits && hits.length > 0 && (
            <ul className="suggestions">
              {hits.map((hit) => (
                <li key={hit.gene_id}>
                  <button
                    type="button"
                    onClick={() => void loadGene(hit.gene_name || hit.gene_id)}
                  >
                    <span className="gene-name">{hit.gene_name || hit.gene_id}</span>
                    <span className="gene-id">{hit.gene_id}</span>
                    {hit.n_datasets != null && hit.n_datasets > 0 && (
                      <span className="dataset-badge">
                        {hit.n_datasets} dataset{hit.n_datasets === 1 ? "" : "s"}
                      </span>
                    )}
                    {hit.n_outliers > 0 && (
                      <span className="outlier-badge">
                        {hit.n_outliers} outlier{hit.n_outliers === 1 ? "" : "s"}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="search sample-search">
          <label>
            Sample
            <input
              type="text"
              value={sampleQuery}
              placeholder="Sample ID prefix (e.g. DEMO-001)"
              onChange={(e) => setSampleQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && sampleQuery.trim()) {
                  void loadSample(sampleQuery);
                }
              }}
            />
          </label>
          <button
            type="button"
            disabled={!sampleQuery.trim() || loadingSample}
            onClick={() => void loadSample(sampleQuery)}
          >
            {loadingSample ? "Loading…" : "Search"}
          </button>
        </div>
      </section>

      {error && <div className="error">{error}</div>}

      <main>
        {sampleSearched && sampleTitle && !loadingSample && (
          <SampleVolcano
            key={sampleTitle}
            sampleQuery={sampleTitle}
            onSelectGene={(gene) => {
              scrollToPlots.current = true;
              void loadGene(gene, true);
            }}
          />
        )}

        {sampleSearched && sampleTitle && !loadingSample && (
          <OutliersPerSample highlight={sampleTitle} onSelectSample={openSample} />
        )}

        {sampleSearched && sampleOutliers !== null && (
          <SampleOutlierTable
            sampleQuery={sampleTitle}
            rows={samplePageRows}
            total={sampleTotal}
            limit={SAMPLE_OUTLIER_PAGE_SIZE}
            offset={sampleOffset}
            loading={loadingSample}
            onSelectGene={(gene) => void loadGene(gene, true)}
            onPageChange={changeSamplePage}
            onDownloadError={(message) => setError(message)}
          />
        )}

        {plots.length > 0 ? (
          <div className="plot-stack" ref={plotsRef}>
            <h2 className="gene-title">{geneTitle}</h2>
            <p className="plot-hint">
              Observed vs expected counts: dots on the dashed line have the count the model
              expected for that sample. Dots far below or above it are under- or
              over-expressed. QQ plots: grey dots near the dashed line and inside the shaded 95% band mean
              the p-values behave as expected. Many grey dots outside the band suggest the
              model fits this gene poorly, so treat its outliers with caution.
            </p>
            {plots.map((plot) => (
              <GenePlot
                key={plot.dataset}
                data={plot}
                datasetLabel={plot.datasetLabel}
              />
            ))}
          </div>
        ) : (
          !sampleSearched && (
            <>
              <div className="placeholder">
                Search for a gene or sample to view expression-rank plots across all
                datasets.
              </div>
              <OutliersPerSample onSelectSample={openSample} />
            </>
          )
        )}
      </main>
    </div>
  );
}
