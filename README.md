# Resume Customizer

A web app that takes your resume (PDF or DOCX) and a job description, then uses Google's Gemini 2.5 Flash model to rewrite and reorder your resume content so it fits the role better. You can preview the tailored version, check the match score, see missing keywords, and download the result as DOCX, TXT, or PDF.

## What it does

- Accepts a job description (minimum 50 characters) and a PDF or DOCX resume (up to 5 MB).
- Extracts text from the uploaded file on the backend (`pymupdf` for PDFs, `python-docx` for Word documents).
- Lets you toggle which sections to rewrite: Summary, Skills, and Experience.
- Sends the resume text and job description to Gemini 2.5 Flash to:
  - Rewrite the summary/objective for the target role.
  - Group skills into JD-matched skills and remaining skills.
  - Rephrase and reorder experience bullets around relevant keywords without making up jobs or skills.
  - List missing keywords from the job description with suggestions on where they could fit.
  - Estimate an original vs. tailored match score (0–100).
- Exports the tailored resume as `.docx`, `.txt`, or `.pdf`, or copies it as plain text.

## Tech stack and LLM

- Frontend: Next.js 16 (App Router, TypeScript), Tailwind CSS, `lucide-react`
- Backend: Python, FastAPI, Uvicorn, Pydantic
- File parsing & export: `pymupdf` (PDF read/write), `python-docx` (DOCX read/write)
- LLM: Google Gemini (`gemini-2.5-flash`) using the `google-genai` Python SDK with structured JSON schema output (`temperature=0.3`)
- Hosting: Vercel (frontend) and Render (backend)

## Architecture

The Next.js frontend runs as a single-page app and talks directly to the FastAPI backend over REST:

```text
Next.js Frontend (Vercel)
   |
   |  GET  /health         -> checks backend and API key status
   |  POST /api/parse      -> extracts text from PDF/DOCX
   |  POST /api/customize  -> parses file, calls Gemini 2.5 Flash, returns JSON
   |  POST /api/export     -> generates DOCX, TXT, or PDF file download
   v
FastAPI Backend (Render)
   |
   v
Google Gemini API (gemini-2.5-flash)
```

Folder layout:

```text
Resume-Customizer/
├── backend/
│   ├── main.py             # FastAPI app, CORS, and API routes
│   ├── parser.py           # PDF and DOCX validation + text extraction
│   ├── customizer.py       # Gemini 2.5 Flash prompt and Pydantic response schema
│   ├── exporter.py         # DOCX, TXT, and PDF file builders
│   ├── requirements.txt
│   ├── .env.example
│   └── tests/              # Unit tests for parser, customizer, and exporter
├── frontend/
│   ├── src/app/page.tsx    # Single-page UI
│   ├── src/app/layout.tsx
│   ├── package.json
│   └── .env.example
└── README.md
```

## Running locally

You will need Python 3.10+ (3.11 recommended), Node.js 20+, and a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

### Backend

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Copy `backend/.env.example` to `backend/.env` and add your API key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
FRONTEND_URL=http://localhost:3000
```

Start the API server:

```powershell
uvicorn main:app --reload --port 8000
```

To run the backend unit tests:

```powershell
python -m unittest discover -s tests -v
```

### Frontend

In a separate terminal:

```powershell
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Start the Next.js dev server:

```powershell
npm run dev
```

Open `http://localhost:3000`.

## Deployment

- Backend on Render: Root directory `backend`, build command `pip install -r requirements.txt`, start command `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set `GEMINI_API_KEY`, `PYTHON_VERSION=3.11.9`, and `FRONTEND_URL` (your Vercel URL).
- Frontend on Vercel: Root directory `frontend`, with `NEXT_PUBLIC_API_URL` pointing to the Render service URL.

## Limitations and trade-offs

- Scanned PDFs: Image-only PDFs without embedded text cannot be parsed without OCR, so the API rejects them with a 422 error asking for a text-based PDF or DOCX.
- No database or login: Everything is stateless per session, so previous versions are not saved after refreshing.
- Match score estimate: The before/after match percentages come from the LLM's comparison of the resume and job description rather than a company's actual ATS software.
- Export layout: Generated DOCX and PDF files use a standard single-column resume layout instead of trying to recreate the original file's custom design.
- Render cold starts: On Render's free tier, the backend goes to sleep when idle and takes around 30–50 seconds to respond on the first request.
