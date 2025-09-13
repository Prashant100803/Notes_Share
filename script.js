// File: script.js
(function(){
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const store = {
    get(key, fallback){
      try{ return JSON.parse(localStorage.getItem(key)) ?? fallback; }catch{ return fallback }
    },
    set(key, val){ localStorage.setItem(key, JSON.stringify(val)); },
    remove(key){ localStorage.removeItem(key); }
  };

  const KEYS = {
    users: 'ns_users',
    me: 'ns_current_user',
    notes: 'ns_notes'
  };

  function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36) }
  function fmtDate(ts){ return new Date(ts).toLocaleString() }
  function fmtSize(bytes){
    if(!bytes && bytes !== 0) return '—';
    const u = ['B','KB','MB','GB'];
    let i = 0, b = bytes;
    while(b >= 1024 && i < u.length-1){ b/=1024; i++; }
    return `${b.toFixed(b<10?1:0)} ${u[i]}`;
  }

  // Auth helpers
  function currentUser(){ return store.get(KEYS.me, null); }
  function requireAuth(){
    const me = currentUser();
    if(!me){ window.location.href = 'login.html'; }
    return me;
  }

  function setNav(){
    const me = currentUser();
    const inEls = $$('[data-auth="in"]');
    const outEls = $$('[data-auth="out"]');
    inEls.forEach(el => el.style.display = me ? 'flex' : 'none');
    outEls.forEach(el => el.style.display = me ? 'none' : 'inline-flex');
    const nameSpan = $('#navUserName');
    if(nameSpan && me){ nameSpan.textContent = me.name.split(' ')[0]; }
    const uploadBtn = $('#uploadBtn');
    if(uploadBtn){ uploadBtn.style.display = me ? 'inline-flex' : 'inline-flex'; }
    const logoutBtn = $('#logoutBtn');
    if(logoutBtn){ logoutBtn.addEventListener('click', () => { store.remove(KEYS.me); window.location.href = 'index.html'; }); }
  }

  function setYear(){ const y = $('#year'); if(y) y.textContent = new Date().getFullYear(); }

  function setupHamburger(){
    const btn = $('#hamburger');
    const nav = $('#navLinks');
    if(!btn || !nav) return;
    btn.addEventListener('click', () => {
      const open = nav.style.display === 'flex';
      nav.style.display = open ? 'none' : 'flex';
      btn.setAttribute('aria-expanded', String(!open));
    });
  }

  // Register
  function handleRegister(){
    const form = $('#registerForm');
    if(!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const name = fd.get('name').toString().trim();
      const email = fd.get('email').toString().trim().toLowerCase();
      const password = fd.get('password').toString();
      const confirm = fd.get('confirm').toString();
      const error = $('#registerError');

      if(password.length < 6){ return showError(error, 'Password must be at least 6 characters.'); }
      if(password !== confirm){ return showError(error, 'Passwords do not match.'); }

      const users = store.get(KEYS.users, []);
      if(users.some(u => u.email === email)){
        return showError(error, 'Email already registered. Try logging in.');
      }
      const user = { id: uid(), name, email, password };
      users.push(user);
      store.set(KEYS.users, users);
      store.set(KEYS.me, { id: user.id, name: user.name, email: user.email });
      window.location.href = 'upload.html';
    });
  }

  // Login
  function handleLogin(){
    const form = $('#loginForm');
    if(!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const email = fd.get('email').toString().trim().toLowerCase();
      const password = fd.get('password').toString();
      const error = $('#loginError');
      const users = store.get(KEYS.users, []);
      const user = users.find(u => u.email === email && u.password === password);
      if(!user){ return showError(error, 'Invalid email or password.'); }
      store.set(KEYS.me, { id: user.id, name: user.name, email: user.email });
      window.location.href = 'upload.html';
    });
  }

  // Upload
  function handleUpload(){
    const form = $('#uploadForm');
    if(!form) return;
    const me = requireAuth();
    const fileInput = $('#fileInput');
    const dropzone = $('#dropzone');
    const error = $('#uploadError');

    // Drag & drop
    ;['dragover','dragenter'].forEach(ev => dropzone.addEventListener(ev, (e)=>{ e.preventDefault(); dropzone.classList.add('drag'); }));
    ;['dragleave','drop'].forEach(ev => dropzone.addEventListener(ev, ()=> dropzone.classList.remove('drag')));
    dropzone.addEventListener('drop', (e)=>{ e.preventDefault(); fileInput.files = e.dataTransfer.files; });
    dropzone.addEventListener('click', ()=> fileInput.click());
    dropzone.addEventListener('keypress', (e)=>{ if(e.key==='Enter' || e.key===' '){ fileInput.click(); }});

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = fileInput.files[0];
      const subject = $('#subject').value.trim();
      const description = $('#description').value.trim();
      if(!file){ return showError(error, 'Please choose a file.'); }
      if(!subject){ return showError(error, 'Subject is required.'); }

      try{
        const dataUrl = await readFileAsDataURL(file);
        const all = store.get(KEYS.notes, []);
        const note = {
          id: uid(),
          title: file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          mime: file.type || 'application/octet-stream',
          size: file.size,
          subject,
          description,
          uploadedBy: me.name,
          userId: me.id,
          createdAt: Date.now(),
          dataUrl
        };
        all.push(note);
        store.set(KEYS.notes, all);
        window.location.href = 'notes.html';
      }catch(err){
        showError(error, 'Failed to read file. Try a smaller file.');
      }
    });
  }

  function readFileAsDataURL(file){
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(file);
    });
  }

  function showError(el, msg){ if(!el) return; el.textContent = msg; el.classList.add('show'); setTimeout(()=> el.classList.remove('show'), 5000); }

  // List / Search / Sort
  function handleNotesPage(){
    const grid = $('#notesGrid');
    if(!grid) return;
    const notes = store.get(KEYS.notes, []);
    const empty = $('#emptyState');
    const search = $('#search');
    const subjectSel = $('#subjectFilter');
    const sortSel = $('#sortBy');

    // Subjects
    const subjects = Array.from(new Set(notes.map(n => n.subject))).sort();
    subjects.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = s; subjectSel.appendChild(opt);
    });

    function applyRender(){
      const q = (search.value || '').toLowerCase();
      const subj = subjectSel.value;
      const sort = sortSel.value;
      let list = notes.filter(n => (
        (!subj || n.subject === subj) &&
        (n.title.toLowerCase().includes(q) ||
         n.subject.toLowerCase().includes(q) ||
         (n.description||'').toLowerCase().includes(q) ||
         (n.uploadedBy||'').toLowerCase().includes(q))
      ));

      list.sort((a,b)=>{
        if(sort==='date_desc') return b.createdAt - a.createdAt;
        if(sort==='date_asc') return a.createdAt - b.createdAt;
        if(sort==='title_asc') return a.title.localeCompare(b.title);
        if(sort==='title_desc') return b.title.localeCompare(a.title);
        return 0;
      });

      grid.innerHTML = '';
      if(list.length === 0){ empty.classList.remove('hidden'); return; }
      empty.classList.add('hidden');

      const tpl = $('#noteCardTpl');
      list.forEach(n => {
        const node = tpl.content.cloneNode(true);
        $('.note-title', node).textContent = n.title;
        $('.note-desc', node).textContent = n.description || '—';
        $('.note-subject', node).textContent = n.subject;
        $('.note-author', node).textContent = n.uploadedBy || 'Anonymous';
        $('.note-date', node).textContent = fmtDate(n.createdAt);
        $('.note-size', node).textContent = fmtSize(n.size);
        const viewBtn = $('.view-btn', node);
        const dlBtn = $('.download-btn', node);
        viewBtn.href = n.dataUrl;
        dlBtn.href = n.dataUrl; dlBtn.download = n.fileName || (n.title + '.pdf');
        grid.appendChild(node);
      });
    }

    ['input','change'].forEach(ev => {
      search.addEventListener(ev, applyRender);
      subjectSel.addEventListener(ev, applyRender);
      sortSel.addEventListener(ev, applyRender);
    });

    applyRender();
  }

  // Home trending
  function fillTrending(){
    const wrap = $('#trendingList');
    if(!wrap) return;
    const notes = store.get(KEYS.notes, []);
    const top = notes.sort((a,b)=> b.createdAt - a.createdAt).slice(0,5);
    if(top.length === 0){ wrap.innerHTML = '<p class="muted">No notes yet. <a href="upload.html">Upload your first note</a>!</p>'; return; }
    wrap.innerHTML = '';
    top.forEach(n => {
      const row = document.createElement('div');
      row.className = 'trend-row';
      row.innerHTML = `<strong>${escapeHTML(n.title)}</strong><br><span class="muted">${escapeHTML(n.subject)} • ${new Date(n.createdAt).toLocaleDateString()}</span>`;
      wrap.appendChild(row);
    });
  }

  function escapeHTML(s){ return s.replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c])); }

  // Boot
  document.addEventListener('DOMContentLoaded', () => {
    setNav();
    setYear();
    setupHamburger();
    handleRegister();
    handleLogin();
    handleUpload();
    handleNotesPage();
    fillTrending();
  });
})();
