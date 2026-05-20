const form = document.querySelector("#query-form");
const queryInput = document.querySelector("#query");
const specialtyInput = document.querySelector("#specialty");
const results = document.querySelector("#results");
const sourceCount = document.querySelector("#source-count");
const sampleCardio = document.querySelector("#sample-cardio");

let lastRequestId = null;

async function loadDocuments() {
  const response = await fetch("/api/documents");
  const data = await response.json();
  sourceCount.textContent = String(data.documents.length);
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderResults(data) {
  lastRequestId = data.requestId;
  const bullets = data.summary.answer
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const sources = data.retrieved
    .map((item) => `
      <article class="source-card">
        <header>
          <div>
            <span class="meta">${escapeHtml(item.documentId)} / ${escapeHtml(item.heading)}</span>
            <h3>${escapeHtml(item.title)}</h3>
          </div>
          <span class="score">${percent(Math.min(item.score, 1))}</span>
        </header>
        <p>${escapeHtml(item.text)}</p>
      </article>
    `)
    .join("");

  results.innerHTML = `
    <section class="summary-card">
      <h2>Grounded reviewer summary</h2>
      <ul>${bullets}</ul>
      <div class="badge-row">
        <span class="badge">Confidence ${percent(data.summary.confidence)}</span>
        <span class="badge">Citations ${data.summary.citations.length}</span>
        <span class="badge warn">${escapeHtml(data.summary.reviewerAction)}</span>
      </div>
    </section>

    <section class="sources">
      <h2>Retrieved sources</h2>
      ${sources}
    </section>

    <section class="audit-card">
      <span class="meta">Audit snapshot</span>
      <strong>Human review required. This demo does not approve or deny care.</strong>
      <span>Request ID: ${escapeHtml(data.requestId)}</span>
      <span>Timestamp: ${escapeHtml(data.audit.timestamp)}</span>
      <span>PHI redaction applied: ${data.audit.phiRedactionApplied ? "Yes" : "No"}</span>
    </section>
  `;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button[type='submit']");
  button.disabled = true;
  button.textContent = "Retrieving";
  results.innerHTML = `<div class="empty-state"><strong>Searching approved sources</strong><span>Retrieving policy and case chunks, then creating a grounded summary.</span></div>`;

  try {
    const response = await fetch("/api/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: queryInput.value,
        filters: {
          specialty: specialtyInput.value,
          type: "all"
        }
      })
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Query failed");
    renderResults(data);
  } catch (error) {
    results.innerHTML = `<div class="empty-state"><strong>Something went wrong</strong><span>${escapeHtml(error.message)}</span></div>`;
  } finally {
    button.disabled = false;
    button.textContent = "Run retrieval";
  }
});

sampleCardio.addEventListener("click", () => {
  specialtyInput.value = "cardiology";
  queryInput.value = "For the synthetic echocardiogram prior authorization case, what documentation supports medical necessity and what should the reviewer verify?";
});

loadDocuments();
