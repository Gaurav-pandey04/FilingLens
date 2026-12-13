const API_BASE = import.meta.env.VITE_API_BASE || "/api";

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      message = err.detail || err.message || message;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  listDocuments: () => request("/documents"),
  getDocumentFacts: (id) => request(`/documents/${id}/facts`),
  uploadDocument: (file, { isPublicFiling = true, company = "", fiscalYear = "", basis = "consolidated" } = {}) => {
    const form = new FormData();
    form.append("file", file);
    form.append("is_public_filing", String(isPublicFiling));
    if (company) form.append("company", company);
    if (fiscalYear) form.append("fiscal_year", fiscalYear);
    form.append("basis", basis);
    return request("/documents", { method: "POST", body: form });
  },
  deleteUpload: (id) => request(`/uploads/${id}`, { method: "DELETE" }),

  askQuestion: (payload) =>
    request("/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  startClaimAnalysis: (payload) =>
    request("/claims/analyse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  resumeClaimAnalysis: (analysisId, payload) =>
    request(`/claims/${analysisId}/resume`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  listClaimAnalyses: () => request("/claims"),

  calculateRatios: (payload) =>
    request("/calculate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  createNote: (payload) =>
    request("/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  listNotes: () => request("/notes"),
  updateNote: (id, payload) =>
    request(`/notes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
