const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_PATH = path.join(ROOT, "data", "policies.json");
const FEEDBACK_PATH = path.join(ROOT, "data", "feedback.jsonl");

const stopWords = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has",
  "in", "include", "includes", "into", "is", "it", "may", "of", "on", "or",
  "should", "such", "the", "to", "with", "when", "will", "that", "this"
]);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function loadDocuments() {
  const docs = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  return docs.flatMap((doc) =>
    doc.sections.map((section, sectionIndex) => ({
      chunkId: `${doc.id}-${sectionIndex + 1}`,
      documentId: doc.id,
      title: doc.title,
      type: doc.type,
      specialty: doc.specialty,
      effectiveDate: doc.effectiveDate,
      source: doc.source,
      heading: section.heading,
      text: section.text
    }))
  );
}

const chunks = loadDocuments();
const indexedChunks = buildIndex(chunks);

function tokenize(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && !stopWords.has(token));
}

function buildIndex(items) {
  const documentFrequencies = new Map();
  const vectors = items.map((item) => {
    const tokens = tokenize(`${item.title} ${item.heading} ${item.text}`);
    const counts = new Map();
    tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1));
    new Set(tokens).forEach((token) => {
      documentFrequencies.set(token, (documentFrequencies.get(token) || 0) + 1);
    });
    return { item, counts, length: tokens.length || 1 };
  });

  const totalDocs = items.length;
  return vectors.map((entry) => {
    const weights = new Map();
    for (const [token, count] of entry.counts.entries()) {
      const idf = Math.log((1 + totalDocs) / (1 + documentFrequencies.get(token))) + 1;
      weights.set(token, (count / entry.length) * idf);
    }
    return { ...entry, weights };
  });
}

function vectorizeQuery(query) {
  const counts = new Map();
  const tokens = tokenize(query);
  tokens.forEach((token) => counts.set(token, (counts.get(token) || 0) + 1));
  return { tokens, counts };
}

function scoreChunk(queryVector, indexedChunk) {
  let score = 0;
  for (const [token, count] of queryVector.counts.entries()) {
    score += (indexedChunk.weights.get(token) || 0) * count;
  }
  return score;
}

function retrieve(query, filters = {}) {
  const queryVector = vectorizeQuery(query);
  const scored = indexedChunks
    .filter(({ item }) => {
      const specialtyMatch = !filters.specialty || filters.specialty === "all" || item.specialty === filters.specialty;
      const typeMatch = !filters.type || filters.type === "all" || item.type === filters.type;
      return specialtyMatch && typeMatch;
    })
    .map((entry) => ({
      ...entry.item,
      score: scoreChunk(queryVector, entry)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return scored.length > 0 ? scored : chunks.slice(0, 3).map((item) => ({ ...item, score: 0 }));
}

function summarize(query, retrieved) {
  const policyChunks = retrieved.filter((item) => item.type === "medical_policy");
  const caseChunks = retrieved.filter((item) => item.type === "prior_authorization_case");
  const topPolicy = policyChunks[0] || retrieved[0];
  const topCase = caseChunks[0];
  const hasRequiredDocs = retrieved.some((item) => /required documentation/i.test(item.heading));
  const hasExclusions = retrieved.some((item) => /exclusions/i.test(item.heading));

  const bullets = [];
  bullets.push(`The strongest matched source is "${topPolicy.title}" under ${topPolicy.heading}.`);
  if (topCase) {
    bullets.push(`The case context found in "${topCase.title}" should be compared against the policy criteria before a reviewer makes a determination.`);
  }
  bullets.push(shorten(topPolicy.text, 280));
  if (hasRequiredDocs) {
    bullets.push("Reviewer should verify that the submitted notes include symptom duration, exam findings, prior treatment, and why the requested service would change management.");
  }
  if (hasExclusions) {
    bullets.push("Check exclusions carefully, especially routine or repeat requests without a documented clinical change.");
  }

  return {
    query,
    answer: bullets,
    reviewerAction: "Human reviewer validation required before clinical use.",
    confidence: Math.min(0.93, 0.55 + retrieved.reduce((sum, item) => sum + item.score, 0) * 8),
    citations: retrieved.slice(0, 4).map((item) => ({
      documentId: item.documentId,
      title: item.title,
      heading: item.heading,
      source: item.source,
      effectiveDate: item.effectiveDate
    }))
  };
}

function shorten(text, maxLength) {
  if (text.length <= maxLength) return text;
  const clipped = text.slice(0, maxLength);
  return `${clipped.slice(0, clipped.lastIndexOf(" "))}...`;
}

function redactPhi(text) {
  return String(text)
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]")
    .replace(/\b\d{3}[-.]\d{3}[-.]\d{4}\b/g, "[REDACTED_PHONE]")
    .replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, "[REDACTED_NAME]");
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload, null, 2));
}

function parseBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body is too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function serveStatic(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, requestedPath));

  if (!resolved.startsWith(PUBLIC_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(resolved, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": mimeTypes[path.extname(resolved)] || "application/octet-stream" });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (request.method === "GET" && url.pathname === "/api/documents") {
      const documents = JSON.parse(fs.readFileSync(DATA_PATH, "utf8")).map((doc) => ({
        id: doc.id,
        title: doc.title,
        type: doc.type,
        specialty: doc.specialty,
        effectiveDate: doc.effectiveDate,
        sectionCount: doc.sections.length
      }));
      sendJson(response, 200, { documents });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/query") {
      const body = await parseBody(request);
      const query = redactPhi(body.query || "");
      if (!query.trim()) {
        sendJson(response, 400, { error: "Query is required" });
        return;
      }
      const retrieved = retrieve(query, body.filters || {});
      const summary = summarize(query, retrieved);
      sendJson(response, 200, {
        requestId: crypto.randomUUID(),
        redactedQuery: query,
        retrieved,
        summary,
        audit: {
          timestamp: new Date().toISOString(),
          policyOnlyGeneration: true,
          phiRedactionApplied: true,
          humanReviewRequired: true
        }
      });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/feedback") {
      const body = await parseBody(request);
      const event = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        rating: body.rating || "not_set",
        notes: redactPhi(body.notes || ""),
        requestId: body.requestId || "unknown"
      };
      fs.appendFileSync(FEEDBACK_PATH, `${JSON.stringify(event)}\n`);
      sendJson(response, 200, { saved: true, event });
      return;
    }

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "ok", chunks: chunks.length });
      return;
    }

    serveStatic(request, response);
  } catch (error) {
    sendJson(response, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Molina RAG demo running at http://localhost:${PORT}`);
});
