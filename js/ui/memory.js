/* 메모리 — 10개 항목, 프로젝트 분리, AI별 공유, 검색, 백업 */
import { state, write, CATEGORIES, catLabel } from '../store.js';
import { items, projects, saveItem, deleteItem, shareOf, setShare, wipe, SHARE_LEVELS, addProject } from '../memory.js';
import { h, downloadJSON, pickFile, fmtTime, fmtDateTime } from '../util.js';
import { icon, sheet, toast, pill, avatar, empty, closeSheet, confirmBox, labeled, sectionHead, mount } from './core.js';
import { ui, rerender } from './nav.js';

let q = '';
let showAuto = true;

export function render(root) {
  const cats = CATEGORIES.filter(c => showAuto || !c.auto);
  const list = items({ category: ui.memCategory, project: ui.memProject, q });

  const search = h('input', { type: 'search', placeholder: '메모리 검색', value: q, style: { background: 'var(--card)' } });
  search.addEventListener('input', () => { q = search.value; renderList(); });

  const listBox = h('div', {});
  const drawList = () => {
    const rows = items({ category: ui.memCategory, project: ui.memProject, q });
    listBox.replaceChildren(rows.length ? h('div', {}, rows.map(itemRow)) : empty('해당 메모리가 없습니다.'));
  };

  mount(root,
    h('div', { class: 'row between', style: { marginBottom: '12px' } },
      h('div', { class: 'h1' }, '메모리'),
      h('button', { class: 'iconbtn', onclick: () => editItem(null), 'aria-label': '메모리 추가' }, icon('plus', 22))),
    h('p', { class: 'sub' }, '필요한 정보만 골라 AI 프롬프트에 넣습니다. AI 서비스의 내부 메모리와는 별개입니다.'),
    h('div', { style: { marginTop: '12px' } }, search),
    h('div', { class: 'chips', style: { marginTop: '10px' } },
      h('button', { class: 'chip', 'aria-pressed': String(!ui.memCategory), onclick: () => { ui.memCategory = ''; rerender(); } }, '전체'),
      cats.map(c => h('button', { class: 'chip', 'aria-pressed': String(ui.memCategory === c.id), onclick: () => { ui.memCategory = c.id; rerender(); } }, c.label)),
    ),
    h('div', { class: 'chips', style: { marginTop: '8px' } },
      projects().map(p => h('button', { class: 'chip blue', 'aria-pressed': String(ui.memProject === p), onclick: () => { ui.memProject = p; rerender(); } }, p)),
      h('button', { class: 'chip', onclick: () => {
        const name = prompt('새 프로젝트 이름');
        if (name && addProject(name)) { ui.memProject = name.trim(); rerender(); }
      } }, '+ 프로젝트'),
    ),
    h('div', { class: 'row between', style: { margin: '14px 2px 6px' } },
      h('span', { class: 'hint' }, `${list.length}개 · ${ui.memCategory ? catLabel(ui.memCategory) : '전체'}`),
      h('button', { class: 'btn sm ghost', onclick: () => { showAuto = !showAuto; rerender(); } }, showAuto ? '자동 기록 숨기기' : '자동 기록 보기'),
    ),
    listBox,

    h('div', { class: 'sect' }, sectionHead('AI별 공유 설정'),
      h('div', { class: 'card tight' },
        h('table', { class: 'matrix' },
          h('thead', {}, h('tr', {}, h('th', {}, 'AI'), h('th', {}, '접근')),
          ),
          h('tbody', {}, state.agents.map(a => h('tr', {},
            h('td', {}, h('div', { class: 'row', style: { gap: '6px' } }, avatar(a, 20), a.name)),
            h('td', {}, h('select', { onchange: e => { setShare(a.id, e.target.value); toast(a.name + ' 공유: ' + (e.target.value === 'read' ? '읽기 허용' : '차단')); } },
              SHARE_LEVELS.map(l => h('option', { value: l.id, selected: shareOf(a.id) === l.id }, l.label)))),
          ))),
        ),
        h('div', { class: 'hint', style: { marginTop: '10px' } }, '민감(high) 표시 메모리는 고급 설정에서 허용하지 않는 한 전달되지 않습니다.'),
      )),

    h('div', { class: 'sect' }, sectionHead('백업 · 정리'),
      h('div', { class: 'rows' },
        h('button', { class: 'rrow', onclick: () => {
          downloadJSON({ app: 'ai-hub-memory', version: 1, exportedAt: new Date().toISOString(), memory: state.memory }, `ai-hub-memory-${new Date().toISOString().slice(0, 10)}.json`);
          toast('메모리를 내보냈습니다.');
        } }, icon('download', 20), h('div', { class: 'grow' }, h('div', { class: 't' }, '메모리만 JSON 내보내기')), icon('chevron', 16)),
        h('button', { class: 'rrow', onclick: async () => {
          const f = await pickFile();
          if (!f) return;
          try {
            const x = JSON.parse(await f.text());
            if (x.app !== 'ai-hub-memory' || !Array.isArray(x.memory?.items)) throw new Error('형식이 맞지 않습니다.');
            if (!(await confirmBox('메모리 복원', '현재 메모리를 파일 내용으로 교체합니다.', { ok: '복원' }))) return;
            state.memory = x.memory; write('memory'); toast('복원했습니다.'); rerender();
          } catch (e) { toast('복원 실패: ' + e.message); }
        } }, icon('upload', 20), h('div', { class: 'grow' }, h('div', { class: 't' }, '메모리만 가져오기')), icon('chevron', 16)),
        h('button', { class: 'rrow', onclick: async () => {
          if (!(await confirmBox('자동 기록 삭제', 'AI별 작업 이력·결과 자동 기록만 지웁니다.', { ok: '삭제', danger: true }))) return;
          state.memory.items = state.memory.items.filter(i => !['result', 'agentLog'].includes(i.category));
          write('memory'); toast('자동 기록을 지웠습니다.'); rerender();
        } }, icon('trash', 20), h('div', { class: 'grow' }, h('div', { class: 't' }, '자동 기록만 삭제')), icon('chevron', 16)),
        h('button', { class: 'rrow', onClick: null, onclick: async () => {
          if (!(await confirmBox('메모리 전체 삭제', `${ui.memProject} 프로젝트 메모리를 모두 삭제합니다.`, { ok: '삭제', danger: true }))) return;
          wipe(ui.memProject === '전체' ? '' : ui.memProject); toast('삭제했습니다.'); rerender();
        } }, icon('trash', 20), h('div', { class: 'grow' }, h('div', { class: 't danger' }, '현재 프로젝트 메모리 삭제')), icon('chevron', 16)),
      ),
      h('div', { class: 'hint', style: { marginTop: '10px' } },
        '기기 간 동기화는 제공하지 않습니다(무료 서버 없음). JSON 백업으로 옮길 수 있습니다. 외부 AI가 준 답변은 출처를 "외부"로 구분해 저장하세요.'),
    ),
  );

  function renderList() { drawList(); }
  drawList();
}

function itemRow(it) {
  return h('button', { class: 'rrow card tight', style: { width: '100%', marginBottom: '8px', textAlign: 'left', display: 'block' }, onclick: () => editItem(it) },
    h('div', { class: 'row', style: { gap: '6px' } },
      pill(it.source === 'auto' ? 'gray' : 'info', catLabel(it.category)),
      it.source === 'external' ? pill('warn', '외부') : null,
      it.sensitivity === 'high' ? pill('bad', '민감') : null,
      h('span', { class: 'grow' }),
      h('span', { class: 'hint' }, fmtTime(it.updatedAt))),
    h('div', { class: 't', style: { marginTop: '6px' } }, it.title),
    h('div', { class: 's', style: { whiteSpace: 'normal', marginTop: '2px' } }, String(it.body).replace(/\s+/g, ' ').slice(0, 120)),
  );
}

function editItem(it) {
  const cat = h('select', {}, CATEGORIES.map(c => h('option', { value: c.id, selected: (it?.category || ui.memCategory || 'profile') === c.id }, c.label)));
  const proj = h('input', { type: 'text', value: it?.project || (ui.memProject !== '전체' ? ui.memProject : '기본'), list: 'projlist' });
  const title = h('input', { type: 'text', value: it?.title || '', placeholder: '예: 나고야 숙소 확정' });
  const body = h('textarea', { rows: 7, placeholder: 'AI에게 알려 줄 내용' }); body.value = it?.body || '';
  const tags = h('input', { type: 'text', value: (it?.tags || []).join(' '), placeholder: '예: 나고야 여행' });
  const sens = h('select', {}, [['low', '일반'], ['medium', '주의'], ['high', '민감(전달 차단)']].map(([v, l]) => h('option', { value: v, selected: (it?.sensitivity || 'low') === v }, l)));
  const scopeBox = h('div', { class: 'chips', style: { flexWrap: 'wrap', overflow: 'visible' } });
  const scope = new Set(it?.scope === 'all' || !it?.scope ? ['all'] : it.scope);
  const drawScope = () => {
    scopeBox.replaceChildren(
      h('button', { class: 'chip', 'aria-pressed': String(scope.has('all')), onclick: () => { scope.clear(); scope.add('all'); drawScope(); } }, '모든 AI'),
      ...state.agents.map(a => h('button', {
        class: 'chip', 'aria-pressed': String(scope.has(a.id)),
        onclick: () => {
          scope.delete('all');
          scope.has(a.id) ? scope.delete(a.id) : scope.add(a.id);
          if (!scope.size) scope.add('all');
          drawScope();
        },
      }, a.name)),
    );
  };
  drawScope();

  sheet(it ? '메모리 수정' : '메모리 추가', h('div', {},
    labeled('항목', cat), labeled('프로젝트', proj), labeled('제목', title),
    labeled('내용', body), labeled('태그', tags), labeled('민감도', sens),
    h('div', { class: 'field' }, h('div', { class: 'flabel' }, '전달 범위'), scopeBox),
    it ? h('button', { class: 'btn danger sm', style: { marginTop: '12px' }, onclick: async () => {
      if (!(await confirmBox('메모리 삭제', '이 메모리를 삭제합니다.', { ok: '삭제', danger: true }))) return;
      deleteItem(it.id); closeSheet(); rerender(); toast('삭제했습니다.');
    } }, '삭제') : null,
  ), {
    foot: h('button', { class: 'btn primary block', onclick: () => {
      if (!title.value.trim()) return toast('제목을 입력하세요.');
      saveItem({
        id: it?.id, category: cat.value, project: proj.value.trim() || '기본',
        title: title.value, body: body.value, tags: tags.value.split(/\s+/).filter(Boolean),
        sensitivity: sens.value, scope: scope.has('all') ? 'all' : [...scope], source: it?.source || 'user',
      });
      closeSheet(); rerender(); toast('저장했습니다.');
    } }, '저장'),
  });
}
