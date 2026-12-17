import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import applications, auth, emails

app = FastAPI(title="Job application tracker")
app.include_router(auth.router)
app.include_router(applications.router)
app.include_router(emails.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# In production the API also serves the built frontend, so cookies stay same-origin (no CORS, SameSite=Lax).
STATIC_DIR = Path(os.environ.get("STATIC_DIR", Path(__file__).parents[3] / "frontend" / "dist")).resolve()
if (STATIC_DIR / "index.html").is_file():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> FileResponse:
        if path.startswith("api/"):
            raise HTTPException(404)
        file = (STATIC_DIR / path).resolve()
        if path and file.is_file() and file.is_relative_to(STATIC_DIR):
            return FileResponse(file)
        return FileResponse(STATIC_DIR / "index.html")  # client-side routes like /applications/3
