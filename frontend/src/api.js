// ตัวกลางเรียก API ทั้งหมดของ backend
// ทุกคำขอจะแนบ token (ถ้ามี) และแปลงข้อผิดพลาดเป็น Error ที่มีข้อความภาษาไทยจาก backend

const TOKEN_KEY = 'finance_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

async function request(path, { method = 'GET', body, params, signal } = {}) {
  let url = `/api${path}`;
  if (params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.append(k, v);
    });
    const s = qs.toString();
    if (s) url += `?${s}`;
  }

  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const aborted = new Error('ยกเลิกแล้ว');
      aborted.name = 'AbortError';
      throw aborted;
    }
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (ตรวจว่า backend รันอยู่ที่พอร์ต 3000)');
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    /* ไม่มี body */
  }

     // token ใช้ไม่ได้/บัญชีถูกระงับ: เก็บข้อความไว้แสดงที่หน้าเข้าสู่ระบบ (ไม่เก็บกรณีตัวล็อกอินเอง)
     const code = json && json.code;
     if ((code === 'SESSION_INVALID' || code === 'ACCOUNT_SUSPENDED') && path !== '/auth/login') {
       try { sessionStorage.setItem('finance_notice', json.message); } catch { /* ignore */ }
     }
     // ต้องตั้งรหัสผ่านใหม่ก่อน (รหัสชั่วคราวจากผู้ดูแล): ให้โหลดโปรไฟล์ใหม่ หน้าเว็บจะพาไปหน้าตั้งรหัสผ่าน
     if (code === 'MUST_CHANGE_PASSWORD') window.dispatchEvent(new Event('auth:refresh'));
     if (res.status === 401 || code === 'ACCOUNT_SUSPENDED') {
       clearToken();
       window.dispatchEvent(new Event('auth:logout'));
     }
  if (!res.ok || (json && json.success === false)) {
    const err = new Error((json && json.message) || `เกิดข้อผิดพลาด (${res.status})`);
    err.status = res.status;
    err.code = json && json.code; // รหัสข้อผิดพลาดจากหลังบ้าน (เช่น HIDDEN_EXISTS) ใช้แยกกรณีพิเศษ
    err.data = json;
    throw err;
  }
  return json;
}

// ดาวน์โหลดไฟล์ (เช่น CSV) แนบ token แบบเดียวกับ request() คืน Blob; ข้อผิดพลาดจากหลังบ้าน (JSON) แปลงเป็น Error ภาษาไทย
async function download(path, params) {
  let url = `/api${path}`;
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.append(k, v);
  });
  if (qs.toString()) url += `?${qs}`;
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(url, { headers });
  } catch {
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
  }
  if (!res.ok) {
    let json = null;
    try { json = await res.json(); } catch { /* ไม่ใช่ JSON */ }
    if (res.status === 401) {
      clearToken();
      window.dispatchEvent(new Event('auth:logout'));
    }
    throw new Error((json && json.message) || `ดาวน์โหลดไม่สำเร็จ (${res.status})`);
  }
  return res.blob();
}

export const api = {
  // auth
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  usernameAvailable: (u) => request('/auth/username-available', { params: { u } }),
  acceptPolicy: (version) => request('/auth/accept-policy', { method: 'POST', body: { version } }),
  getUsernameRequest: () => request('/auth/username-request'),
  createUsernameRequest: (data) => request('/auth/username-request', { method: 'POST', body: data }),
  cancelUsernameRequest: () => request('/auth/username-request', { method: 'DELETE' }),
  profile: () => request('/auth/profile'),
  // ---- ติดต่อเรา (ผู้ใช้) ----
  supportList: () => request('/support'),
  supportCreate: (data) => request('/support', { method: 'POST', body: data }),
  supportGet: (id) => request(`/support/${id}`),
  supportReply: (id, data) => request(`/support/${id}/messages`, { method: 'POST', body: data }),
  supportConfirm: (id) => request(`/support/${id}/confirm`, { method: 'POST', body: {} }),
  supportReopen: (id, data) => request(`/support/${id}/reopen`, { method: 'POST', body: data || {} }),
  // ---- จัดการระบบ (เจ้าของ/แอดมิน) ไม่มีข้อมูลการเงินของผู้ใช้ ----
  adminTickets: (params) => request('/admin/tickets', { params }),
  adminTicket: (id) => request(`/admin/tickets/${id}`),
  adminTicketReply: (id, data) => request(`/admin/tickets/${id}/messages`, { method: 'POST', body: data }),
  adminTicketStatus: (id, status) => request(`/admin/tickets/${id}/status`, { method: 'PUT', body: { status } }),
  adminTicketCategory: (id, category) => request(`/admin/tickets/${id}/category`, { method: 'PUT', body: { category } }),
  adminOverview: () => request('/admin/overview'),
  // ประกาศ: แอดมิน
  // ผู้ช่วยการเงิน (แชต)
  getTerms: () => request('/terms'), // คำที่ระบบจำได้ (แก้หมวดเอง)
  deleteTerm: (id) => request(`/terms/${id}`, { method: 'DELETE' }),
  getChat: () => request('/chat'),
  sendChat: (text, signal) => request('/chat', { method: 'POST', body: { text }, signal }),
  rateChat: (id, rating) => request(`/chat/${id}/rate`, { method: 'POST', body: { rating } }),
  clearChat: () => request('/chat', { method: 'DELETE' }),
  teachChat: (id, intent) => request(`/chat/${id}/teach`, { method: 'POST', body: { intent } }), // เลือกความหมายของคำถามที่ระบบไม่เข้าใจ
  unteachChat: (id) => request(`/chat/${id}/unteach`, { method: 'POST' }),
  getChatPhrases: () => request('/chat/phrases'),
  deleteChatPhrase: (id) => request(`/chat/phrases/${id}`, { method: 'DELETE' }),
  adminAudit: (params) => request('/admin/audit', { params }), // params: group, actor, days, q, page
  adminStatsAi: (range) => request('/admin/stats/ai', { params: { range } }), // range: 7 | 30 | all
  adminStatsTickets: (range) => request('/admin/stats/tickets', { params: { range } }),
  exportStatsAiCsv: (range) => download('/admin/stats/ai/export', { range }),
  exportStatsTicketsCsv: (range) => download('/admin/stats/tickets/export', { range }),
  exportAuditCsv: (params) => download('/admin/audit/export', params),
  adminAnnouncements: () => request('/admin/announcements'),
  adminCreateAnnouncement: (data) => request('/admin/announcements', { method: 'POST', body: data }),
  adminUpdateAnnouncement: (id, data) => request(`/admin/announcements/${id}`, { method: 'PUT', body: data }),
  adminPublishAnnouncement: (id) => request(`/admin/announcements/${id}/publish`, { method: 'POST' }),
  adminUnpublishAnnouncement: (id) => request(`/admin/announcements/${id}/unpublish`, { method: 'POST' }),
  adminDeleteAnnouncement: (id) => request(`/admin/announcements/${id}`, { method: 'DELETE' }),
  // ประกาศ: ผู้ใช้ (ป๊อปอัพ/กระดิ่ง) + หน้าเข้าสู่ระบบ
  getAnnouncements: () => request('/announcements'),
  markAnnouncementsSeen: (ids) => request('/announcements/seen', { method: 'POST', body: { ids } }),
  getLoginAnnouncements: () => request('/announcements/login'),
  adminUsers: (params) => request('/admin/users', { params }),
  adminAdmins: () => request('/admin/admins'), // เจ้าของเท่านั้น
  adminAddAdmin: (data) => request('/admin/admins', { method: 'POST', body: data }), // { email, reason, password }
  adminRemoveAdmin: (id, data) => request(`/admin/admins/${id}`, { method: 'DELETE', body: data }), // { reason, password }
  adminTempPassword: (id, body) => request(`/admin/users/${id}/temp-password`, { method: 'POST', body }),
  guideSeen: () => request('/auth/guide-seen', { method: 'POST' }),
  setNewPassword: (body) => request('/auth/set-new-password', { method: 'POST', body }),
  adminSuspend: (id, reason) => request(`/admin/users/${id}/suspend`, { method: 'POST', body: { reason } }),
  adminUnsuspend: (id, reason) => request(`/admin/users/${id}/unsuspend`, { method: 'POST', body: { reason } }),
  adminUsernameRequests: (params) => request('/admin/username-requests', { params }),
  adminApproveUsername: (id) => request(`/admin/username-requests/${id}/approve`, { method: 'POST', body: {} }),
  adminRejectUsername: (id, reason) => request(`/admin/username-requests/${id}/reject`, { method: 'POST', body: { reason } }),

  updateProfile: (data) => request('/auth/profile', { method: 'PUT', body: data }),
  deleteAccount: (password) => request('/auth/account', { method: 'DELETE', body: { password } }),

  // categories
  getCategories: (params) => request('/categories', { params }), // params: { include_hidden: 1 } = รวมหมวดที่ซ่อน
  getMyCategories: () => request('/categories/mine'),
  createCategory: (data) => request('/categories', { method: 'POST', body: data }),
  updateCategory: (id, data) => request(`/categories/${id}`, { method: 'PUT', body: data }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: 'DELETE' }),
  restoreCategory: (id) => request(`/categories/${id}/restore`, { method: 'POST' }),

  // ผู้ช่วย AI (ข้อความถูกส่งไปบริการ AI ภายนอกเมื่อผู้ใช้เปิดใช้เท่านั้น)
  aiStatus: () => request('/ai/status'),
  aiConsent: (data) => request('/ai/consent', { method: 'PUT', body: data }),
  aiParseText: (data, signal) => request('/ai/parse-text', { method: 'POST', body: data, signal }), // signal: ยกเลิกได้ (ผู้ใช้กดยกเลิก หรือรอเกินเวลา)
  aiFeedback: (eventId, data) => request(`/ai/events/${eventId}/feedback`, { method: 'PUT', body: data }),
  aiRulesEvent: (data) => request('/ai/events/rules', { method: 'POST', body: data }), // สถิติ: ครั้งที่ใช้การแยกแบบกฎแทน AI (ไม่ส่งข้อความ)
  aiParseReceipt: (data, signal) => request('/ai/parse-receipt', { method: 'POST', body: data, signal }), // ส่งรูปใบเสร็จ (ย่อแล้ว) ให้ AI อ่าน

  // วางแผน: วิเคราะห์พฤติกรรม + เป้าหมายการออม + ให้ AI เขียนคำแนะนำจากตัวเลขสรุป (ผู้ใช้กดเอง)
  getPlanOverview: (month) => request('/plan/overview', { params: { month } }),
  dismissFreq: (id) => request(`/plan/freq/${id}/dismiss`, { method: 'POST' }),
  getPlanSummary: () => request('/plan/summary'),
  planAdvice: (signal) => request('/plan/advice', { method: 'POST', body: {}, signal }),
  planAdviceFeedback: (data) => request('/plan/advice/feedback', { method: 'PUT', body: data }),
  deletePlanAdvice: (month) => request('/plan/advice', { method: 'DELETE', params: { month } }),
  createGoal: (data) => request('/plan/goals', { method: 'POST', body: data }),
  updateGoal: (id, data) => request(`/plan/goals/${id}`, { method: 'PUT', body: data }),
  deleteGoal: (id) => request(`/plan/goals/${id}`, { method: 'DELETE' }),
  addGoalDeposit: (id, amount) => request(`/plan/goals/${id}/deposits`, { method: 'POST', body: { amount } }),
  getUsableGoals: (exclude) => request('/plan/goals/usable', { params: exclude ? { exclude } : {} }),
  completeGoal: (id) => request(`/plan/goals/${id}/complete`, { method: 'POST' }),
  returnGoalRemaining: (id) => request(`/plan/goals/${id}/return`, { method: 'POST' }),
  withdrawGoal: (id, amount, reason) => request(`/plan/goals/${id}/withdraw`, { method: 'POST', body: { amount, reason } }),
  planSimulate: (adjustments) => request('/plan/simulate', { method: 'POST', body: { adjustments } }),

  // รายการผ่อน
  getInstallments: () => request('/installments'),
  createInstallment: (data) => request('/installments', { method: 'POST', body: data }),
  updateInstallment: (id, data) => request(`/installments/${id}`, { method: 'PUT', body: data }),
  deleteInstallment: (id) => request(`/installments/${id}`, { method: 'DELETE' }),
  payInstallments: (data) => request('/installments/pay', { method: 'POST', body: data }), // { items: [{ plan_id, n, amount }], date }
  payoffInstallment: (id, data) => request(`/installments/${id}/payoff`, { method: 'POST', body: data }), // ปิดยอดก่อนกำหนด { amount, date }

  // transactions
  getTransactions: (params) => request('/transactions', { params }),
  getTypicalAmounts: () => request('/transactions/typical'), // ค่าปกติต่อรายการของแต่ละหมวด (เตือนยอดสูงผิดปกติ)
  exportTransactionsCsv: (params) => download('/transactions/export', params), // params: ตัวกรองเดียวกับ getTransactions (ไม่ส่ง page/limit)
  // นำเข้ารายการ: ข้อมูลประกอบ (params: { start, end } = รายการเดิมไว้ตรวจซ้ำ / { history: 1 } = รายละเอียดที่เคยบันทึก), ดึงชีตจากลิงก์, บันทึกทั้งชุด, ยกเลิกทั้งชุด
  importContext: (params) => request('/transactions/import/context', { params }),
  importSheet: (url) => request('/transactions/import/sheet', { method: 'POST', body: { url } }),
  importTransactions: (data) => request('/transactions/import', { method: 'POST', body: data }),
  undoImport: (batchId) => request(`/transactions/import/${batchId}`, { method: 'DELETE' }),
  createTransaction: (data) => request('/transactions', { method: 'POST', body: data }),
  updateTransaction: (id, data) => request(`/transactions/${id}`, { method: 'PUT', body: data }),
  adjustBalance: (data) => request('/transactions/adjust', { method: 'POST', body: data }), // ปรับยอดคงเหลือ { actual_balance, note }
  deleteTransaction: (id) => request(`/transactions/${id}`, { method: 'DELETE' }),

    // ตัวเรียกทั่วไป (ใช้กับ Dashboard.jsx)
    // ตัวเรียกทั่วไปแบบ axios (คืน { data: <JSON ทั้งก้อน> }) ใช้กับ Dashboard.jsx
  get: async (path, config) => ({
    data: await request(path, { params: config && config.params }),
  }),
  post: async (path, body) => ({ data: await request(path, { method: 'POST', body }) }),
  put: async (path, body) => ({ data: await request(path, { method: 'PUT', body }) }),
  delete: async (path) => ({ data: await request(path, { method: 'DELETE' }) }),

  // dashboard / budgets / notifications
  getDashboardSummary: (params) => request('/dashboard/summary', { params }),
  getDashboardInsights: (params) => request('/dashboard/insights', { params }),
  getBudgets: (params) => request('/budgets', { params }),
  createBudget: (data) => request('/budgets', { method: 'POST', body: data }),
  deleteBudget: (id) => request(`/budgets/${id}`, { method: 'DELETE' }),
  getNotifications: () => request('/notifications'),
  markNotificationRead: (id) =>
    request('/notifications', { method: 'PUT', body: { notification_id: id } }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'PUT' }),
};
