# One image: the built website, served by the API.

FROM node:22-slim AS site
WORKDIR /site
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim AS packages
WORKDIR /app
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
RUN pip install --no-cache-dir uv==0.11.32
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache

FROM python:3.13-slim
WORKDIR /app
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 APP_ENV=production
RUN useradd --system --no-create-home --uid 10001 keyscope
COPY --from=packages /app/.venv ./.venv
COPY backend/app ./app
COPY --from=site /site/out ./static
USER keyscope
EXPOSE 10000
# One worker on purpose: the rate limits live in memory.
CMD ["sh", "-c", "exec uvicorn app.main:create_app --factory --host 0.0.0.0 --port ${PORT:-10000} --no-access-log --no-server-header --no-proxy-headers --timeout-graceful-shutdown 20"]
