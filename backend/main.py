"""FastAPI entrypoint for the Resume Customizer backend."""

import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from customizer import (
    GEMINI_MODEL,
    MAX_JD_LENGTH,
    MIN_JD_LENGTH,
    CustomizationError,
    SectionSelection,
    TailoredResume,
    customize_resume_with_gemini,
)
from exporter import (
    build_safe_filename,
    generate_docx_bytes,
    generate_pdf_bytes,
    generate_txt_bytes,
)
from parser import ResumeParseError, parse_resume_file

# Load local .env with utf-8-sig so Windows UTF-8 BOM does not break variable names.
load_dotenv(dotenv_path=Path(__file__).with_name(".env"), encoding="utf-8-sig")

EXPORT_HANDLERS = {
    "docx": (
        generate_docx_bytes,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    "txt": (
        generate_txt_bytes,
        "text/plain; charset=utf-8",
    ),
    "pdf": (
        generate_pdf_bytes,
        "application/pdf",
    ),
}


class ExportRequest(BaseModel):
    """Payload for exporting a tailored resume as DOCX, TXT, or PDF."""

    format: str
    customized_resume: TailoredResume


def _get_allowed_origins() -> list[str]:
    """Build normalized CORS origin list from FRONTEND_URL plus local dev origins."""
    raw_origins = os.getenv("FRONTEND_URL", "http://localhost:3000")
    origins = {
        origin.strip().rstrip("/")
        for origin in raw_origins.split(",")
        if origin.strip()
    }
    origins.update({"http://localhost:3000", "http://127.0.0.1:3000"})
    return sorted(origins)


app = FastAPI(
    title="Resume Customizer API",
    version="0.3.0",
    description="Backend API for parsing resumes, tailoring with Gemini 2.5 Flash, and exporting DOCX/TXT/PDF.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.get("/health")
def health_check() -> dict[str, object]:
    """Verify service health and basic configuration readiness."""
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    is_configured = bool(gemini_key and gemini_key != "your_gemini_api_key_here")
    return {
        "status": "ok",
        "service": "resume-customizer-api",
        "model": GEMINI_MODEL,
        "gemini_configured": is_configured,
    }


@app.post("/api/parse")
async def parse_resume_endpoint(resume: UploadFile = File(...)) -> dict[str, object]:
    """Accept a PDF or DOCX resume upload and return extracted text and metadata."""
    content = await resume.read()
    try:
        parsed = parse_resume_file(resume.filename, content)
    except ResumeParseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return {
        "filename": resume.filename,
        "size_bytes": len(content),
        "file_type": parsed.file_type,
        "char_count": parsed.char_count,
        "word_count": parsed.word_count,
        "text": parsed.text,
    }


@app.post("/api/customize")
async def customize_resume_endpoint(
    resume: UploadFile = File(...),
    job_description: str = Form(...),
    customize_summary: bool = Form(True),
    customize_skills: bool = Form(True),
    customize_experience: bool = Form(True),
) -> dict[str, object]:
    """Parse an uploaded resume and tailor selected sections to the JD via Gemini 2.5 Flash."""
    cleaned_jd = job_description.strip()
    if len(cleaned_jd) < MIN_JD_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Job Description must be at least {MIN_JD_LENGTH} characters.",
        )
    if len(cleaned_jd) > MAX_JD_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Job Description exceeds the {MAX_JD_LENGTH} character limit.",
        )

    sections = SectionSelection(
        summary=customize_summary,
        skills=customize_skills,
        experience=customize_experience,
    )
    if not (sections.summary or sections.skills or sections.experience):
        raise HTTPException(
            status_code=400,
            detail="Select at least one section (Summary, Skills, or Experience) to customize.",
        )

    content = await resume.read()
    try:
        parsed = parse_resume_file(resume.filename, content)
    except ResumeParseError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    try:
        result = await run_in_threadpool(
            customize_resume_with_gemini,
            parsed.text,
            cleaned_jd,
            sections,
        )
    except CustomizationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return {
        "filename": resume.filename,
        "file_type": parsed.file_type,
        "word_count": parsed.word_count,
        "original_text": parsed.text,
        "sections_customized": {
            "summary": sections.summary,
            "skills": sections.skills,
            "experience": sections.experience,
        },
        "original_match_score": result.original_match_score,
        "tailored_match_score": result.tailored_match_score,
        "match_summary": result.match_summary,
        "missing_keywords": [kw.model_dump() for kw in result.missing_keywords],
        "customized_resume": result.customized_resume.model_dump(),
    }


@app.post("/api/export")
def export_resume_endpoint(request: ExportRequest) -> Response:
    """Export a tailored resume payload as a downloadable DOCX, TXT, or PDF file."""
    fmt = request.format.strip().lower()
    handler = EXPORT_HANDLERS.get(fmt)
    if handler is None:
        raise HTTPException(
            status_code=400,
            detail="Unsupported export format. Choose docx, txt, or pdf.",
        )

    generator, media_type = handler
    payload = generator(request.customized_resume)
    filename = build_safe_filename(request.customized_resume.candidate_name, fmt)

    return Response(
        content=payload,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
