import apiClient from "./apiClient";

export const authService = {
  register: (payload) => apiClient.post("/auth/register", payload),
  login: (payload) => apiClient.post("/auth/login", payload),
  googleLogin: (payload) => apiClient.post("/auth/google", payload),
  me: () => apiClient.get("/auth/me"),
  updateProfile: (payload) => apiClient.patch("/auth/profile", payload),
  changePassword: (payload) => apiClient.post("/auth/password", payload),
};

export const workspaceService = {
  listWorkspaces: () => apiClient.get("/workspaces"),
  createWorkspace: (payload) => apiClient.post("/workspaces", payload),
  updateWorkspace: (id, payload) => apiClient.patch(`/workspaces/${id}`, payload),
  deleteWorkspace: (id) => apiClient.delete(`/workspaces/${id}`),
};

export const documentService = {
  listDocuments: () => apiClient.get("/documents"),

  getDocumentFacts: (id) => apiClient.get(`/documents/${id}/facts`),

  getBalanceSheet: (id, { basis = "", fiscalYear = "" } = {}) =>
    apiClient.get(`/documents/${id}/balance-sheet`, {
      params: {
        ...(basis ? { basis } : {}),
        ...(fiscalYear ? { fiscal_year: fiscalYear } : {}),
      },
    }),

  uploadDocument: (
    file,
    { isPublicFiling = true, company = "", fiscalYear = "", basis = "consolidated" } = {}
  ) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("is_public_filing", String(isPublicFiling));
    if (company) formData.append("company", company);
    if (fiscalYear) formData.append("fiscal_year", fiscalYear);
    formData.append("basis", basis);
    return apiClient.post("/documents", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },

  deleteUpload: (id) => apiClient.delete(`/uploads/${id}`),

  retryDocument: (id) => apiClient.post(`/documents/${id}/retry`),

  reprocessDocument: (id) => apiClient.post(`/documents/${id}/reprocess`),
};

export const chatService = {
  createChatSession: (payload) => apiClient.post("/chats", payload),
  listChatSessions: () => apiClient.get("/chats"),
  getChatSession: (chatId) => apiClient.get(`/chats/${chatId}`),
  updateChatSession: (chatId, payload) => apiClient.patch(`/chats/${chatId}`, payload),
  deleteChatSession: (chatId) => apiClient.delete(`/chats/${chatId}`),
  askQuestion: (payload) => apiClient.post("/ask", payload),
};

export const claimService = {
  startClaimAnalysis: (payload) =>
    apiClient.post("/claims/analyse", payload, { timeout: 240000 }),
  resumeClaimAnalysis: (analysisId, payload) =>
    apiClient.post(`/claims/${analysisId}/resume`, payload, { timeout: 240000 }),
  listClaimAnalyses: () => apiClient.get("/claims"),
};

export const calculatorService = {
  calculateRatios: (payload) => apiClient.post("/calculate", payload),
};

export const noteService = {
  createNote: (payload) => apiClient.post("/notes", payload),
  listNotes: () => apiClient.get("/notes"),
  updateNote: (id, payload) => apiClient.put(`/notes/${id}`, payload),
  deleteNote: (id) => apiClient.delete(`/notes/${id}`),
};
