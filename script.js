
const $ = (sel, ctx=document) => ctx.querySelector(sel);
const $$ = (sel, ctx=document) => Array.from(ctx.querySelectorAll(sel));

// Tabs
$$('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $$('.tab-btn').forEach(b => b.classList.toggle('active', b===btn));
    $$('.section').forEach(sec => sec.classList.remove('active'));
    $('#' + btn.dataset.tab).classList.add('active');
    localStorage.setItem('fk.activeTab', btn.dataset.tab);
  });
});
const activeTab = localStorage.getItem('fk.activeTab');
if (activeTab && $('[data-tab="'+activeTab+'"]')) { $('[data-tab="'+activeTab+'"]').click(); }

// Notes
const notesText = $('#notesText');
const notesSavedAt = $('#notesSavedAt');
notesText.value = localStorage.getItem('fk.notes') || '';
let notesSaveTimer = null;
const saveNotes = () => {
  localStorage.setItem('fk.notes', notesText.value);
  const ts = new Date().toLocaleString();
  notesSavedAt.textContent = 'Saved ' + ts;
};
notesText.addEventListener('input', () => { clearTimeout(notesSaveTimer); notesSaveTimer = setTimeout(saveNotes, 250); });
$('#copyNotes').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(notesText.value); notesSavedAt.textContent = 'Copied to clipboard ✔'; setTimeout(()=>notesSavedAt.textContent='', 1200); } catch(e) { alert('Copy failed.'); }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNotes(); });

// Checklist
const listEl = $('#list');
const newItemText = $('#newItemText');
const checklistKey = 'fk.checklist';
let checklist = [];
try { checklist = JSON.parse(localStorage.getItem(checklistKey) || '[]'); } catch(e) { checklist = []; }

function renderChecklist() {
  listEl.innerHTML = '';
  checklist.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'item' + (item.done ? ' completed' : '');
    row.innerHTML = `
      <input type="checkbox" ${item.done?'checked':''} aria-label="done">
      <input type="text" value="${escapeHtml(item.text)}" aria-label="text">
      <span class="remove" title="Remove">×</span>
    `;
    const [cb, textInput, rm] = row.children;
    cb.addEventListener('change', () => { item.done = cb.checked; saveChecklist(); renderChecklist(); });
    textInput.addEventListener('input', () => { item.text = textInput.value; saveChecklist(); });
    rm.addEventListener('click', () => { checklist.splice(idx, 1); saveChecklist(); renderChecklist(); });
    listEl.appendChild(row);
  });
}
function saveChecklist() { localStorage.setItem(checklistKey, JSON.stringify(checklist)); }
$('#addItemBtn').addEventListener('click', () => {
  const val = newItemText.value.trim(); if (!val) return;
  checklist.push({text: val, done: false}); newItemText.value = ''; saveChecklist(); renderChecklist();
});
$('#clearCompletedBtn').addEventListener('click', () => { checklist = checklist.filter(i => !i.done); saveChecklist(); renderChecklist(); });
renderChecklist();

// Hints
const hintsList = $('#hintsList');
const newHintText = $('#newHintText');
const hintsKey = 'fk.hints';
let hints = [];
try { hints = JSON.parse(localStorage.getItem(hintsKey) || '[]'); } catch(e) { hints = []; }

function renderHints() {
  hintsList.innerHTML = '';
  hints.forEach((hint, idx) => {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `
      <span style="width:28px; text-align:center;">💡</span>
      <input type="text" value="${escapeHtml(hint.text)}" aria-label="hint">
      <span class="remove" title="Remove">×</span>
    `;
    const textInput = row.children[1];
    const rm = row.children[2];
    textInput.addEventListener('input', () => { hint.text = textInput.value; saveHints(); });
    rm.addEventListener('click', () => { hints.splice(idx, 1); saveHints(); renderHints(); });
    hintsList.appendChild(row);
  });
}
function saveHints() { localStorage.setItem(hintsKey, JSON.stringify(hints)); }
$('#addHintBtn').addEventListener('click', () => { const val = newHintText.value.trim(); if (!val) return; hints.push({text: val}); newHintText.value = ''; saveHints(); renderHints(); });
renderHints();

// Photos with IndexedDB
const DB_NAME = 'fieldkit';
const DB_VERSION = 1;
let db;
const grid = $('#grid');
const photoInput = $('#photoInput');

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('photos')) {
        db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}
async function openDBIfNeeded() { if (!db) await openDB(); }
function txStore(mode='readonly') { const tx = db.transaction('photos', mode); return tx.objectStore('photos'); }
async function getAllPhotos() { await openDBIfNeeded(); return new Promise((resolve, reject) => { const req = txStore().getAll(); req.onsuccess = () => resolve(req.result.sort((a,b)=>b.ts-a.ts)); req.onerror = () => reject(req.error); }); }
async function addPhoto(record) { await openDBIfNeeded(); return new Promise((resolve, reject) => { const req = txStore('readwrite').add(record); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
async function updatePhoto(record) { await openDBIfNeeded(); return new Promise((resolve, reject) => { const req = txStore('readwrite').put(record); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
async function deletePhoto(id) { await openDBIfNeeded(); return new Promise((resolve, reject) => { const req = txStore('readwrite').delete(id); req.onsuccess = () => resolve(); req.onerror = () => reject(req.error); }); }

function renderGrid(photos) {
  grid.innerHTML = '';
  photos.forEach(p => {
    const tile = document.createElement('div');
    tile.className = 'thumb';
    tile.innerHTML = `
      <img src="${p.dataUrl}" alt="evidence">
      <span class="time">${new Date(p.ts).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>
    `;
    tile.addEventListener('click', () => openModal(p));
    grid.appendChild(tile);
  });
}
async function refreshGrid() { const photos = await getAllPhotos(); renderGrid(photos); }

photoInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  for (const file of files) {
    const dataUrl = await readAndCompressImage(file, 1600, 0.85);
    const rec = { dataUrl, ts: Date.now(), note: '' };
    await addPhoto(rec);
  }
  await refreshGrid();
  photoInput.value = '';
});

$('#openCameraTip').addEventListener('click', () => {
  alert('Tip: On iPhone, use the file picker "Take Photo" for best EXIF. Back camera for clarity.');
});

function readAndCompressImage(file, maxDim=1600, quality=0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const width = img.width, height = img.height;
        let w = width, h = height;
        if (w > h && w > maxDim) { h = Math.round(h * (maxDim / w)); w = maxDim; }
        else if (h > w && h > maxDim) { w = Math.round(w * (maxDim / h)); h = maxDim; }
        else if (w === h && w > maxDim) { w = h = maxDim; }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Modal
const photoModal = $('#photoModal');
const modalImage = $('#modalImage');
const photoNote = $('#photoNote');
const savePhotoNoteBtn = $('#savePhotoNote');
const deletePhotoBtn = $('#deletePhoto');
const closeModalBtn = $('#closeModal');
let currentPhoto = null;

function openModal(photo) {
  currentPhoto = photo;
  modalImage.src = photo.dataUrl;
  photoNote.value = photo.note || '';
  photoModal.classList.add('active');
}
closeModalBtn.addEventListener('click', () => { photoModal.classList.remove('active'); currentPhoto = null; });
deletePhotoBtn.addEventListener('click', async () => {
  if (!currentPhoto) return;
  if (!confirm('Delete this photo?')) return;
  await deletePhoto(currentPhoto.id);
  photoModal.classList.remove('active');
  currentPhoto = null;
  await refreshGrid();
});
savePhotoNoteBtn.addEventListener('click', async () => {
  if (!currentPhoto) return;
  currentPhoto.note = photoNote.value || '';
  await updatePhoto(currentPhoto);
  alert('Photo note saved.');
});

// Backup
$('#exportBtn').addEventListener('click', async () => {
  const payload = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    notes: localStorage.getItem('fk.notes') || '',
    checklist: JSON.parse(localStorage.getItem(checklistKey) || '[]'),
    hints: JSON.parse(localStorage.getItem(hintsKey) || '[]'),
  };
  const photos = await getAllPhotos();
  payload.photos = photos;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `field-kit-backup-${Date.now()}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
});

$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!confirm('Importing will merge into your current data. Continue?')) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (typeof data.notes === 'string') localStorage.setItem('fk.notes', data.notes);
    if (Array.isArray(data.checklist)) localStorage.setItem(checklistKey, JSON.stringify(data.checklist));
    if (Array.isArray(data.hints)) localStorage.setItem(hintsKey, JSON.stringify(data.hints));
    if (Array.isArray(data.photos)) {
      await openDBIfNeeded();
      for (const p of data.photos) {
        const rec = { dataUrl: p.dataUrl, note: p.note || '', ts: p.ts || Date.now() };
        await addPhoto(rec);
      }
    }
    notesText.value = localStorage.getItem('fk.notes') || '';
    checklist = JSON.parse(localStorage.getItem(checklistKey) || '[]'); renderChecklist();
    hints = JSON.parse(localStorage.getItem(hintsKey) || '[]'); renderHints();
    await refreshGrid();
    alert('Import complete.');
  } catch (err) { console.error(err); alert('Import failed.'); }
  finally { e.target.value = ''; }
});

$('#wipeBtn').addEventListener('click', async () => {
  if (!confirm('Wipe ALL data?')) return;
  localStorage.removeItem('fk.notes');
  localStorage.removeItem(checklistKey);
  localStorage.removeItem(hintsKey);
  await openDBIfNeeded();
  await new Promise((resolve, reject) => { const req = txStore('readwrite').clear(); req.onsuccess = () => resolve(); req.onerror = () => reject(req.error); });
  notesText.value=''; checklist=[]; renderChecklist(); hints=[]; renderHints(); await refreshGrid(); alert('All data wiped.');
});

function escapeHtml(str) { return str.replace(/[&<>"']/g, (m)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
refreshGrid();
