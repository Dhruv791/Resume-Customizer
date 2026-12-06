"""FastAPI entrypoint for the Resume Customizer backend."""

import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from parser import ResumeParseError, parse_resume_file

# Load local .env with utf-8-sig so Windows UTF-8 BOM does not break variable names.
load_dotenv(dotenv_path=Path(__file__).with_name(".env"), encoding="utf-8-sig")

GEMINI_MODEL = "gemini-2.5-flash"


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
    version="0.1.0",
    description="Backend API for parsing resumes and tailoring them to job descriptions.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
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
