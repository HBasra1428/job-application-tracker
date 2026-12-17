# One image: FastAPI serves the API and the built React app from the same origin.
FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app/backend
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PATH="/app/backend/.venv/bin:$PATH"
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
RUN uv sync --frozen --no-dev
COPY --from=web /web/dist /app/frontend/dist
ENV STATIC_DIR=/app/frontend/dist
EXPOSE 8000
# Migrate, reset the read-only demo account, then serve. Hosts like Render set $PORT.
CMD ["sh", "-c", "alembic upgrade head && python -m jobtracker.seed && uvicorn jobtracker.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
