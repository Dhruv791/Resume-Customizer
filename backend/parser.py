"""Resume file validation and text extraction for PDF and DOCX uploads."""

from dataclasses import dataclass
import io
from pathlib import Path
import re

import docx
import pymupdf

MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_EXTENSIONS = {".pdf", ".docx"}
MIN_EXTRACTED_CHARS = 30


class ResumeParseError(Exception):
    """Raised when an uploaded resume cannot be validated or parsed."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass(frozen=True)
class ParsedResume:
    """Extracted text and metadata from a parsed resume file."""

    file_type: str
    text: str
    char_count: int
    word_count: int


def _normalize_text(raw_text: str) -> str:
    """Collapse excessive whitespace while preserving section line breaks."""
    lines = [line.rstrip() for line in raw_text.replace("\r\n", "\n").split("\n")]
    joined = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", joined).strip()


def _extract_pdf_text(content: bytes) -> str:
    """Extract text from a PDF byte payload using PyMuPDF."""
    try:
        with pymupdf.open(stream=content, filetype="pdf") as pdf_doc:
            pages = [page.get_text("text") for page in pdf_doc]
    except Exception as exc:
        raise ResumeParseError(
            status_code=422,
            detail="Unable to read the PDF file. Please verify it is not corrupted or password-protected.",
        ) from exc

    return "\n\n".join(page.strip() for page in pages if page and page.strip())


def _extract_docx_text(content: bytes) -> str:
    """Extract text from paragraphs and tables in a DOCX byte payload."""
    try:
        document = docx.Document(io.BytesIO(content))
    except Exception as exc:
        raise ResumeParseError(
            status_code=422,
            detail="Unable to read the DOCX file. Please verify it is a valid Word document.",
        ) from exc

    chunks: list[str] = []
    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if text:
            chunks.append(text)

    for table in document.tables:
        for row in table.rows:
            seen_cells: set[str] = set()
            row_values: list[str] = []
            for cell in row.cells:
                cell_text = " ".join(p.text.strip() for p in cell.paragraphs if p.text.strip())
                if cell_text and cell_text not in seen_cells:
                    seen_cells.add(cell_text)
                    row_values.append(cell_text)
            if row_values:
                chunks.append(" | ".join(row_values))

    return "\n".join(chunks)


def parse_resume_file(filename: str | None, content: bytes) -> ParsedResume:
    """Validate and extract readable text from an uploaded PDF or DOCX resume."""
    if not filename:
        raise ResumeParseError(status_code=400, detail="No resume file was provided.")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeParseError(
            status_code=400,
            detail="Unsupported file type. Please upload a PDF (.pdf) or Word (.docx) file.",
        )

    if not content:
        raise ResumeParseError(status_code=400, detail="The uploaded file is empty.")

    if len(content) > MAX_FILE_SIZE_BYTES:
        raise ResumeParseError(
            status_code=413,
            detail="File size exceeds the 5 MB limit. Please upload a smaller resume.",
        )

    raw_text = _extract_pdf_text(content) if ext == ".pdf" else _extract_docx_text(content)
    normalized = _normalize_text(raw_text)

    if len(normalized) < MIN_EXTRACTED_CHARS:
        raise ResumeParseError(
            status_code=422,
            detail=(
                "Could not extract enough readable text from this file. "
                "If it is a scanned image PDF, please upload a text-based PDF or DOCX."
            ),
        )

    return ParsedResume(
        file_type=ext.lstrip("."),
        text=normalized,
        char_count=len(normalized),
        word_count=len(normalized.split()),
    )
