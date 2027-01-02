# Keyscope

![Keyscope home page](docs/images/home.jpg)

Paste an AI API key and a model name, see what the model supports, then try it. Text answers can get a blind score from a judge model.

Works with Gemini and NVIDIA keys: text, conversation, image analysis and image generation. Gemini keys can also test audio. Any other key can be checked with one of its provider's code examples: cURL, Shell, Python, TypeScript or JavaScript. Video, PDF and tool use are planned.

- Keys stay in the open page. They are never saved or logged.
- Nothing is sent to a provider until you press a button.
- The judge and the model helper run on the owner's NVIDIA key, behind an access code.

## How it is built
A Next.js static site served by a FastAPI server, in one Docker container. There is no database, login or file storage. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it
Needs Python 3.13, [uv](https://docs.astral.sh/uv/) and Node 22.

```bash
cd backend && cp .env.example .env && uv sync && uv run uvicorn app.main:create_app --factory --reload
```
```bash
cd frontend && npm ci && npm run dev
```
Open http://localhost:3000. Paste the key you want to test into the page, not into `.env`. The judge and helper need `NVIDIA_API_KEY` and `ACCESS_CODE` in `backend/.env`; everything else works without them.

Or run the finished container and open http://localhost:10000:
```bash
docker build -t keyscope . && docker run --rm -p 10000:10000 keyscope
```

## Test it
```bash
cd backend && uv run pytest --cov
```
```bash
cd frontend && npm test && npm run build && npm run e2e
```
The browser tests use a stand-in provider, so they need no keys and cost nothing. They need Chromium once: `npx playwright install chromium`.

## More
[Deployment](docs/DEPLOYMENT.md) · [Security](SECURITY.md) · [Test report](docs/TEST_REPORT.md) · [Handoff](docs/HANDOFF.md) · [Decisions](docs/DECISIONS.md)
