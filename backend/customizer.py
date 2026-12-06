"""Gemini 2.5 Flash integration and structured prompt logic for resume tailoring."""

from dataclasses import dataclass
import os

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, Field

GEMINI_MODEL = "gemini-2.5-flash"
MIN_JD_LENGTH = 50
MAX_JD_LENGTH = 20000

SYSTEM_INSTRUCTION = """You are an expert technical recruiter and executive resume writer.
Your task is to tailor a candidate's resume to a specific Job Description (JD) while remaining 100% truthful to the candidate's actual background.

Strict rules:
1. NEVER fabricate employers, job titles, employment dates, degrees, certifications, metrics, or skills that do not appear in or directly follow from the original resume.
2. Respect the user's Section Customization Toggles:
   - If Summary tailoring is ENABLED: write a crisp, targeted 2-4 sentence professional summary/objective aligned to the JD. If DISABLED: preserve the original summary (or keep it empty if none existed).
   - If Skills tailoring is ENABLED: partition the candidate's real skills into `matched_skills` (skills from the resume that match or strongly relate to the JD, ordered by JD relevance) and `other_skills` (remaining real skills from the resume). If DISABLED: preserve skills as listed in the resume with minimal grouping.
   - If Experience tailoring is ENABLED: reorder and rephrase experience bullets to highlight JD-relevant impact and terminology naturally, keeping facts accurate. If DISABLED: keep original experience roles and bullets substantially unchanged.
3. Preserve candidate name, contact info, projects, education, and certifications accurately from the resume.
4. For `missing_keywords`: identify up to 8 important keywords, tools, or competencies in the JD that are missing or under-emphasized in the resume, with a brief honest suggestion on where to add each *only if the candidate actually has that experience*.
5. For `original_match_score` and `tailored_match_score` (integers 0-100): score honestly based on overlap of required skills, domain, and seniority. Do not inflate scores when core JD requirements are missing."""


class CustomizationError(Exception):
    """Raised when resume customization fails validation or LLM invocation."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass(frozen=True)
class SectionSelection:
    """Boolean toggles specifying which resume sections Gemini should tailor."""

    summary: bool = True
    skills: bool = True
    experience: bool = True


class ExperienceItem(BaseModel):
    company: str = Field(description="Company or organization name from the resume.")
    role: str = Field(description="Job title or role from the resume.")
    duration: str = Field(default="", description="Employment dates if present, else empty string.")
    location: str = Field(default="", description="Location if present, else empty string.")
    bullets: list[str] = Field(default_factory=list, description="Achievement bullets for this role.")


class ProjectItem(BaseModel):
    name: str = Field(description="Project name.")
    description: str = Field(default="", description="Concise project summary.")
    technologies: list[str] = Field(default_factory=list, description="Technologies used.")


class EducationItem(BaseModel):
    institution: str = Field(description="School or university name.")
    degree: str = Field(default="", description="Degree or program.")
    year: str = Field(default="", description="Graduation year or date range.")


class TailoredResume(BaseModel):
    candidate_name: str = Field(default="", description="Candidate full name from the resume.")
    contact_info: str = Field(
        default="",
        description="Single-line contact info (email, phone, LinkedIn/GitHub/location) from the resume.",
    )
    summary: str = Field(default="", description="Professional summary or objective.")
    matched_skills: list[str] = Field(
        default_factory=list,
        description="Skills from the candidate's resume that directly match the Job Description.",
    )
    other_skills: list[str] = Field(
        default_factory=list,
        description="Other valid skills from the candidate's resume.",
    )
    experience: list[ExperienceItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)


class MissingKeyword(BaseModel):
    keyword: str = Field(description="Important JD keyword or skill absent from the resume.")
    suggestion: str = Field(
        description="Brief actionable tip on how/where to include it if true to the candidate's experience."
    )


class CustomizationResult(BaseModel):
    original_match_score: int = Field(
        ge=0, le=100, description="Estimated 0-100 match score of the original resume against the JD."
    )
    tailored_match_score: int = Field(
        ge=0, le=100, description="Estimated 0-100 match score after tailoring the enabled sections."
    )
    match_summary: str = Field(
        description="1-2 sentence explanation of how well the resume matches the JD and key improvements made."
    )
    missing_keywords: list[MissingKeyword] = Field(default_factory=list)
    customized_resume: TailoredResume


def _build_user_prompt(
    resume_text: str,
    job_description: str,
    sections: SectionSelection,
) -> str:
    """Build the structured prompt combining section toggles, JD, and resume text."""
    return (
        "SECTION CUSTOMIZATION TOGGLES:\n"
        f"- Summary / Objective tailoring: {'ENABLED' if sections.summary else 'DISABLED (preserve original)'}\n"
        f"- Skills highlighting & ordering: {'ENABLED' if sections.skills else 'DISABLED (preserve original)'}\n"
        f"- Experience bullet tailoring: {'ENABLED' if sections.experience else 'DISABLED (preserve original)'}\n\n"
        "JOB DESCRIPTION:\n"
        f"\"\"\"\n{job_description.strip()}\n\"\"\"\n\n"
        "CANDIDATE RESUME TEXT:\n"
        f"\"\"\"\n{resume_text.strip()}\n\"\"\"\n"
    )


def _clamp_score(value: int) -> int:
    return max(0, min(100, int(value)))


def customize_resume_with_gemini(
    resume_text: str,
    job_description: str,
    sections: SectionSelection,
) -> CustomizationResult:
    """Call Gemini 2.5 Flash directly and return a validated CustomizationResult."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise CustomizationError(
            status_code=500,
            detail="Gemini API key is not configured on the server.",
        )

    client = genai.Client(api_key=api_key)
    prompt = _build_user_prompt(resume_text, job_description, sections)

    try:
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=0.3,
                response_mime_type="application/json",
                response_schema=CustomizationResult,
            ),
        )
    except genai_errors.APIError as exc:
        code = getattr(exc, "code", None)
        if code == 429:
            raise CustomizationError(
                status_code=429,
                detail="Gemini API rate limit reached. Please wait a few seconds and try again.",
            ) from exc
        if code in (401, 403):
            raise CustomizationError(
                status_code=502,
                detail="Gemini API authentication failed. Please verify the configured API key.",
            ) from exc
        raise CustomizationError(
            status_code=502,
            detail=f"Gemini API request failed (status {code or 'unknown'}). Please try again.",
        ) from exc
    except Exception as exc:
        raise CustomizationError(
            status_code=502,
            detail="Unable to reach Gemini API right now. Please try again shortly.",
        ) from exc

    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, CustomizationResult):
        result = parsed
    else:
        raw_text = (getattr(response, "text", None) or "").strip()
        if not raw_text:
            raise CustomizationError(
                status_code=502,
                detail="Gemini returned an empty response. Please try again.",
            )
        try:
            result = CustomizationResult.model_validate_json(raw_text)
        except Exception as exc:
            raise CustomizationError(
                status_code=502,
                detail="Gemini returned an unexpected format. Please try again.",
            ) from exc

    result.original_match_score = _clamp_score(result.original_match_score)
    result.tailored_match_score = _clamp_score(result.tailored_match_score)
    return result
