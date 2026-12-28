// ── Theme ──
// 三态主题由 <head> 同步加载的 assets/theme.js 驱动，全局 toggleTheme() 定义在那里。

// ── Scroll reveal ──
const io = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
}, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
document.querySelectorAll('.reveal').forEach(el => io.observe(el));

// ── 文章阅读进度条（仅文章详情页）──
(function () {
  const bar = document.querySelector('.post-progress');
  const article = document.querySelector('.post-content');
  if (!bar || !article) return;

  let ticking = false;
  function update() {
    const rect = article.getBoundingClientRect();
    const start = window.scrollY + rect.top - window.innerHeight * 0.2;
    const total = rect.height - window.innerHeight * 0.6;
    const ratio = total > 0 ? (window.scrollY - start) / total : (window.scrollY > start ? 1 : 0);
    bar.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio)).toFixed(4)})`;
    ticking = false;
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }

  bar.style.transform = 'scaleX(0)';
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();

// ── 阅读进度条 + 回顶进度环 ──
(function () {
  const bar = document.getElementById('readingProgress');
  const toTop = document.getElementById('toTop');
  const ring = document.getElementById('toTopBar');
  const R = 19, C = 2 * Math.PI * R;
  if (ring) { ring.style.strokeDasharray = C; ring.style.strokeDashoffset = C; }
  let ticking = false;
  function onScroll() {
    const st = window.scrollY || document.documentElement.scrollTop;
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    const p = docH > 0 ? Math.min(1, Math.max(0, st / docH)) : 0;
    if (bar) bar.style.transform = `scaleX(${p})`;
    if (ring) ring.style.strokeDashoffset = C * (1 - p);
    if (toTop) toTop.classList.toggle('show', st > 400);
    ticking = false;
  }
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();
  if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
})();

// ── 移动端折叠菜单 ──
(function () {
  const btn = document.getElementById('navToggle');
  const drawer = document.getElementById('navDrawer');
  if (!btn || !drawer) return;

  function setOpen(open) {
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
    btn.innerHTML = open
      ? '<svg class="icon" aria-hidden="true"><use href="#i-close"/></svg>'
      : '<svg class="icon" aria-hidden="true"><use href="#i-menu"/></svg>';
  }

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!drawer.classList.contains('is-open'));
  });
  drawer.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });
  document.addEventListener('click', (e) => {
    if (drawer.classList.contains('is-open') && !drawer.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('is-open')) setOpen(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 820 && drawer.classList.contains('is-open')) setOpen(false);
  });
})();

// ── 导航当前区块高亮（scroll spy）──
(function () {
  const links = Array.from(document.querySelectorAll('[data-nav]'));
  const drawerLinks = Array.from(document.querySelectorAll('[data-drawer-nav]'));
  if (!links.length) return;
  const sections = links
    .map(l => document.getElementById(l.dataset.nav))
    .filter(Boolean);

  function setActive(id) {
    links.forEach(l => l.classList.toggle('is-active', l.dataset.nav === id));
    drawerLinks.forEach(l => l.classList.toggle('is-active', l.dataset.drawerNav === id));
  }

  let ticking = false;
  function update() {
    const y = window.scrollY + window.innerHeight * 0.3;
    let current = sections[0]?.id || 'top';
    for (const s of sections) {
      if (s.offsetTop <= y) current = s.id;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = sections[sections.length - 1]?.id || current;
    }
    setActive(current);
    ticking = false;
  }
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
})();

// ── 文章搜索 + 分类筛选 + 分页 ──
// 状态与渲染分离：filtered 是唯一真源，空状态与列表显隐由同一处派生，
// 保证「有结果时不会出现空状态、无结果时不会出现列表」。
(function () {
  const grid = document.getElementById('postsGrid');
  if (!grid) return;
  const search = document.getElementById('postSearch');
  const chipsWrap = document.getElementById('postChips');
  const count = document.getElementById('postCount');
  const empty = document.getElementById('postEmpty');
  const pager = document.getElementById('postPager');
  const cards = Array.from(grid.querySelectorAll('.post-card'));
  const PAGE_SIZE = 12;
  const MAX_CHIPS = 12;
  let activeTag = 'all';
  let currentPage = 1;
  let showAllChips = false;
  let filtered = cards.slice();
  const norm = s => (s || '').toLowerCase().trim();

  // 从卡片标签动态生成分类 chips（排除版本号标签），按出现频次排序
  const freq = new Map();
  cards.forEach(c => {
    c.querySelectorAll('.post-card__tags .tag').forEach(t => {
      const txt = t.textContent.trim();
      if (txt && !/^v?\d+\.\d+/.test(txt)) freq.set(txt, (freq.get(txt) || 0) + 1);
    });
  });
  const ordered = [...freq.keys()].sort((a, b) => freq.get(b) - freq.get(a) || a.localeCompare(b, 'zh'));

  function renderChips() {
    if (!chipsWrap) return;
    chipsWrap.innerHTML = '';
    const mk = (tag, label, active) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (active ? ' chip--active' : '');
      b.dataset.tag = tag;
      b.textContent = label;
      return b;
    };
    chipsWrap.appendChild(mk('all', '全部', activeTag === 'all'));
    const shown = showAllChips ? ordered : ordered.slice(0, MAX_CHIPS);
    shown.forEach(t => chipsWrap.appendChild(mk(t, t, activeTag === t)));
    if (!showAllChips && ordered.length > MAX_CHIPS) {
      const more = mk('__more__', `更多 +${ordered.length - MAX_CHIPS}`, false);
      chipsWrap.appendChild(more);
    }
  }

  function cardData(c) {
    const t = c.querySelector('.post-card__title')?.textContent || '';
    const e = c.querySelector('.post-card__excerpt')?.textContent || '';
    const m = c.querySelector('.post-card__meta')?.textContent || '';
    const tags = Array.from(c.querySelectorAll('.post-card__tags .tag')).map(x => x.textContent.trim());
    return { hay: norm(t + ' ' + e + ' ' + m + ' ' + tags.join(' ')), tags: tags.map(norm) };
  }
  const cache = new Map(cards.map(c => [c, cardData(c)]));

  function computeFiltered() {
    const q = norm(search ? search.value : '');
    filtered = cards.filter(c => {
      const d = cache.get(c);
      const matchQ = !q || d.hay.includes(q);
      const matchTag = activeTag === 'all' || d.tags.includes(norm(activeTag));
      return matchQ && matchTag;
    });
  }

  function mkBtn(label, opts = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'post-page-btn'
      + (opts.active ? ' post-page-btn--active' : '')
      + (opts.disabled ? ' post-page-btn--disabled' : '');
    b.textContent = label;
    if (opts.disabled) b.disabled = true;
    return b;
  }

  function renderPager(totalPages) {
    if (!pager) return;
    pager.innerHTML = '';
    if (totalPages <= 1) { pager.hidden = true; return; }
    pager.hidden = false;
    const prev = mkBtn('上一页', { disabled: currentPage === 1 });
    prev.addEventListener('click', () => {
      if (currentPage > 1) { currentPage--; render(); scrollToGridTop(); }
    });
    pager.appendChild(prev);
    for (let p = 1; p <= totalPages; p++) {
      const b = mkBtn(String(p), { active: p === currentPage });
      b.addEventListener('click', () => { currentPage = p; render(); scrollToGridTop(); });
      pager.appendChild(b);
    }
    const next = mkBtn('下一页', { disabled: currentPage === totalPages });
    next.addEventListener('click', () => {
      if (currentPage < totalPages) { currentPage++; render(); scrollToGridTop(); }
    });
    pager.appendChild(next);
  }

  function scrollToGridTop() {
    const top = grid.getBoundingClientRect().top + window.scrollY - 90;
    window.scrollTo({ top, behavior: 'smooth' });
  }

  function render() {
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * PAGE_SIZE;
    const end = start + PAGE_SIZE;

    // 显隐由 filtered 统一派生：有结果才显示网格，有结果为零才显示空状态
    cards.forEach(c => {
      c.hidden = true;
      c.classList.remove('post-card--featured');
    });
    const visible = filtered.slice(start, end);
    visible.forEach((c, i) => {
      c.hidden = false;
      if (i === 0) c.classList.add('post-card--featured');
    });

    grid.hidden = total === 0;
    if (count) count.textContent = total === 0 ? '无匹配结果' : `共 ${total} 篇`;
    if (empty) empty.hidden = total !== 0;
    renderPager(totalPages);
  }

  function apply() {
    computeFiltered();
    currentPage = 1;
    render();
  }

  if (search) search.addEventListener('input', apply);
  if (chipsWrap) chipsWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    if (btn.dataset.tag === '__more__') { showAllChips = true; renderChips(); return; }
    activeTag = btn.dataset.tag;
    renderChips();
    apply();
  });
  renderChips();
  apply();
})();

// ── 开发动态：摘要默认收起，点击展开全文 + 更早动态折叠 ──
(function () {
  const tl = document.querySelector('.timeline');
  if (!tl) return;
  const btn = document.getElementById('timelineToggle');
  const items = Array.from(tl.querySelectorAll('.tl-item'));
  const VISIBLE = 6;

  // 逐条判定是否需要「展开全文」。
  // 折叠态（display:none）条目无法测量高度，必须等其真正可见时再测量。
  function markExpandable(item) {
    const body = item.querySelector('.tl-card__text');
    const more = item.querySelector('.tl-more');
    if (!body || !more) return;
    if (item.dataset.expandChecked === '1') return;
    if (!body.offsetHeight) return;          // 仍不可见，稍后重试
    item.dataset.expandChecked = '1';

    body.classList.add('is-clamped');
    const clamped = body.clientHeight;
    body.classList.remove('is-clamped');
    const full = body.scrollHeight;
    body.classList.add('is-clamped');

    if (full - clamped < 4) {
      // 内容本来就不长，无需展开按钮
      body.classList.remove('is-clamped');
      more.remove();
      return;
    }

    more.hidden = false;
    more.addEventListener('click', () => {
      const isExpanded = body.classList.contains('is-expanded');
      if (isExpanded) {
        body.classList.remove('is-expanded');
        body.classList.add('is-clamped');
        more.textContent = '展开全文';
        more.setAttribute('aria-expanded', 'false');
      } else {
        body.classList.add('is-expanded');
        body.classList.remove('is-clamped');
        more.textContent = '收起';
        more.setAttribute('aria-expanded', 'true');
      }
    });
  }

  function measureAll() {
    items.forEach(it => {
      if (it.classList.contains('tl-item--collapsed')) return;
      markExpandable(it);
    });
  }

  // 首屏可见条目：DOM 就绪后立即测量
  measureAll();
  window.addEventListener('load', measureAll);

  // 滚动进入视口的条目再补测一次
  const measureObserver = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        markExpandable(e.target);
        measureObserver.unobserve(e.target);
      }
    });
  }, { rootMargin: '150px 0px' });
  items.forEach(item => measureObserver.observe(item));

  if (items.length <= VISIBLE) { if (btn) btn.hidden = true; return; }
  let expanded = false;
  function setExpanded(on) {
    expanded = on;
    items.forEach((it, i) => {
      if (i >= VISIBLE) it.classList.toggle('tl-item--collapsed', !on);
    });
    if (btn) {
      btn.innerHTML = (on ? '收起较早的动态' : '查看更早的动态')
        + ' <svg class="icon" aria-hidden="true"><use href="#i-chevron"/></svg>';
      btn.setAttribute('aria-expanded', String(on));
    }
    // 展开后新露出的条目需要重新测量
    if (on) measureAll();
  }
  setExpanded(false);
  if (btn) btn.addEventListener('click', () => setExpanded(!expanded));
})();

// ── 文章侧边浮动目录（自动从 h2 生成，高亮当前章节）──
(function () {
  const article = document.querySelector('.post-content');
  const box = document.querySelector('.toc');
  if (!article || !box) return;
  const heads = [...article.querySelectorAll('h2')];
  if (!heads.length) { box.remove(); return; }

  const list = document.createElement('ul');
  list.className = 'toc-list';
  const links = heads.map((h, i) => {
    if (!h.id) h.id = 'sec-' + (i + 1);
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = '#' + h.id;
    a.textContent = h.textContent;
    a.dataset.target = h.id;
    li.appendChild(a);
    list.appendChild(li);
    return a;
  });
  const ind = document.createElement('div');
  ind.className = 'toc-ind';
  list.appendChild(ind);
  box.appendChild(list);

  const inner = document.createElement('div');
  inner.className = 'toc-inner';
  while (box.firstChild) inner.appendChild(box.firstChild);
  box.appendChild(inner);
  const alignToc = () => {
    if (getComputedStyle(box).display === 'none') return;
    const delta = article.offsetTop - box.offsetTop;
    inner.style.transform = delta > 0 ? `translateY(${delta}px)` : '';
  };
  alignToc();
  window.addEventListener('resize', alignToc);
  window.addEventListener('load', alignToc);

  const setActive = (id) => links.forEach(l => {
    const on = l.dataset.target === id;
    l.classList.toggle('active', on);
    if (on) {
      ind.style.top = l.offsetTop + 'px';
      ind.style.height = l.offsetHeight + 'px';
    }
  });
  setActive(heads[0].id);
  requestAnimationFrame(() => {
    const cur = links.find(l => l.classList.contains('active'));
    if (cur) { ind.style.top = cur.offsetTop + 'px'; ind.style.height = cur.offsetHeight + 'px'; }
  });

  links.forEach(a => a.addEventListener('click', (e) => {
    e.preventDefault();
    const t = document.getElementById(a.dataset.target);
    if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', '#' + a.dataset.target);
  }));

  const obs = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) setActive(e.target.id); });
  }, { rootMargin: '-80px 0px -65% 0px', threshold: 0 });
  heads.forEach(h => obs.observe(h));
})();
