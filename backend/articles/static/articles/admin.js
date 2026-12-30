// The articles in the admin: dragging into order, the parts of an article, and the important place of its cover.
(() => {
  const make = (tag, props = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
  };
  const button = (text, label, onclick, className = 'mini') => {
    const element = make('button', { type: 'button', textContent: text, className, onclick });
    element.setAttribute('aria-label', label);
    element.title = label;
    return element;
  };

  // ---- Order: by the dots, or by the arrows -----------------------------------------------------------------------

  const orderOf = (item) => item.querySelector('[name$="-sort_order"]');
  const DOTS = '<svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden="true">' +
    [4, 10, 16].map((y) => `<circle cx="4" cy="${y}" r="1.8"/><circle cx="10" cy="${y}" r="1.8"/>`).join('') + '</svg>';

  /** `items()` are the elements to order, in the order of the page. Returns a function that adds the controls. */
  function sortable(items) {
    const renumber = () => items().forEach((item, index) => { orderOf(item).value = index + 1; });
    const move = (item, step) => {
      const other = items()[items().indexOf(item) + step];
      if (!other) return;
      step < 0 ? item.after(other) : item.before(other); // as in a drag: a moved element loses the focus
      renumber();
    };
    const grip = (item) => {
      const element = make('span', { className: 'grip', title: 'اسحب لتغيير الترتيب', innerHTML: DOTS });
      element.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        element.setPointerCapture(event.pointerId);
        item.classList.add('is-dragged');
        const drag = ({ clientY }) => {
          const middle = (other) => { const box = other.getBoundingClientRect(); return box.top + box.height / 2; };
          // The neighbours move and not the item: an element that is moved loses the pointer
          const neighbour = (step) => items()[items().indexOf(item) + step];
          while (neighbour(-1) && clientY < middle(neighbour(-1))) item.after(neighbour(-1));
          while (neighbour(1) && clientY > middle(neighbour(1))) item.before(neighbour(1));
          if (clientY < 60) scrollBy(0, -14);
          if (clientY > innerHeight - 60) scrollBy(0, 14);
        };
        const drop = () => {
          element.removeEventListener('pointermove', drag);
          item.classList.remove('is-dragged');
          renumber();
        };
        element.addEventListener('pointermove', drag);
        element.addEventListener('lostpointercapture', drop, { once: true });
      });
      return element;
    };
    const arrows = (item) => [
      button('↑', 'انقل إلى أعلى', () => move(item, -1)),
      button('↓', 'انقل إلى أسفل', () => move(item, 1)),
    ];
    return { grip, arrows, renumber };
  }

  function setUpList() {
    const table = document.querySelector('#result_list');
    if (!table || !table.querySelector('tbody [name$="-sort_order"]')) return;
    const { grip, arrows } = sortable(() => [...table.tBodies[0].rows]);
    for (const row of table.tBodies[0].rows) {
      const input = orderOf(row);
      input.hidden = true;
      input.after(grip(row), ...arrows(row));
    }
  }

  // ---- A small text editor: bold and links only, kept as **bold** and [words](link) ---------------------------------

  const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
  const toHtml = (line) =>
    escapeHtml(line)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '<a href="$2">$1</a>');

  /** The lines of an editor. Each block is a line, and so is what stands between two breaks. */
  function linesOf(editor) {
    const lines = [''];
    const wrap = (text, before, after) => {
      const [, start, middle, end] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return middle ? start + before + middle + after + end : text;
    };
    const inline = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.data.replace(/\s+/g, ' ');
      if (node.nodeName === 'BR') return ' ';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const text = [...node.childNodes].map(inline).join('');
      if (node.matches('b, strong')) return wrap(text, '**', '**');
      if (node.matches('a')) {
        const href = node.getAttribute('href').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
        const bold = text.includes('**') ? '**' : ''; // the site reads the bold around a link, not inside it
        return wrap(text.replace(/\*\*|[[\]]/g, ''), `${bold}[`, `](${href})${bold}`);
      }
      return text;
    };
    const read = (parent) => {
      for (const node of parent.childNodes) {
        const isBlock = node.nodeType === Node.ELEMENT_NODE && node.matches('p, div, li, ul, ol');
        if (isBlock) {
          lines.push('');
          read(node);
          lines.push('');
        } else if (node.nodeName === 'BR') lines.push('');
        else lines[lines.length - 1] += inline(node);
      }
    };
    read(editor);
    return lines.map((line) => line.trim()).filter(Boolean);
  }

  let apps = []; // [slug, name] of each published app
  const appOptions = (first) => [new Option(first, ''), ...apps.map(([slug, name]) => new Option(name, slug))];

  function editorOf(lines, className, label, changed) {
    const editor = make('div', { className: `editor ${className}`, contentEditable: 'true' });
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    editor.setAttribute('aria-label', label);
    editor.innerHTML = (lines.length ? lines : ['']).map((line) => `<p>${toHtml(line) || '<br>'}</p>`).join('');
    let selected = null;
    const remember = () => {
      const selection = getSelection();
      if (selection.rangeCount && editor.contains(selection.anchorNode)) selected = selection.getRangeAt(0).cloneRange();
    };
    const run = (command, value) => {
      editor.focus();
      if (selected) {
        getSelection().removeAllRanges();
        getSelection().addRange(selected);
      }
      document.execCommand(command, false, value);
      remember();
      changed();
    };
    const link = (href, words) => {
      if (selected && !selected.collapsed) run('createLink', href);
      else run('insertHTML', `<a href="${escapeHtml(href)}">${escapeHtml(words)}</a>&nbsp;`);
    };
    editor.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
    editor.addEventListener('input', changed);
    ['keyup', 'mouseup', 'blur'].forEach((name) => editor.addEventListener(name, remember));
    editor.addEventListener('paste', (event) => {
      event.preventDefault();
      // Only the words: another page's fonts and colours stay out
      const rows = event.clipboardData.getData('text/plain').split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
      document.execCommand('insertHTML', false, rows.length > 1 ? rows.map((row) => `<p>${escapeHtml(row)}</p>`).join('') : escapeHtml(rows[0] ?? ''));
    });
    const picker = make('select', { ariaLabel: 'رابط تطبيق' }, ...appOptions('رابط تطبيق'));
    picker.addEventListener('change', () => {
      const name = picker.selectedOptions[0].text;
      if (picker.value) link(`/app/${picker.value}`, name);
      picker.value = '';
    });
    const bar = make('div', { className: 'editor-bar' },
      button('عريض', 'خط عريض للنص المحدد', () => run('bold'), 'tool bold'),
      button('رابط', 'رابط للنص المحدد', () => {
        const href = prompt('الصق الرابط. يبدأ بـ https://', 'https://');
        if (href && href !== 'https://') link(href.trim(), href.trim());
      }, 'tool'),
      button('إزالة الرابط', 'إزالة الرابط من النص المحدد', () => run('unlink'), 'tool'),
      picker);
    // The buttons must not take the selection away from the text
    bar.addEventListener('mousedown', (event) => event.target.closest('button') && event.preventDefault());
    return { element: make('div', {}, bar, editor), read: () => linesOf(editor) };
  }

  // ---- The parts of an article --------------------------------------------------------------------------------------

  const LINES = {
    text: ['', 'النص. كل سطر فقرة'],
    note: ['', 'نص التنبيه'],
    bullets: ['bullets', 'كل سطر نقطة'],
    steps: ['steps', 'كل سطر خطوة'],
    checklist: ['checklist', 'كل سطر بند يؤشّر عليه القارئ'],
  };
  const PAIRS = {
    apps: { hint: 'اختر التطبيقات، واكتب أمام كل واحد متى يحتاجه القارئ.', second: 'مثل: تصريح العمرة والروضة', add: 'أضف تطبيقًا' },
    calls: { hint: 'القارئ يضغط الرقم فيتصل به.', first: 'الرقم', second: 'متى يتصل به', add: 'أضف رقمًا' },
    faq: { hint: 'سؤال وجوابه.', first: 'السؤال', add: 'أضف سؤالًا' },
    sources: { hint: 'تظهر في نهاية المقال.', first: 'اسم المصدر', second: 'https://', add: 'أضف مصدرًا' },
  };

  function pairsOf(type, rows, changed) {
    const { hint, first, second, add } = PAIRS[type];
    const list = make('div', { className: `pairs ${type}` });
    const addRow = ([one, two] = ['', '']) => {
      const row = make('div', { className: 'pair' });
      let a;
      if (type === 'apps') {
        a = make('select', { ariaLabel: 'التطبيق' }, ...appOptions('اختر التطبيق'));
        if (one && !apps.some(([slug]) => slug === one)) a.add(new Option(`${one} (غير منشور)`, one));
      } else {
        a = make('input', { type: 'text', placeholder: first, ariaLabel: first });
        if (type === 'calls') a.dir = 'ltr';
      }
      a.value = one;
      let b;
      if (type === 'faq') {
        const answer = editorOf(two.split('\n').filter(Boolean), '', 'الجواب', changed);
        row.read = () => [a.value, answer.read().join('\n')];
        b = answer.element;
      } else {
        b = make('input', { type: 'text', placeholder: second, ariaLabel: type === 'sources' ? 'رابط المصدر' : second, value: two });
        if (type === 'sources') b.dir = 'ltr';
        row.read = () => [a.value, b.value];
      }
      row.append(a, b, make('div', { className: 'pair-tools' },
        button('↑', 'انقل إلى أعلى', () => { row.previousElementSibling?.before(row); changed(); }),
        button('↓', 'انقل إلى أسفل', () => { row.nextElementSibling?.after(row); changed(); }),
        button('✕', 'احذف السطر', () => { row.remove(); changed(); }, 'mini remove')));
      row.addEventListener('input', changed);
      row.addEventListener('change', changed);
      list.append(row);
      return a;
    };
    (rows.length ? rows : [undefined]).forEach((row) => addRow(row));
    return {
      element: make('div', {}, make('p', { className: 'article-hint', textContent: hint }), list,
        button(`+ ${add}`, add, () => addRow().focus(), 'tool')),
      read: () => [...list.children].map((row) => row.read()),
    };
  }

  function setUpParts() {
    const group = document.getElementById('parts-group');
    if (!group || !group.querySelector('.empty-form')) return;
    apps = JSON.parse(document.getElementById('article-apps').textContent);
    group.after(document.querySelector('.article-publishing'));
    const template = group.querySelector('.empty-form');
    const labels = Object.fromEntries([...template.querySelector('[name$="-type"]').options].map(({ value, text }) => [value, text]));
    const parts = () => [...group.querySelectorAll('.inline-related:not(.empty-form)')];
    const { grip, arrows, renumber } = sortable(parts);

    const setUp = (part, isOpen) => {
      const field = (name) => part.querySelector(`[name$="-${name}"]`);
      const type = field('type').value;
      const title = field('title');
      const store = field('rows');
      let rows = [];
      try { rows = JSON.parse(store.value || '[]') ?? []; } catch { /* starts empty */ }
      part.classList.add('part', `part-${type || 'none'}`);
      if (!type) return; // sent without a type: Django shows its own fields and message

      const excerpt = make('span', { className: 'excerpt' });
      const sumUp = () => {
        const words = store.value === '' ? [] : JSON.parse(store.value).map(([first]) =>
          type === 'apps' ? apps.find(([slug]) => slug === first)?.[1] ?? first : first.replace(/\*\*|\[|\]\([^)]*\)/g, ''));
        excerpt.textContent = [title.value, words.join(type === 'apps' || type === 'calls' ? '، ' : ' ')].filter(Boolean).join(': ').slice(0, 160);
      };
      let content = null;
      const changed = () => {
        if (content) store.value = JSON.stringify(content.read());
        sumUp();
      };
      if (LINES[type]) {
        const lines = editorOf(rows.map(([line]) => line), ...LINES[type], changed);
        const element = make('div', {}, make('p', { className: 'article-hint', textContent: LINES[type][1] }), lines.element);
        content = { element, read: () => lines.read().map((line) => [line]) };
      } else if (PAIRS[type]) content = pairsOf(type, rows, changed);

      const label = title.closest('.form-row').querySelector('label');
      label.textContent = type === 'image' ? 'وصف الصورة' : 'العنوان (اختياري)';
      if (content) store.closest('.form-row').append(content.element);
      title.addEventListener('input', sumUp);

      const image = field('image');
      image.addEventListener('change', () => {
        part.querySelector('.picked')?.remove();
        const [file] = image.files;
        if (file) image.before(make('img', { className: 'picked', alt: '', src: URL.createObjectURL(file) }));
      });

      const toggle = button('', 'افتح هذا الجزء أو أغلقه', () => open(!part.classList.contains('is-open')), 'part-toggle');
      toggle.append(make('b', { textContent: labels[type] }), excerpt);
      const open = (value) => {
        part.classList.toggle('is-open', value);
        toggle.setAttribute('aria-expanded', value);
      };
      const erase = part.querySelector('[name$="-DELETE"]')
        ?? store.insertAdjacentElement('afterend', make('input', { type: 'checkbox', hidden: true, name: store.name.replace(/rows$/, 'DELETE') }));
      const showErased = () => {
        part.classList.toggle('is-removed', erase.checked);
        remove.textContent = erase.checked ? 'تراجع' : '✕';
        remove.title = erase.checked ? 'تراجع عن الحذف' : 'احذف هذا الجزء';
        remove.setAttribute('aria-label', remove.title);
      };
      const remove = button('✕', 'احذف هذا الجزء', () => { erase.checked = !erase.checked; showErased(); }, 'mini remove');
      showErased();
      part.prepend(make('div', { className: 'part-head' }, grip(part), toggle, ...arrows(part), remove));
      sumUp();
      open(isOpen || !!part.querySelector('.errorlist'));
    };

    // Django lists the parts as they were saved, or as they were sent when something was wrong
    const saved = parts().sort((a, b) => orderOf(a).value - orderOf(b).value);
    saved.forEach((part) => {
      template.before(part);
      setUp(part, false);
    });

    let next = '';
    document.addEventListener('formset:added', ({ target, detail }) => {
      if (detail.formsetName !== 'parts') return;
      target.querySelector('[name$="-type"]').value = next;
      setUp(target, true);
      renumber();
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      target.querySelector(next === 'text' ? '[name$="-title"]' : '.editor, .pairs select, .pairs input, [name$="-title"]')?.focus();
    });
    const adder = make('div', { className: 'part-adder' }, make('span', { textContent: 'أضف جزءًا:' }));
    for (const [type, label] of Object.entries(labels)) {
      if (!type) continue;
      adder.append(button(`+ ${label}`, `أضف: ${label}`, () => {
        next = type;
        group.querySelector('.add-row a').click();
      }, 'tool'));
    }
    group.querySelector('fieldset').append(adder);
  }

  // ---- The cover -----------------------------------------------------------------------------------------------------

  function setUpCover() {
    const cover = document.querySelector('[data-cover]');
    if (!cover) return;
    const [x, y] = ['id_focus_x', 'id_focus_y'].map((id) => document.getElementById(id));
    const views = cover.querySelector('.cover-views');
    const whole = cover.querySelector('.cover-whole');
    const dot = cover.querySelector('.cover-dot');
    const images = cover.querySelectorAll('img');
    const place = (left, top) => {
      [x.value, y.value] = [left, top].map((value) => Math.round(Math.min(100, Math.max(0, value))));
      Object.assign(dot.style, { left: `${x.value}%`, top: `${y.value}%` });
      images.forEach((image) => { image.style.objectPosition = `${x.value}% ${y.value}%`; });
    };
    place(+x.value, +y.value);
    dot.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      dot.focus();
      dot.setPointerCapture(event.pointerId);
      const box = whole.getBoundingClientRect();
      const drag = ({ clientX, clientY }) => place(((clientX - box.left) / box.width) * 100, ((clientY - box.top) / box.height) * 100);
      dot.addEventListener('pointermove', drag);
      dot.addEventListener('lostpointercapture', () => dot.removeEventListener('pointermove', drag), { once: true });
    });
    dot.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
      if (!step) return;
      event.preventDefault();
      place(+x.value + step[0], +y.value + step[1]);
    });
    cover.querySelector('[type=file]').addEventListener('change', ({ target }) => {
      const [file] = target.files;
      if (!file) return;
      const url = URL.createObjectURL(file);
      images.forEach((image) => { image.src = url; });
      views.hidden = false;
      place(50, 50);
    });
  }

  // ---- "Save and preview": the click opens a tab, and the saved page sends it to the preview --------------------------

  function setUpPreview() {
    const TAB = 'article-preview';
    const save = document.querySelector('[name="_preview"]');
    if (!save) return;
    const row = save.parentElement;
    document.querySelector('.submit-row [name="_continue"]')?.after(save);
    row.remove();
    save.addEventListener('click', () => {
      window.open('', TAB);
      sessionStorage.setItem(TAB, '1');
    });
    if (!sessionStorage.getItem(TAB)) return;
    sessionStorage.removeItem(TAB);
    const link = document.getElementById(TAB);
    if (location.hash === '#preview' && link) window.open(link.href, TAB);
    else window.open('', TAB)?.close(); // something was wrong, and nothing was saved
  }

  // ---- Leaving with something that is not saved -----------------------------------------------------------------------

  function setUpWarning() {
    const form = document.querySelector('#article_form, #changelist-form');
    if (!form) return;
    const state = () => JSON.stringify([...new FormData(form)].map(([name, value]) => [name, value.name ?? value]));
    const saved = state();
    let isSent = false;
    form.addEventListener('submit', () => { isSent = true; });
    addEventListener('beforeunload', (event) => { if (!isSent && state() !== saved) event.preventDefault(); });
  }

  document.addEventListener('DOMContentLoaded', () => {
    setUpList();
    setUpParts();
    setUpCover();
    setUpPreview();
    setUpWarning();
  });
})();
