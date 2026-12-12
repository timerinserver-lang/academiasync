import { defineEventHandler, setResponseHeader } from 'h3'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AcademiaSync — Swagger API Documentation</title>
  <link rel="icon" type="image/svg+xml" href="/logo.svg" />
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #f8fafc;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
    }
    .as-topbar {
      background: linear-gradient(120deg, #0b1126 0%, #1e1b4b 55%, #1d4ed8 100%);
      color: #ffffff;
      padding: 18px 24px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 4px 20px rgba(15, 23, 42, 0.16);
    }
    .as-topbar-inner {
      max-width: 1420px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .as-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .as-logo {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.14);
      display: grid;
      place-items: center;
      font-weight: 800;
      font-size: 16px;
      border: 1px solid rgba(255, 255, 255, 0.24);
    }
    .as-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .as-sub {
      margin: 2px 0 0;
      font-size: 13px;
      color: #cbd5e1;
    }
    .as-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .as-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      transition: transform 0.15s ease, background 0.15s ease;
    }
    .as-btn:hover { transform: translateY(-1px); }
    .as-btn-primary {
      background: #ffffff;
      color: #1e1b4b;
    }
    .as-btn-secondary {
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.26);
    }
    .as-guide {
      max-width: 1420px;
      margin: 18px auto 0;
      padding: 0 24px;
    }
    .as-guide-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 18px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
      font-size: 13px;
      line-height: 1.5;
    }
    .as-guide-card h2 {
      margin: 0 0 6px;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #4f46e5;
    }
    .as-code {
      display: inline-block;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 1px 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: #0f172a;
    }
    #swagger-ui {
      max-width: 1420px;
      margin: 0 auto 48px;
      padding: 0 12px;
    }
    .swagger-ui .topbar { display: none; }
  </style>
</head>
<body>
  <header class="as-topbar">
    <div class="as-topbar-inner">
      <div class="as-brand">
        <div class="as-logo">AS</div>
        <div>
          <h1 class="as-title">AcademiaSync — Interactive Swagger API Documentation</h1>
          <p class="as-sub">OpenAPI 3.0.3 · 64 REST Endpoints · Outcomes-Based Education Platform (ITE 18)</p>
        </div>
      </div>
      <div class="as-actions">
        <a class="as-btn as-btn-secondary" href="/api/docs-json" target="_blank" rel="noopener">Download OpenAPI JSON</a>
        <a class="as-btn as-btn-primary" href="/">Open AcademiaSync Portal</a>
      </div>
    </div>
  </header>

  <section class="as-guide">
    <div class="as-guide-card">
      <div>
        <h2>Manual Testing Steps</h2>
        <div>
          1. Open <strong>Auth &rarr; POST /auth/login</strong>, click <strong>Try it out</strong>, and execute.<br />
          2. Copy the returned <span class="as-code">access_token</span>.<br />
          3. Click <strong>Authorize</strong> (<span class="as-code">bearerAuth</span>) below and paste the token.
        </div>
      </div>
      <div>
        <h2>Demo Accounts (Password: <span class="as-code">Password123!</span>)</h2>
        <div>
          <strong>Admin:</strong> <span class="as-code">admin@example.com</span><br />
          <strong>Instructor Sec A:</strong> <span class="as-code">instructor@example.com</span> · <strong>Sec B:</strong> <span class="as-code">maria@example.com</span><br />
          <strong>Students:</strong> <span class="as-code">student@example.com</span> · <span class="as-code">mark@example.com</span> · <span class="as-code">pending@example.com</span>
        </div>
      </div>
      <div>
        <h2>Quick Checks</h2>
        <div>
          &bull; Section isolation: log in as Ramon (<span class="as-code">instructor@example.com</span>) &amp; call <span class="as-code">GET /courses/1?section_id=2</span> &rarr; expects <strong>403 Forbidden</strong>.<br />
          &bull; Local NestJS Swagger is also available at <span class="as-code">http://localhost:3000/api/docs</span>.
        </div>
      </div>
    </div>
  </section>

  <div id="swagger-ui"></div>

  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/api/docs-json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        persistAuthorization: true,
        displayRequestDuration: true,
        filter: true,
        docExpansion: 'list',
        tryItOutEnabled: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset,
        ],
        layout: 'BaseLayout',
      });
    };
  </script>
</body>
</html>
`
})
