"""Unit and endpoint tests for Phase 1 resume parsing and health check."""

import io
import unittest

import docx
import pymupdf

from main import health_check
from parser import MAX_FILE_SIZE_BYTES, ResumeParseError, parse_resume_file


def _build_pdf_bytes(text: str) -> bytes:
    """Create a minimal in-memory PDF document containing the given text."""
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), text)
    return pdf.tobytes()


def _build_docx_bytes(paragraphs: list[str], table_rows: list[list[str]] | None = None) -> bytes:
    """Create a minimal in-memory DOCX document with paragraphs and optional table."""
    document = docx.Document()
    for line in paragraphs:
        document.add_paragraph(line)
    if table_rows:
        table = document.add_table(rows=len(table_rows), cols=len(table_rows[0]))
        for r_idx, row in enumerate(table_rows):
            for c_idx, value in enumerate(row):
                table.cell(r_idx, c_idx).text = value
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


class PhaseOneTests(unittest.TestCase):
    """Tests for health check and PDF/DOCX resume parsing."""

    def test_health_endpoint(self) -> None:
        payload = health_check()
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["model"], "gemini-2.5-flash")
        self.assertIn("gemini_configured", payload)

    def test_parse_valid_pdf(self) -> None:
        pdf_bytes = _build_pdf_bytes(
            "Jane Doe\nSenior Python Developer\nSkills: FastAPI, Next.js, PostgreSQL"
        )
        parsed = parse_resume_file("jane_resume.pdf", pdf_bytes)
        self.assertEqual(parsed.file_type, "pdf")
        self.assertIn("FastAPI", parsed.text)
        self.assertGreater(parsed.word_count, 5)

    def test_parse_valid_docx_with_table(self) -> None:
        docx_bytes = _build_docx_bytes(
            paragraphs=["John Smith", "Full Stack Engineer with 4 years of experience."],
            table_rows=[["Python", "TypeScript", "Docker"]],
        )
        parsed = parse_resume_file("john_resume.docx", docx_bytes)
        self.assertEqual(parsed.file_type, "docx")
        self.assertIn("John Smith", parsed.text)
        self.assertIn("TypeScript", parsed.text)

    def test_rejects_unsupported_file_type(self) -> None:
        with self.assertRaises(ResumeParseError) as ctx:
            parse_resume_file("resume.txt", b"Plain text resume content here.")
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("Unsupported file type", ctx.exception.detail)

    def test_rejects_oversized_file(self) -> None:
        oversized = b"x" * (MAX_FILE_SIZE_BYTES + 1)
        with self.assertRaises(ResumeParseError) as ctx:
            parse_resume_file("big.pdf", oversized)
        self.assertEqual(ctx.exception.status_code, 413)

    def test_rejects_empty_pdf_text(self) -> None:
        empty_pdf = _build_pdf_bytes("")
        with self.assertRaises(ResumeParseError) as ctx:
            parse_resume_file("scanned.pdf", empty_pdf)
        self.assertEqual(ctx.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
