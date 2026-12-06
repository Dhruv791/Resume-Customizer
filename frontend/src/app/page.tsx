"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MIN_JD_LENGTH = 50;

type HealthResponse = {
  status: string;
  service: string;
  model: string;
  gemini_configured: boolean;
};

type ParseResponse = {
  filename: string;
  size_bytes: number;
  file_type: string;
  char_count: number;
  word_count: number;
  text: string;
};

type SectionKey = "summary" | "skills" | "experience";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function Home() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthState, setHealthState] = useState<"checking" | "online" | "offline">("checking");

  const [jobDescription, setJobDescription] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [sections, setSections] = useState<Record<SectionKey, boolean>>({
    summary: true,
    skills: true,
    experience: true,
  });

  const [isParsing, setIsParsing] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParseResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchHealthStatus = useCallback(async (): Promise<{
    data: HealthResponse | null;
    online: boolean;
  }> => {
    try {
      const response = await fetch(`${API_URL}/health`, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data: HealthResponse = await response.json();
      return { data, online: true };
    } catch {
      return { data: null, online: false };
    }
  }, []);

  const checkBackendHealth = useCallback(async () => {
    setHealthState("checking");
    const result = await fetchHealthStatus();
    setHealth(result.data);
    setHealthState(result.online ? "online" : "offline");
  }, [fetchHealthStatus]);

  useEffect(() => {
    let active = true;
    void fetchHealthStatus().then((result) => {
      if (!active) return;
      setHealth(result.data);
      setHealthState(result.online ? "online" : "offline");
    });
    return () => {
      active = false;
    };
  }, [fetchHealthStatus]);

  const validateAndSelectFile = (file: File | null) => {
    if (!file) return;
    setErrorMessage(null);

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".pdf") && !lowerName.endsWith(".docx")) {
      setErrorMessage("Unsupported file type. Please upload a PDF (.pdf) or Word (.docx) file.");
      return;
    }

    if (file.size === 0) {
      setErrorMessage("The selected file is empty.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorMessage("File size exceeds 5 MB. Please upload a smaller resume.");
      return;
    }

    setResumeFile(file);
    setParsedResult(null);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    validateAndSelectFile(file);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    validateAndSelectFile(file);
  };

  const toggleSection = (key: SectionKey) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExtractPreview = async () => {
    setErrorMessage(null);

    if (!resumeFile) {
      setErrorMessage("Please upload a PDF or DOCX resume first.");
      return;
    }

    if (jobDescription.trim().length < MIN_JD_LENGTH) {
      setErrorMessage(`Please paste a Job Description (at least ${MIN_JD_LENGTH} characters).`);
      return;
    }

    setIsParsing(true);
    try {
      const formData = new FormData();
      formData.append("resume", resumeFile);

      const response = await fetch(`${API_URL}/api/parse`, {
        method: "POST",
        body: formData,
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const detail =
          payload && typeof payload.detail === "string"
            ? payload.detail
            : `Failed to parse resume (HTTP ${response.status}).`;
        throw new Error(detail);
      }

      setParsedResult(payload as ParseResponse);
    } catch (err) {
      setParsedResult(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to reach the backend server. Check that FastAPI is running."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const jdLength = jobDescription.trim().length;
  const activeSectionsCount = Object.values(sections).filter(Boolean).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                Resume Customizer
              </h1>
              <p className="text-xs text-slate-500">
                Phase 1: Upload, Parse &amp; Deployment Verification
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {healthState === "checking" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking backend...
              </span>
            )}
            {healthState === "online" && health && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Backend Online ({health.model}
                {health.gemini_configured ? " ready" : " key missing"})
              </span>
            )}
            {healthState === "offline" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                <AlertCircle className="h-3.5 w-3.5" />
                Backend Offline
              </span>
            )}
            <button
              type="button"
              onClick={() => void checkBackendHealth()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              title="Re-check backend connection"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left Panel: Inputs */}
        <section className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="job-description"
                className="text-sm font-semibold text-slate-800"
              >
                1. Job Description
              </label>
              <span
                className={`text-xs ${
                  jdLength >= MIN_JD_LENGTH ? "text-emerald-600" : "text-slate-400"
                }`}
              >
                {jdLength} / {MIN_JD_LENGTH}+ chars
              </span>
            </div>
            <textarea
              id="job-description"
              rows={8}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the full job description here (requirements, skills, responsibilities)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <span className="mb-2 block text-sm font-semibold text-slate-800">
              2. Upload Resume (PDF or DOCX)
            </span>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
                isDragging
                  ? "border-indigo-500 bg-indigo-50/60"
                  : "border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-slate-50"
              }`}
            >
              <Upload className="mb-2 h-6 w-6 text-indigo-600" />
              <span className="text-sm font-medium text-slate-700">
                Click to upload or drag &amp; drop
              </span>
              <span className="mt-1 text-xs text-slate-500">
                PDF or DOCX up to 5 MB
              </span>
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {resumeFile && (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {resumeFile.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatFileSize(resumeFile.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setResumeFile(null);
                    setParsedResult(null);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  aria-label="Remove uploaded file"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-800">
                3. Sections to Customize
              </span>
              <span className="text-xs text-slate-500">
                {activeSectionsCount} selected
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: "summary", label: "Summary / Objective" },
                  { key: "skills", label: "Relevant Skills" },
                  { key: "experience", label: "Experience Bullets" },
                ] as const
              ).map(({ key, label }) => {
                const enabled = sections[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleSection(key)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      enabled
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleExtractPreview()}
            disabled={isParsing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isParsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting Resume Text...
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                Extract &amp; Preview Resume (Phase 1)
              </>
            )}
          </button>
        </section>

        {/* Right Panel: Output Preview */}
        <section className="lg:col-span-7">
          <div className="flex h-full min-h-[520px] flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Extracted Resume Preview
                </h2>
                <p className="text-xs text-slate-500">
                  Phase 1 verifies upload, PDF/DOCX parsing, and CORS. Phase 2 connects Gemini 2.5 Flash tailoring.
                </p>
              </div>
              {parsedResult && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="rounded-md bg-slate-100 px-2 py-1 font-medium uppercase">
                    {parsedResult.file_type}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-1">
                    {parsedResult.word_count} words
                  </span>
                </div>
              )}
            </div>

            {parsedResult ? (
              <pre className="flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
                {parsedResult.text}
              </pre>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
                <FileText className="mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-600">
                  No parsed resume yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-400">
                  Paste a job description, upload a PDF or DOCX resume, and click{" "}
                  <strong>Extract &amp; Preview Resume</strong> to verify backend parsing.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
