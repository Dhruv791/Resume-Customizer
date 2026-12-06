# Resume Customizer Web App

An AI-powered full-stack web application that takes a candidate's resume (PDF or DOCX) and a Job Description (JD), analyzes the alignment using **Google Gemini 2.5 Flash**, and generates a tailored resume with a JD Match Score, missing keyword suggestions, and downloadable **DOCX**, **TXT**, and **PDF** exports.

---

## Features

- **Job Description Input**: Paste the full JD with live character validation (`50+` characters).
- **Resume Upload & Parsing**: Drag-and-drop or file picker supporting **PDF** (`pymupdf`) and **DOCX** (`python-docx`, including paragraphs and tables) up to 5 MB, displaying file name and size.
- **Section-Wise Customization Toggles**: Choose which sections to tailor (`Summary / Objective`, `Relevant Skills`, `Experience Bullets`).
- **Gemini 2.5 Flash Tailoring**:
  - Rewrites the professional summary to align with the JD.
  - Separates and highlights JD-matched skills from remaining skills.
  - Reorders and rephrases experience bullets with relevant JD terminology without fabricating roles, dates, or skills.
  - Suggests missing JD keywords with actionable placement advice.
- **JD Match Score**: Shows estimated **Original % → Tailored %** match scores with a concise rationale.
- **Multi-Format Export & Copy**: One-click **Copy** plus formatted **DOCX**, **TXT**, and **PDF** downloads.
- **Error Handling**: Validates file type/size, scanned/empty PDFs, JD length, and Gemini API rate limits/authentication failures gracefully.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS, `lucide-react` |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic |
| **Resume Parsing** | `pymupdf` (PDF), `python-docx` (DOCX) |
| **Document Export** | `python-docx` (DOCX), `pymupdf.Story` (PDF), UTF-8 plain text (TXT) |
| **LLM Provider & Model** | **Google Gemini** — `gemini-2.5-flash` via the `google-genai` SDK (direct integration with Pydantic JSON schema structured outputs) |
| **Hosting** | **Vercel** (Frontend) + **Render** (Backend) |

---

## Architecture

```text
+--------------------------------------------------+
|         Next.js Frontend (Vercel)                |
|  - JD textarea + PDF/DOCX upload + section pills |
|  - Match Score + Tailored Preview + Downloads    |
+------------------------+-------------------------+
                         | HTTPS / REST (CORS)
                         v
+--------------------------------------------------+
|         FastAPI Backend (Render)                 |
|  - GET  /health         Health & Gemini check    |
|  - POST /api/parse      PDF/DOCX text extraction |
|  - POST /api/customize  Parse + Gemini tailoring |
|  - POST /api/export     DOCX / TXT / PDF export  |
+------------------------+-------------------------+
                         | google-genai SDK
                         v
+--------------------------------------------------+
|       Google Gemini API (gemini-2.5-flash)       |
|  - Structured JSON output (temperature = 0.3)    |
+--------------------------------------------------+
```

### Repository Structure

```text
Resume Customiser/
├── backend/
│   ├── main.py              # FastAPI app, CORS, and REST endpoints
│   ├── parser.py            # PDF/DOCX validation and text extraction
│   ├── customizer.py        # Gemini 2.5 Flash prompt + Pydantic schema
│   ├── exporter.py          # DOCX, TXT, and PDF resume generators
│   ├── requirements.txt     # Python dependencies
│   ├── .env.example         # Backend env template
│   └── tests/               # Unit tests (parser, customizer, exporter)
├── frontend/
│   ├── src/app/page.tsx     # Single-page Next.js App Router UI
│   ├── src/app/layout.tsx   # Root layout & metadata
│   ├── package.json         # Frontend dependencies
│   └── .env.example         # Frontend env template
└── README.md
```

---

## Local Setup & Run Instructions

### Prerequisites
- Python 3.10+ (3.11 recommended)
- Node.js 20+
- A Google AI Studio API key ([aistudio.google.com](https://aistudio.google.com/))

### 1. Backend Setup (`backend/`)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env` from `backend/.env.example`:
```env
GEMINI_API_KEY=your_actual_gemini_api_key
FRONTEND_URL=http://localhost:3000
```

Start the FastAPI server:
```powershell
uvicorn main:app --reload --port 8000
```

Run backend unit tests:
```powershell
python -m unittest discover -s tests -v
```

### 2. Frontend Setup (`frontend/`)

In a second terminal:
```powershell
cd frontend
npm install
```

Create `frontend/.env.local` from `frontend/.env.example`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Start the Next.js dev server:
```powershell
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Deployment

- **Backend (Render)**:
  - Root Directory: `backend`
  - Build Command: `pip install -r requirements.txt`
  - Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
  - Env Vars: `GEMINI_API_KEY`, `PYTHON_VERSION=3.11.9`, `FRONTEND_URL=<your-vercel-url>`
- **Frontend (Vercel)**:
  - Root Directory: `frontend`
  - Env Var: `NEXT_PUBLIC_API_URL=<your-render-url>`

---

## Known Limitations & Trade-Offs

- **Scanned / Image-Only PDFs**: `pymupdf` extracts embedded text; image-only scanned PDFs without an OCR text layer return a helpful `422` validation error instead of running heavy OCR.
- **Stateless Design**: No database or authentication is used, keeping the architecture fast and lightweight; customized resumes are not persisted after closing the browser tab.
- **Heuristic Match Score**: The Original and Tailored Match Scores are LLM-estimated alignment scores rather than a proprietary employer ATS parser.
- **Free-Tier Cold Starts**: When hosted on Render's free plan, the first request after inactivity may take 30–50 seconds while the container wakes up.
- **Template Export**: Downloaded DOCX/PDF files use a clean, ATS-friendly standard layout rather than replicating arbitrary visual templates from the uploaded file.
