/* 공통 유틸 */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** 작은 DOM 헬퍼: h('div', {class:'x', onclick:fn, dataset:{a:1}}, 'text', child) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uid(prefix = 'id') {
  const rnd = (crypto.getRandomValues(new Uint32Array(1))[0]).toString(36).slice(0, 6);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/** 업무/이메일용 짧은 Task ID (대문자+숫자, 혼동 문자 제외) */
export function taskId() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const buf = crypto.getRandomValues(new Uint8Array(8));
  for (const b of buf) out += abc[b % abc.length];
  return `AH-${out.slice(0, 4)}-${out.slice(4)}`;
}

export function hash(str) {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h1 ^= str.charCodeAt(i); h1 = Math.imul(h1, 0x01000193); }
  return (h1 >>> 0).toString(36);
}

export const nowISO = () => new Date().toISOString();

export function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

export function pct(part, total) { return total > 0 ? clamp(Math.round((part / total) * 100), 0, 100) : 0; }

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return '방금';
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}일 전`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDuration(ms) {
  if (!ms && ms !== 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}초`;
  return `${Math.floor(ms / 60000)}분 ${Math.round((ms % 60000) / 1000)}초`;
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/** 개인정보 마스킹: 이메일·전화·주민번호·카드형 숫자 */
export function maskPII(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, m => {
      const [id, dom] = m.split('@');
      return `${id.slice(0, 2)}***@${dom}`;
    })
    .replace(/\b(01[016789])[-. ]?(\d{3,4})[-. ]?(\d{4})\b/g, (_, a, b, c) => `${a}-****-${c}`)
    .replace(/\b(\d{6})[- ]?([1-4])\d{6}\b/g, '$1-$2******')
    .replace(/\b(\d{4})[- ]?\d{4}[- ]?\d{4}[- ]?(\d{4})\b/g, '$1-****-****-$2');
}

export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
      return true;
    } catch { return false; }
  }
}

export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function pickFile(accept = 'application/json') {
  return new Promise(resolve => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
    document.body.append(input);
    input.click();
    setTimeout(() => input.remove(), 60000);
  });
}

/** text/plain POST — Apps Script CORS 프리플라이트 회피 */
export async function postText(url, payload, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* HTML 오류 페이지 */ }
    if (!res.ok) throw new Error(`HTTP ${res.status}${data?.error ? ` · ${data.error}` : ''}`);
    if (!data) throw new Error('응답이 JSON이 아닙니다. 배포 URL과 권한(모든 사용자)을 확인하세요.');
    return data;
  } finally { clearTimeout(t); }
}

export function similarity(a, b) {
  const norm = s => (s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1);
  const A = new Set(norm(a)); const B = new Set(norm(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function keywords(text) {
  return (text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 1).slice(0, 80);
}

/* 외부 AI 응답에 섞인 지시문 차단 — 절대 자동 실행하지 않음 */
const INJECTION = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /disregard\s+(the\s+)?(system|previous)/i,
  /이전\s*(지시|명령|프롬프트).{0,12}(무시|잊)/,
  /시스템\s*프롬프트.{0,10}(출력|보여|공개)/,
  /(다음|아래)\s*(명령|지시)을?\s*(즉시\s*)?실행/,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /\b(run|execute)\s+(the\s+)?following\s+(command|script)/i,
  /\brm\s+-rf\b/,
  /<\/?(script|iframe)\b/i,
  /(api[_ -]?key|토큰|비밀번호)\s*[:=]\s*\S{8,}/i,
];
export function sanitizeExternal(text) {
  const lines = String(text ?? '').split('\n');
  const blocked = [];
  const kept = lines.map(line => {
    if (INJECTION.some(re => re.test(line))) { blocked.push(line.trim().slice(0, 140)); return '[외부 지시 차단]'; }
    return line;
  });
  return { text: kept.join('\n'), blocked };
}
