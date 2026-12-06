"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  FolderGit2,
  GraduationCap,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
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

type ExperienceItem = {
  company: string;
  role: string;
  duration: string;
  location: string;
  bullets: string[];
};

type ProjectItem = {
  name: string;
  description: string;
  technologies: string[];
};

type EducationItem = {
  institution: string;
  degree: string;
  year: string;
};

type TailoredResume = {
  candidate_name: string;
  contact_info: string;
  summary: string;
  matched_skills: string[];
  other_skills: string[];
  experience: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  certifications: string[];
};

type MissingKeyword = {
  keyword: string;
  suggestion: string;
};

type CustomizeResponse = {
  filename: string;
  file_type: string;
  word_count: number;
  original_text: string;
  sections_customized: {
    summary: boolean;
    skills: boolean;
    experience: boolean;
  };
  original_match_score: number;
  tailored_match_score: number;
  match_summary: string;
  missing_keywords: MissingKeyword[];
  customized_resume: TailoredResume;
};

type SectionKey = "summary" | "skills" | "experience";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resumeToPlainText(resume: TailoredResume): string {
  const lines: string[] = [];
  if (resume.candidate_name) lines.push(resume.candidate_name);
  if (resume.contact_info) lines.push(resume.contact_info);
  if (lines.length) lines.push("");

  if (resume.summary) {
    lines.push("PROFESSIONAL SUMMARY", resume.summary, "");
  }

  const allSkills = [...resume.matched_skills, ...resume.other_skills];
  if (allSkills.length) {
    lines.push("SKILLS", allSkills.join(" • "), "");
  }

  if (resume.experience.length) {
    lines.push("EXPERIENCE");
    for (const exp of resume.experience) {
      const meta = [exp.duration, exp.location].filter(Boolean).join(" | ");
      lines.push(`${exp.role} — ${exp.company}${meta ? ` (${meta})` : ""}`);
      for (const bullet of exp.bullets) {
        lines.push(`- ${bullet}`);
      }
      lines.push("");
    }
  }

  if (resume.projects.length) {
    lines.push("PROJECTS");
    for (const proj of resume.projects) {
      const tech = proj.technologies.length ? ` [${proj.technologies.join(", ")}]` : "";
      lines.push(`${proj.name}${tech}`);
      if (proj.description) lines.push(`  ${proj.description}`);
    }
    lines.push("");
  }

  if (resume.education.length) {
    lines.push("EDUCATION");
    for (const edu of resume.education) {
      lines.push([edu.degree, edu.institution, edu.year].filter(Boolean).join(" — "));
    }
    lines.push("");
  }

  if (resume.certifications.length) {
    lines.push("CERTIFICATIONS", ...resume.certifications.map((c) => `- ${c}`));
  }

  return lines.join("\n").trim();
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

  const [isCustomizing, setIsCustomizing] = useState(false);
  const [result, setResult] = useState<CustomizeResponse | null>(null);
  const [activeTab, setActiveTab] = useState<"tailored" | "original">("tailored");
  const [copied, setCopied] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"docx" | "txt" | "pdf" | null>(null);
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
    const status = await fetchHealthStatus();
    setHealth(status.data);
    setHealthState(status.online ? "online" : "offline");
  }, [fetchHealthStatus]);

  useEffect(() => {
    let active = true;
    void fetchHealthStatus().then((status) => {
      if (!active) return;
      setHealth(status.data);
      setHealthState(status.online ? "online" : "offline");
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
    setResult(null);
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

  const handleCustomize = async () => {
    setErrorMessage(null);

    if (jobDescription.trim().length < MIN_JD_LENGTH) {
      setErrorMessage(`Please paste a Job Description (at least ${MIN_JD_LENGTH} characters).`);
      return;
    }

    if (!resumeFile) {
      setErrorMessage("Please upload a PDF or DOCX resume first.");
      return;
    }

    if (!sections.summary && !sections.skills && !sections.experience) {
      setErrorMessage("Select at least one section (Summary, Skills, or Experience) to customize.");
      return;
    }

    setIsCustomizing(true);
    try {
      const formData = new FormData();
      formData.append("resume", resumeFile);
      formData.append("job_description", jobDescription.trim());
      formData.append("customize_summary", String(sections.summary));
      formData.append("customize_skills", String(sections.skills));
      formData.append("customize_experience", String(sections.experience));

      const response = await fetch(`${API_URL}/api/customize`, {
        method: "POST",
        body: formData,
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const detail =
          payload && typeof payload.detail === "string"
            ? payload.detail
            : `Customization failed (HTTP ${response.status}).`;
        throw new Error(detail);
      }

      setResult(payload as CustomizeResponse);
      setActiveTab("tailored");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to reach the backend server. Please verify FastAPI is online."
      );
    } finally {
      setIsCustomizing(false);
    }
  };

  const handleCopyPlainText = async () => {
    if (!result) return;
    const text = resumeToPlainText(result.customized_resume);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Unable to copy to clipboard in this browser.");
    }
  };

  const handleDownload = async (format: "docx" | "txt" | "pdf") => {
    if (!result) return;
    setErrorMessage(null);
    setExportingFormat(format);

    try {
      const response = await fetch(`${API_URL}/api/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          customized_resume: result.customized_resume,
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const detail =
          payload && typeof payload.detail === "string"
            ? payload.detail
            : `Export failed (HTTP ${response.status}).`;
        throw new Error(detail);
      }

      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `tailored_resume.${format}`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Failed to download ${format.toUpperCase()} file.`
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const jdLength = jobDescription.trim().length;
  const activeSectionsCount = Object.values(sections).filter(Boolean).length;
  const scoreDelta = result ? result.tailored_match_score - result.original_match_score : 0;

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
                Tailor your resume to any job description with Gemini 2.5 Flash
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
                    setResult(null);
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
            onClick={() => void handleCustomize()}
            disabled={isCustomizing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCustomizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Tailoring Resume with Gemini 2.5 Flash...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Customize Resume
              </>
            )}
          </button>
        </section>

        {/* Right Panel: Match Score + Tailored Resume */}
        <section className="space-y-5 lg:col-span-7">
          {result ? (
            <>
              {/* Match Score Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-indigo-600" />
                    <h2 className="text-base font-semibold text-slate-900">
                      JD Match Score
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">
                        Original
                      </span>
                      <span className="text-lg font-semibold text-slate-700">
                        {result.original_match_score}%
                      </span>
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <div className="text-right">
                      <span className="block text-[11px] font-medium uppercase tracking-wide text-indigo-600">
                        Tailored
                      </span>
                      <span className="text-2xl font-bold text-indigo-600">
                        {result.tailored_match_score}%
                      </span>
                    </div>
                    {scoreDelta > 0 && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                        +{scoreDelta}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                    style={{ width: `${result.tailored_match_score}%` }}
                  />
                </div>

                <p className="mt-3 text-sm text-slate-600">{result.match_summary}</p>
              </div>

              {/* Tailored Resume Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab("tailored")}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                        activeTab === "tailored"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Tailored Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("original")}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                        activeTab === "original"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Original Text ({result.word_count} words)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyPlainText()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    {(["docx", "txt", "pdf"] as const).map((fmt) => {
                      const isExporting = exportingFormat === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => void handleDownload(fmt)}
                          disabled={exportingFormat !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold uppercase text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isExporting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {fmt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeTab === "tailored" ? (
                  <div className="space-y-5 text-sm text-slate-800">
                    {(result.customized_resume.candidate_name ||
                      result.customized_resume.contact_info) && (
                      <div className="border-b border-slate-100 pb-3">
                        {result.customized_resume.candidate_name && (
                          <h3 className="text-xl font-bold text-slate-900">
                            {result.customized_resume.candidate_name}
                          </h3>
                        )}
                        {result.customized_resume.contact_info && (
                          <p className="mt-1 text-xs text-slate-500">
                            {result.customized_resume.contact_info}
                          </p>
                        )}
                      </div>
                    )}

                    {result.customized_resume.summary && (
                      <div>
                        <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          Professional Summary
                        </h4>
                        <p className="leading-relaxed text-slate-700">
                          {result.customized_resume.summary}
                        </p>
                      </div>
                    )}

                    {(result.customized_resume.matched_skills.length > 0 ||
                      result.customized_resume.other_skills.length > 0) && (
                      <div>
                        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          Skills
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {result.customized_resume.matched_skills.map((skill) => (
                            <span
                              key={`matched-${skill}`}
                              className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200"
                            >
                              {skill}
                            </span>
                          ))}
                          {result.customized_resume.other_skills.map((skill) => (
                            <span
                              key={`other-${skill}`}
                              className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.customized_resume.experience.length > 0 && (
                      <div>
                        <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          <Briefcase className="h-3.5 w-3.5" />
                          Experience
                        </h4>
                        <div className="space-y-4">
                          {result.customized_resume.experience.map((exp, idx) => (
                            <div key={`${exp.company}-${idx}`}>
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <p className="font-semibold text-slate-900">
                                  {exp.role}{" "}
                                  <span className="font-normal text-slate-600">
                                    — {exp.company}
                                  </span>
                                </p>
                                {(exp.duration || exp.location) && (
                                  <span className="text-xs text-slate-500">
                                    {[exp.duration, exp.location].filter(Boolean).join(" • ")}
                                  </span>
                                )}
                              </div>
                              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-slate-700">
                                {exp.bullets.map((bullet, bIdx) => (
                                  <li key={bIdx} className="leading-relaxed">
                                    {bullet}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.customized_resume.projects.length > 0 && (
                      <div>
                        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          <FolderGit2 className="h-3.5 w-3.5" />
                          Projects
                        </h4>
                        <div className="space-y-2.5">
                          {result.customized_resume.projects.map((proj, idx) => (
                            <div key={`${proj.name}-${idx}`}>
                              <p className="font-semibold text-slate-900">
                                {proj.name}
                                {proj.technologies.length > 0 && (
                                  <span className="ml-2 text-xs font-normal text-slate-500">
                                    ({proj.technologies.join(", ")})
                                  </span>
                                )}
                              </p>
                              {proj.description && (
                                <p className="mt-0.5 text-slate-700">{proj.description}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.customized_resume.education.length > 0 && (
                      <div>
                        <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          <GraduationCap className="h-3.5 w-3.5" />
                          Education
                        </h4>
                        <div className="space-y-1.5">
                          {result.customized_resume.education.map((edu, idx) => (
                            <p key={`${edu.institution}-${idx}`} className="text-slate-700">
                              <span className="font-medium text-slate-900">
                                {edu.degree || edu.institution}
                              </span>
                              {edu.degree && edu.institution ? ` — ${edu.institution}` : ""}
                              {edu.year ? ` (${edu.year})` : ""}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    {result.customized_resume.certifications.length > 0 && (
                      <div>
                        <h4 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                          <Award className="h-3.5 w-3.5" />
                          Certifications
                        </h4>
                        <ul className="list-disc space-y-1 pl-5 text-slate-700">
                          {result.customized_resume.certifications.map((cert, idx) => (
                            <li key={idx}>{cert}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
                    {result.original_text}
                  </pre>
                )}
              </div>

              {/* Missing Keywords Card */}
              {result.missing_keywords.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
                  <div className="mb-3 flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-amber-600" />
                    <h3 className="text-sm font-semibold text-amber-950">
                      Suggested Missing Keywords
                    </h3>
                  </div>
                  <div className="space-y-2.5">
                    {result.missing_keywords.map((item, idx) => (
                      <div
                        key={`${item.keyword}-${idx}`}
                        className="rounded-lg border border-amber-200/80 bg-white p-3 text-sm"
                      >
                        <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                          {item.keyword}
                        </span>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {item.suggestion}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex min-h-[540px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center shadow-xs">
              <Sparkles className="mb-3 h-10 w-10 text-indigo-200" />
              <p className="text-base font-semibold text-slate-700">
                Your tailored resume will appear here
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Paste a job description, upload your PDF or DOCX resume, choose which sections to
                tailor, and click <strong>Customize Resume</strong>. You&apos;ll see your Match
                Score, tailored sections, and missing keyword suggestions.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
