"""Unit tests for DOCX, TXT, and PDF resume export generators."""

import io
import unittest

import docx
from fastapi import HTTPException
import pymupdf

from customizer import EducationItem, ExperienceItem, ProjectItem, TailoredResume
from exporter import build_safe_filename, generate_docx_bytes, generate_pdf_bytes, generate_txt_bytes
from main import ExportRequest, export_resume_endpoint


def _sample_tailored_resume() -> TailoredResume:
    return TailoredResume(
        candidate_name="Jane Doe",
        contact_info="jane@example.com | +1 555-0100 | github.com/janedoe",
        summary="Full Stack Engineer specializing in FastAPI, Next.js, and Gemini integrations.",
        matched_skills=["Python", "FastAPI", "Next.js", "TypeScript"],
        other_skills=["PostgreSQL", "Git"],
        experience=[
            ExperienceItem(
                company="Acme Systems",
                role="Full Stack Developer",
                duration="2023 - Present",
                location="Remote",
                bullets=[
                    "Designed REST APIs in FastAPI serving 50k+ daily requests.",
                    "Built responsive Next.js App Router interfaces with TypeScript.",
                ],
            )
        ],
        projects=[
            ProjectItem(
                name="Resume Customizer",
                description="AI-assisted resume tailoring tool using Gemini 2.5 Flash.",
                technologies=["Next.js", "FastAPI", "Gemini"],
            )
        ],
        education=[
            EducationItem(
                institution="State University",
                degree="B.Tech in Computer Science",
                year="2022",
            )
        ],
        certifications=["AWS Certified Cloud Practitioner"],
    )


class ExporterTests(unittest.TestCase):
    """Tests for DOCX, TXT, PDF generation and /api/export handler."""

    def test_generate_docx_bytes_roundtrip(self) -> None:
        payload = generate_docx_bytes(_sample_tailored_resume())
        self.assertGreater(len(payload), 1000)

        document = docx.Document(io.BytesIO(payload))
        full_text = "\n".join(p.text for p in document.paragraphs)
        self.assertIn("Jane Doe", full_text)
        self.assertIn("FastAPI", full_text)
        self.assertIn("Acme Systems", full_text)

    def test_generate_txt_bytes(self) -> None:
        payload = generate_txt_bytes(_sample_tailored_resume())
        text = payload.decode("utf-8")
        self.assertIn("Jane Doe", text)
        self.assertIn("PROFESSIONAL SUMMARY", text)
        self.assertIn("Full Stack Developer — Acme Systems", text)

    def test_generate_pdf_bytes_roundtrip(self) -> None:
        payload = generate_pdf_bytes(_sample_tailored_resume())
        self.assertTrue(payload.startswith(b"%PDF"))

        with pymupdf.open(stream=payload, filetype="pdf") as pdf_doc:
            extracted = "\n".join(page.get_text("text") for page in pdf_doc)
        self.assertIn("Jane Doe", extracted)
        self.assertIn("FastAPI", extracted)

    def test_export_endpoint_valid_and_invalid_formats(self) -> None:
        resume = _sample_tailored_resume()
        res = export_resume_endpoint(ExportRequest(format="docx", customized_resume=resume))
        self.assertIn("jane_doe_tailored_resume.docx", res.headers["Content-Disposition"])

        with self.assertRaises(HTTPException) as ctx:
            export_resume_endpoint(ExportRequest(format="rtf", customized_resume=resume))
        self.assertEqual(ctx.exception.status_code, 400)

    def test_build_safe_filename(self) -> None:
        self.assertEqual(build_safe_filename("Jane Doe!", "pdf"), "jane_doe_tailored_resume.pdf")
        self.assertEqual(build_safe_filename("", "txt"), "tailored_resume.txt")


if __name__ == "__main__":
    unittest.main()
