"""Unit tests for Phase 2 Gemini resume customization and validation."""

import os
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

from google.genai import errors as genai_errors

from customizer import (
    CustomizationError,
    CustomizationResult,
    ExperienceItem,
    MissingKeyword,
    SectionSelection,
    TailoredResume,
    customize_resume_with_gemini,
)


def _sample_result() -> CustomizationResult:
    return CustomizationResult(
        original_match_score=64,
        tailored_match_score=86,
        match_summary="Strong Python/FastAPI overlap; tailored bullets emphasize REST APIs and Next.js.",
        missing_keywords=[
            MissingKeyword(
                keyword="Docker",
                suggestion="Mention Docker containerization in your deployment experience if you used it.",
            )
        ],
        customized_resume=TailoredResume(
            candidate_name="Jane Doe",
            contact_info="jane@example.com | github.com/janedoe",
            summary="Full Stack Engineer experienced in Python, FastAPI, and React/Next.js.",
            matched_skills=["Python", "FastAPI", "Next.js"],
            other_skills=["SQL"],
            experience=[
                ExperienceItem(
                    company="Acme Corp",
                    role="Software Engineer",
                    duration="2023 - Present",
                    location="Remote",
                    bullets=["Built scalable FastAPI microservices consumed by a Next.js frontend."],
                )
            ],
            projects=[],
            education=[],
            certifications=[],
        ),
    )


class CustomizerTests(unittest.TestCase):
    """Tests for Gemini 2.5 Flash customizer with mocked SDK responses."""

    def test_missing_api_key_raises_500(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}, clear=False):
            with self.assertRaises(CustomizationError) as ctx:
                customize_resume_with_gemini(
                    "Jane Doe Python Developer",
                    "Looking for a Python FastAPI developer with 2+ years experience.",
                    SectionSelection(),
                )
            self.assertEqual(ctx.exception.status_code, 500)

    @patch("customizer.genai.Client")
    def test_customize_returns_structured_result(self, mock_client_cls: MagicMock) -> None:
        expected = _sample_result()
        mock_response = SimpleNamespace(parsed=expected, text="")
        mock_client_cls.return_value.models.generate_content.return_value = mock_response

        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key-123"}, clear=False):
            result = customize_resume_with_gemini(
                "Jane Doe\nSoftware Engineer at Acme Corp\nPython, FastAPI, Next.js",
                "We are hiring a Full Stack Developer skilled in Next.js, FastAPI, and Python.",
                SectionSelection(summary=True, skills=True, experience=True),
            )

        self.assertEqual(result.original_match_score, 64)
        self.assertEqual(result.tailored_match_score, 86)
        self.assertEqual(result.customized_resume.candidate_name, "Jane Doe")
        self.assertIn("FastAPI", result.customized_resume.matched_skills)

        call_kwargs = mock_client_cls.return_value.models.generate_content.call_args.kwargs
        self.assertEqual(call_kwargs["model"], "gemini-2.5-flash")

    @patch("customizer.genai.Client")
    def test_rate_limit_api_error_maps_to_429(self, mock_client_cls: MagicMock) -> None:
        api_err = genai_errors.APIError(429, {"error": {"message": "Quota exceeded"}}, None)
        mock_client_cls.return_value.models.generate_content.side_effect = api_err

        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key-123"}, clear=False):
            with self.assertRaises(CustomizationError) as ctx:
                customize_resume_with_gemini(
                    "Jane Doe resume content",
                    "Job description with enough characters for testing rate limits.",
                    SectionSelection(),
                )
        self.assertEqual(ctx.exception.status_code, 429)


if __name__ == "__main__":
    unittest.main()
