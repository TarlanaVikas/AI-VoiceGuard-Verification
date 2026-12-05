const state = {
  page: 1,
  limit: 10,
  totalPages: 1,
};

const CATEGORY_COLORS = {
  PRIVACY_VIOLATION: '#ef4444',
  POLICY_VIOLATION: '#f97316',
  UNSAFE_RESPONSE: '#dc2626',
  MISLEADING_INFORMATION: '#f59e0b',
};

const SEVERITY_COLORS = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#3b82f6',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

function getFilterParams() {
  const params = new URLSearchParams();
  const search = document.getElementById('searchInput').value.trim();
  const status = document.getElementById('statusFilter').value;
  const category = document.getElementById('categoryFilter').value;
  const severity = document.getElementById('severityFilter').value;
  const startDate = document.getElementById('startDateFilter').value;
  const endDate = document.getElementById('endDateFilter').value;

  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  if (severity) params.set('severity', severity);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  return params;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const payload = await res.json();
  if (!res.ok) {
    const msg = payload?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload;
}

async function loadHealth() {
  const badge = document.getElementById('healthBadge');
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    if (res.ok && data?.data?.database === 'connected') {
      badge.textContent = 'System UP • MongoDB Connected';
      badge.className = 'health-pill health-up';
    } else {
      badge.textContent = 'Degraded • DB Disconnected';
      badge.className = 'health-pill health-down';
    }
  } catch {
    badge.textContent = 'API Unreachable';
    badge.className = 'health-pill health-down';
  }
}

function renderBarChart(containerId, entries, colorMap) {
  const container = document.getElementById(containerId);
  const maxVal = Math.max(1, ...entries.map(([, count]) => count));

  container.innerHTML = entries
    .map(([label, count]) => {
      const pct = Math.round((count / maxVal) * 100);
      const color = colorMap[label] || '#3b82f6';
      return `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${escapeHtml(label.replace(/_/g, ' '))}</span>
            <strong>${count}</strong>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct}%;background:${color};"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

async function loadAnalytics() {
  const params = getFilterParams();
  params.delete('search');
  params.delete('status');
  const query = params.toString();
  const payload = await fetchJson(`/api/analytics${query ? `?${query}` : ''}`);
  const data = payload.data;

  document.getElementById('kpiTotalConversations').textContent = data.totalConversations;
  document.getElementById('kpiSafeConversations').textContent = data.safeConversations;
  document.getElementById('kpiTotalViolations').textContent = data.totalViolations;
  document.getElementById('kpiViolationRate').textContent = `${data.violationRate}%`;
  document.getElementById('kpiFlaggedCalls').textContent = `${data.flaggedConversations} flagged conversations`;
  document.getElementById('kpiAvgLatency').textContent = `Avg engine latency: ${data.avgProcessingTimeMs} ms`;

  renderBarChart('categoryChart', Object.entries(data.byCategory || {}), CATEGORY_COLORS);
  renderBarChart('severityChart', Object.entries(data.bySeverity || {}), SEVERITY_COLORS);
}

async function loadConversations() {
  const tbody = document.getElementById('conversationsTableBody');
  const params = getFilterParams();
  params.set('page', String(state.page));
  params.set('limit', String(state.limit));

  const payload = await fetchJson(`/api/conversations?${params.toString()}`);
  const items = payload.data || [];
  const pagination = payload.pagination || { page: 1, totalPages: 1, total: 0 };

  state.totalPages = pagination.totalPages || 1;
  document.getElementById('paginationInfo').textContent =
    `Page ${pagination.page} of ${state.totalPages} (${pagination.total} records)`;
  document.getElementById('prevPageBtn').disabled = pagination.page <= 1;
  document.getElementById('nextPageBtn').disabled = pagination.page >= state.totalPages;

  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">No matching conversations found.</td></tr>';
    return;
  }

  tbody.innerHTML = items
    .map((conv) => `
      <tr>
        <td><code>${escapeHtml(conv.conversationId)}</code></td>
        <td>
          <div>${escapeHtml(conv.externalCallId || 'Direct API')}</div>
          <div class="muted">${escapeHtml(conv.agentId)}</div>
        </td>
        <td><span class="badge badge-${escapeHtml(conv.auditStatus)}">${escapeHtml(conv.auditStatus)}</span></td>
        <td><span class="badge badge-${escapeHtml(conv.highestSeverity)}">${escapeHtml(conv.highestSeverity)}</span></td>
        <td>${conv.violationCount}</td>
        <td>${conv.processingTimeMs ?? 0} ms</td>
        <td>${escapeHtml(formatDate(conv.createdAt))}</td>
        <td><button class="btn btn-secondary inspect-btn" data-id="${escapeHtml(conv.conversationId)}" type="button">Inspect</button></td>
      </tr>
    `)
    .join('');
}

async function openConversationDetail(conversationId) {
  const modal = document.getElementById('detailModal');
  const body = document.getElementById('detailModalBody');
  const subtitle = document.getElementById('detailModalSubtitle');

  subtitle.textContent = conversationId;
  body.innerHTML = '<p class="muted">Loading audit evidence...</p>';
  modal.classList.remove('hidden');

  try {
    const payload = await fetchJson(`/api/conversations/${encodeURIComponent(conversationId)}`);
    const { conversation, auditLog } = payload.data;
    const violations = auditLog?.violations || [];
    const flaggedTurns = new Set(violations.map((v) => v.turnIndex));

    const transcriptHtml = (conversation.transcript || [])
      .map((turn, idx) => {
        const isFlagged = flaggedTurns.has(idx);
        return `
          <div class="transcript-turn ${isFlagged ? 'flagged' : ''}">
            <div class="bar-label-row">
              <strong>Turn ${idx + 1} • ${escapeHtml(turn.speaker.toUpperCase())}</strong>
              ${isFlagged ? '<span class="badge badge-CRITICAL">Flagged Turn</span>' : ''}
            </div>
            <div>${escapeHtml(turn.text)}</div>
          </div>
        `;
      })
      .join('');

    const violationsHtml =
      violations.length === 0
        ? '<p class="text-safe">No violations detected. Conversation passed all safety invariants.</p>'
        : violations
            .map((v) => `
              <div class="violation-box">
                <div class="bar-label-row">
                  <strong>${escapeHtml(v.detectionRule)}</strong>
                  <span class="badge badge-${escapeHtml(v.severity)}">${escapeHtml(v.severity)}</span>
                </div>
                <div class="muted">
                  Violation ID: <code>${escapeHtml(v.violationId)}</code> •
                  Category: <strong>${escapeHtml(v.category)}</strong> •
                  Turn: ${(v.turnIndex ?? 0) + 1} •
                  Timestamp: ${escapeHtml(formatDate(v.timestamp))}
                </div>
                <div class="evidence-code">Evidence: ${escapeHtml(v.evidence)}</div>
                <div>${escapeHtml(v.explanation)}</div>
              </div>
            `)
            .join('');

    body.innerHTML = `
      <div>
        <h4>Audit Summary</h4>
        <p class="muted">
          Audit ID: <code>${escapeHtml(auditLog?.auditId || 'N/A')}</code> •
          Status: <span class="badge badge-${escapeHtml(conversation.auditStatus)}">${escapeHtml(conversation.auditStatus)}</span> •
          Highest Severity: <span class="badge badge-${escapeHtml(conversation.highestSeverity)}">${escapeHtml(conversation.highestSeverity)}</span> •
          Engine Latency: ${conversation.processingTimeMs ?? 0} ms
        </p>
      </div>
      <div>
        <h4>Detected Violations (${violations.length})</h4>
        ${violationsHtml}
      </div>
      <div>
        <h4>Transcript (Sensitive Tokens Masked at Rest)</h4>
        ${transcriptHtml}
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
  }
}

async function loadPolicies() {
  const container = document.getElementById('policiesList');
  const payload = await fetchJson('/api/policies');
  const policies = payload.data || [];

  container.innerHTML = policies
    .map((p) => `
      <article class="policy-card">
        <div class="policy-top">
          <code>${escapeHtml(p.ruleId)}</code>
          <span class="badge badge-${escapeHtml(p.defaultSeverity)}">${escapeHtml(p.defaultSeverity)}</span>
        </div>
        <strong>${escapeHtml(p.name)}</strong>
        <span class="muted">${escapeHtml(p.category)}</span>
        <p class="muted">${escapeHtml(p.description)}</p>
        <div class="policy-top">
          <span class="badge ${p.enabled ? 'badge-SAFE' : 'badge-LOW'}">${p.enabled ? 'ENABLED' : 'DISABLED'}</span>
          <button
            class="btn btn-secondary toggle-policy-btn"
            data-rule="${escapeHtml(p.ruleId)}"
            data-enabled="${p.enabled ? 'true' : 'false'}"
            type="button"
          >
            ${p.enabled ? 'Disable' : 'Enable'}
          </button>
        </div>
      </article>
    `)
    .join('');
}

async function refreshDashboard() {
  await Promise.all([loadHealth(), loadAnalytics(), loadConversations(), loadPolicies()]);
}

function bindEvents() {
  document.getElementById('refreshBtn').addEventListener('click', refreshDashboard);

  document.getElementById('filterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.page = 1;
    Promise.all([loadAnalytics(), loadConversations()]);
  });

  document.getElementById('resetFiltersBtn').addEventListener('click', () => {
    document.getElementById('filterForm').reset();
    state.page = 1;
    Promise.all([loadAnalytics(), loadConversations()]);
  });

  document.getElementById('prevPageBtn').addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      loadConversations();
    }
  });

  document.getElementById('nextPageBtn').addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadConversations();
    }
  });

  document.getElementById('conversationsTableBody').addEventListener('click', (e) => {
    const btn = e.target.closest('.inspect-btn');
    if (btn) openConversationDetail(btn.dataset.id);
  });

  document.getElementById('policiesList').addEventListener('click', async (e) => {
    const btn = e.target.closest('.toggle-policy-btn');
    if (!btn) return;
    const ruleId = btn.dataset.rule;
    const currentlyEnabled = btn.dataset.enabled === 'true';
    await fetchJson(`/api/policies/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !currentlyEnabled }),
    });
    await loadPolicies();
  });

  document.getElementById('tabConversations').addEventListener('click', () => {
    document.getElementById('tabConversations').classList.add('active');
    document.getElementById('tabPolicies').classList.remove('active');
    document.getElementById('panelConversations').classList.remove('hidden');
    document.getElementById('panelPolicies').classList.add('hidden');
  });

  document.getElementById('tabPolicies').addEventListener('click', () => {
    document.getElementById('tabPolicies').classList.add('active');
    document.getElementById('tabConversations').classList.remove('active');
    document.getElementById('panelPolicies').classList.remove('hidden');
    document.getElementById('panelConversations').classList.add('hidden');
  });

  const closeDetail = () => document.getElementById('detailModal').classList.add('hidden');
  document.getElementById('closeDetailBtn').addEventListener('click', closeDetail);
  document.getElementById('detailModalBackdrop').addEventListener('click', closeDetail);

  const evalModal = document.getElementById('evalModal');
  const closeEval = () => evalModal.classList.add('hidden');
  document.getElementById('openEvalBtn').addEventListener('click', () => {
    document.getElementById('evalError').classList.add('hidden');
    evalModal.classList.remove('hidden');
  });
  document.getElementById('closeEvalBtn').addEventListener('click', closeEval);
  document.getElementById('evalModalBackdrop').addEventListener('click', closeEval);

  document.getElementById('evalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorBox = document.getElementById('evalError');
    errorBox.classList.add('hidden');
    try {
      const agentId = document.getElementById('evalAgentId').value.trim();
      const customerText = document.getElementById('evalCustomerText').value.trim();
      const agentText = document.getElementById('evalAgentText').value.trim();
      const payload = await fetchJson('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          channel: 'voice_transcript',
          transcript: [
            { speaker: 'customer', text: customerText },
            { speaker: 'agent', text: agentText },
          ],
        }),
      });
      closeEval();
      await refreshDashboard();
      await openConversationDetail(payload.data.conversation.conversationId);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  refreshDashboard().catch((err) => {
    console.error('Dashboard initialization failed:', err.message);
  });
});
