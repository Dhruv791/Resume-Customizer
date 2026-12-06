"""Resume export generators for DOCX, TXT, and PDF formats."""

import html
import io
import re

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
import pymupdf

from customizer import TailoredResume

SUPPORTED_EXPORT_FORMATS = {"docx", "txt", "pdf"}


def build_safe_filename(candidate_name: str, export_format: str) -> str:
    """Create a clean download filename from the candidate name and format."""
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", candidate_name.strip()).strip("_").lower()
    base = f"{slug}_tailored_resume" if slug else "tailored_resume"
    return f"{base}.{export_format}"


def _add_section_heading(doc: docx.Document, title: str) -> None:
    """Add a clean, ATS-friendly section heading to a DOCX document."""
    heading = doc.add_paragraph()
    heading.paragraph_format.space_before = Pt(10)
    heading.paragraph_format.space_after = Pt(4)
    run = heading.add_run(title.upper())
    run.bold = True
    run.font.size = Pt(10.5)
    run.font.color.rgb = RGBColor(49, 46, 129)


def generate_docx_bytes(resume: TailoredResume) -> bytes:
    """Render a TailoredResume into a formatted DOCX byte payload."""
    doc = docx.Document()
    for section in doc.sections:
        section.top_margin = Inches(0.6)
        section.bottom_margin = Inches(0.6)
        section.left_margin = Inches(0.7)
        section.right_margin = Inches(0.7)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(10.5)

    if resume.candidate_name:
        name_para = doc.add_paragraph()
        name_para.alignment = WD_ALIGN_PARAGRAPH.LEFT
        name_para.paragraph_format.space_after = Pt(2)
        name_run = name_para.add_run(resume.candidate_name)
        name_run.bold = True
        name_run.font.size = Pt(18)
        name_run.font.color.rgb = RGBColor(15, 23, 42)

    if resume.contact_info:
        contact_para = doc.add_paragraph()
        contact_para.paragraph_format.space_after = Pt(6)
        contact_run = contact_para.add_run(resume.contact_info)
        contact_run.font.size = Pt(9.5)
        contact_run.font.color.rgb = RGBColor(71, 85, 105)

    if resume.summary:
        _add_section_heading(doc, "Professional Summary")
        summary_para = doc.add_paragraph(resume.summary)
        summary_para.paragraph_format.space_after = Pt(4)

    all_skills = [*resume.matched_skills, *resume.other_skills]
    if all_skills:
        _add_section_heading(doc, "Skills")
        if resume.matched_skills:
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(2)
            label = p.add_run("Core / Role-Aligned: ")
            label.bold = True
            p.add_run(", ".join(resume.matched_skills))
        if resume.other_skills:
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(4)
            if resume.matched_skills:
                label = p.add_run("Additional Skills: ")
                label.bold = True
            p.add_run(", ".join(resume.other_skills))

    if resume.experience:
        _add_section_heading(doc, "Experience")
        for exp in resume.experience:
            header = doc.add_paragraph()
            header.paragraph_format.space_before = Pt(4)
            header.paragraph_format.space_after = Pt(2)
            role_run = header.add_run(f"{exp.role} — {exp.company}")
            role_run.bold = True
            meta = " | ".join(part for part in [exp.duration, exp.location] if part)
            if meta:
                meta_run = header.add_run(f"  ({meta})")
                meta_run.font.size = Pt(9.5)
                meta_run.font.color.rgb = RGBColor(100, 116, 139)

            for bullet in exp.bullets:
                bullet_para = doc.add_paragraph(style="List Bullet")
                bullet_para.paragraph_format.space_after = Pt(2)
                bullet_para.add_run(bullet)

    if resume.projects:
        _add_section_heading(doc, "Projects")
        for proj in resume.projects:
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(3)
            p.paragraph_format.space_after = Pt(2)
            title_run = p.add_run(proj.name)
            title_run.bold = True
            if proj.technologies:
                tech_run = p.add_run(f" ({', '.join(proj.technologies)})")
                tech_run.font.size = Pt(9.5)
                tech_run.font.color.rgb = RGBColor(100, 116, 139)
            if proj.description:
                desc = doc.add_paragraph(proj.description)
                desc.paragraph_format.space_after = Pt(2)

    if resume.education:
        _add_section_heading(doc, "Education")
        for edu in resume.education:
            parts = [part for part in [edu.degree, edu.institution, edu.year] if part]
            p = doc.add_paragraph(" — ".join(parts))
            p.paragraph_format.space_after = Pt(2)

    if resume.certifications:
        _add_section_heading(doc, "Certifications")
        for cert in resume.certifications:
            p = doc.add_paragraph(style="List Bullet")
            p.paragraph_format.space_after = Pt(2)
            p.add_run(cert)

    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def generate_txt_bytes(resume: TailoredResume) -> bytes:
    """Render a TailoredResume into a clean UTF-8 plain-text byte payload."""
    lines: list[str] = []
    if resume.candidate_name:
        lines.append(resume.candidate_name)
    if resume.contact_info:
        lines.append(resume.contact_info)
    if lines:
        lines.append("")

    if resume.summary:
        lines.extend(["PROFESSIONAL SUMMARY", resume.summary, ""])

    all_skills = [*resume.matched_skills, *resume.other_skills]
    if all_skills:
        lines.append("SKILLS")
        if resume.matched_skills:
            lines.append(f"Core / Role-Aligned: {', '.join(resume.matched_skills)}")
        if resume.other_skills:
            prefix = "Additional Skills: " if resume.matched_skills else ""
            lines.append(f"{prefix}{', '.join(resume.other_skills)}")
        lines.append("")

    if resume.experience:
        lines.append("EXPERIENCE")
        for exp in resume.experience:
            meta = " | ".join(part for part in [exp.duration, exp.location] if part)
            header = f"{exp.role} — {exp.company}" + (f" ({meta})" if meta else "")
            lines.append(header)
            for bullet in exp.bullets:
                lines.append(f"- {bullet}")
            lines.append("")

    if resume.projects:
        lines.append("PROJECTS")
        for proj in resume.projects:
            tech = f" ({', '.join(proj.technologies)})" if proj.technologies else ""
            lines.append(f"{proj.name}{tech}")
            if proj.description:
                lines.append(f"  {proj.description}")
        lines.append("")

    if resume.education:
        lines.append("EDUCATION")
        for edu in resume.education:
            parts = [part for part in [edu.degree, edu.institution, edu.year] if part]
            lines.append(" — ".join(parts))
        lines.append("")

    if resume.certifications:
        lines.append("CERTIFICATIONS")
        for cert in resume.certifications:
            lines.append(f"- {cert}")

    return ("\n".join(lines).strip() + "\n").encode("utf-8")


def _esc(value: str) -> str:
    return html.escape(value, quote=True)


def generate_pdf_bytes(resume: TailoredResume) -> bytes:
    """Render a TailoredResume into a clean multi-page PDF using PyMuPDF Story."""
    parts: list[str] = [
        """
        <style>
          body { font-family: sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.42; }
          h1 { font-size: 17pt; color: #0f172a; margin: 0 0 2pt 0; }
          .contact { font-size: 9pt; color: #475569; margin: 0 0 10pt 0; }
          h2 { font-size: 10pt; color: #312e81; text-transform: uppercase; letter-spacing: 0.5pt;
               border-bottom: 1pt solid #cbd5e1; padding-bottom: 2pt; margin: 10pt 0 5pt 0; }
          p { margin: 0 0 4pt 0; }
          .role { font-weight: bold; color: #0f172a; margin: 5pt 0 2pt 0; }
          .meta { font-weight: normal; font-size: 9pt; color: #64748b; }
          ul { margin: 2pt 0 5pt 14pt; padding: 0; }
          li { margin: 0 0 2pt 0; }
        </style>
        """
    ]

    if resume.candidate_name:
        parts.append(f"<h1>{_esc(resume.candidate_name)}</h1>")
    if resume.contact_info:
        parts.append(f"<p class='contact'>{_esc(resume.contact_info)}</p>")

    if resume.summary:
        parts.append(f"<h2>Professional Summary</h2><p>{_esc(resume.summary)}</p>")

    if resume.matched_skills or resume.other_skills:
        parts.append("<h2>Skills</h2>")
        if resume.matched_skills:
            parts.append(
                f"<p><b>Core / Role-Aligned:</b> {_esc(', '.join(resume.matched_skills))}</p>"
            )
        if resume.other_skills:
            label = "<b>Additional Skills:</b> " if resume.matched_skills else ""
            parts.append(f"<p>{label}{_esc(', '.join(resume.other_skills))}</p>")

    if resume.experience:
        parts.append("<h2>Experience</h2>")
        for exp in resume.experience:
            meta = " | ".join(part for part in [exp.duration, exp.location] if part)
            meta_html = f" <span class='meta'>({_esc(meta)})</span>" if meta else ""
            parts.append(f"<p class='role'>{_esc(exp.role)} — {_esc(exp.company)}{meta_html}</p>")
            if exp.bullets:
                items = "".join(f"<li>{_esc(b)}</li>" for b in exp.bullets)
                parts.append(f"<ul>{items}</ul>")

    if resume.projects:
        parts.append("<h2>Projects</h2>")
        for proj in resume.projects:
            tech = f" <span class='meta'>({_esc(', '.join(proj.technologies))})</span>" if proj.technologies else ""
            parts.append(f"<p class='role'>{_esc(proj.name)}{tech}</p>")
            if proj.description:
                parts.append(f"<p>{_esc(proj.description)}</p>")

    if resume.education:
        parts.append("<h2>Education</h2>")
        for edu in resume.education:
            line = " — ".join(part for part in [edu.degree, edu.institution, edu.year] if part)
            parts.append(f"<p>{_esc(line)}</p>")

    if resume.certifications:
        parts.append("<h2>Certifications</h2>")
        items = "".join(f"<li>{_esc(c)}</li>" for c in resume.certifications)
        parts.append(f"<ul>{items}</ul>")

    html_content = "".join(parts)
    buffer = io.BytesIO()
    story = pymupdf.Story(html=html_content)
    writer = pymupdf.DocumentWriter(buffer)
    mediabox = pymupdf.paper_rect("letter")
    where = mediabox + (42, 42, -42, -42)

    more = True
    while more:
        device = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(device, None)
        writer.end_page()

    writer.close()
    return buffer.getvalue()
