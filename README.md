# Clinical RAG Reviewer Demo

A portfolio-ready healthcare AI demo that mirrors a production clinical decision-support RAG workflow at a smaller scale. It uses synthetic data only and runs locally with built-in Node.js modules, so there is no cloud setup and no real PHI.

The app simulates how a clinical reviewer could ask a prior authorization question, retrieve approved policy and case context, generate a grounded reviewer summary, inspect citations, and see audit controls before making a human decision.

## What It Demonstrates

- Prior authorization reviewer workflow.
- Synthetic medical policy and case ingestion.
- Chunk-style retrieval across policy and case sections.
- Grounded reviewer summary with citations.
- PHI-style redaction.
- Audit metadata.
- Mandatory human-review guardrails.
- Clean reviewer UI for portfolio walkthroughs and interviews.

## Tech Stack

- Node.js HTTP server.
- Vanilla HTML, CSS, and JavaScript.
- Local TF-style keyword retrieval.
- Synthetic healthcare policy and prior authorization data.
- No external packages required.

## Run Locally

```powershell
git clone <your-repo-url>
cd molina-rag-demo
npm.cmd start
```

Then open:

```text
http://localhost:3000
```

If your terminal allows regular npm execution, `npm start` also works.

## Main Workflow

1. Choose a specialty.
2. Ask a reviewer question.
3. Retrieve relevant synthetic policy and case sections.
4. Generate a grounded summary.
5. Review citations and audit metadata.
6. Keep the final decision with a human reviewer.

## Demo Talking Points

Use this explanation in interviews:

> This demo mirrors the production architecture at a smaller scale. Synthetic medical policies and prior authorization cases are ingested as documents, broken into retrievable sections, and searched using a lightweight local retrieval algorithm. The reviewer asks a clinical question, the system retrieves the most relevant approved policy and case context, then generates a grounded summary with citations. PHI-style redaction, audit metadata, and mandatory human review are shown in the workflow. In production, the local retrieval layer would be replaced with Azure AI Search, the extractive summary layer with Azure OpenAI GPT-4, and deployment would run through Docker, AKS, Azure DevOps, MLflow, and enterprise HIPAA controls.

## Production Swap Map

| Demo Component | Production Equivalent |
| --- | --- |
| `data/policies.json` | ADLS Gen2, SQL Server, Snowflake, FHIR APIs |
| Local tokenizer/retriever | Azure AI Search vector and hybrid search |
| Extractive summary | Azure OpenAI GPT-4 grounded RAG prompt |
| Node HTTP server | FastAPI service |
| Local audit block | Azure Monitor, App Insights, ELK, MLflow |
| Static reviewer UI | Integrated clinical review application |

## Important Note

This project is for demonstration only. It uses synthetic data and does not provide medical advice, approve care, deny care, or process real PHI.
