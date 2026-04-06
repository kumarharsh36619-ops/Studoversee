// --- Constants & Config ---
const schoolSubCategories = ["Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12"];
const generalSubCategories = [
    "Deep Thought and Life Philosophy", "Business and Money Mindset", 
    "Self-Improvement and Motivation", "Mystery, Thriller and Crime", 
    "Adventure and Imagination"
];

// Color mapping for badges
const categoryColors = {
    "Deep Thought and Life Philosophy": "#a78bfa",
    "Business and Money Mindset": "#38bdf8",
    "Self-Improvement and Motivation": "#22c55e",
    "Mystery, Thriller and Crime": "#8b5cf6",
    "Adventure and Imagination": "#f59e0b",
    "school": "#ec4899"
};

// Default static books
let books = [
    { id: 'm1', title: "Class 10 Math NCERT", author: "CBSE", category: "school", subCategory: "Class 10", cover: "📐", type: "text", content: "Chapter 1: Real Numbers\n\nEuclid's Division Lemma states that for any two positive integers a and b, there exist unique integers q and r such that a = bq + r, where 0 ≤ r < b.\n\nThis lemma is the basis for the Euclidean algorithm... " },
    { id: 'm2', title: "Think and Grow Rich", author: "Napoleon Hill", category: "general", subCategory: "Business and Money Mindset", cover: "💡", type: "text", content: "Truly, thoughts are things, and powerful things at that..." },
    { id: 'm3', title: "Sherlock Holmes", author: "Arthur Conan Doyle", category: "general", subCategory: "Mystery, Thriller and Crime", cover: "🔍", type: "text", content: "To Sherlock Holmes she is always the woman..." }
];

let customBooks = [];

let currentUser = localStorage.getItem('currentUser') || null;
let favorites = JSON.parse(localStorage.getItem('favorites')) || [];
let recentlyRead = JSON.parse(localStorage.getItem('recentlyRead')) || [];
let readingProgress = JSON.parse(localStorage.getItem('readingProgress')) || {};

let currentFontSize = 18;
let synth = window.speechSynthesis;
let isSpeaking = false;

// PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
let pdfDoc = null, pageNum = 1, pageIsRendering = false, pageNumIsPending = null;
const scale = 1.6, canvas = document.getElementById('pdf-render'), ctx = canvas.getContext('2d');

// --- IndexedDB Setup ---
const DB_NAME = 'LumivraDB';
const DB_VERSION = 1;
let db;

function initDB() {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = (e) => console.error("IndexedDB error", e);
    request.onupgradeneeded = (e) => {
        db = e.target.result;
        if (!db.objectStoreNames.contains('books')) {
            db.createObjectStore('books', { keyPath: 'id' });
        }
    };
    request.onsuccess = (e) => {
        db = e.target.result;
        loadCustomBooks();
    };
}

function loadCustomBooks() {
    const transaction = db.transaction(['books'], 'readonly');
    const store = transaction.objectStore('books');
    const request = store.getAll();
    request.onsuccess = () => {
        customBooks = request.result;
        refreshLibrary();
        if(recentlyRead.length > 0) renderRecentlyRead();
        
        // Restore last opened book session
        const lastBookId = localStorage.getItem('lastOpenedBookId');
        if (lastBookId) {
            const savedPage = readingProgress[lastBookId] || 1;
            setTimeout(() => openBook(lastBookId, savedPage), 100);
        }
    };
}

function saveBookToDB(book) {
    const transaction = db.transaction(['books'], 'readwrite');
    const store = transaction.objectStore('books');
    store.add(book);
    transaction.oncomplete = () => {
        customBooks.push(book);
        closeImportModal();
        switchTab('library');
        refreshLibrary();
    };
}

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    updateNavUI();
    initDB(); // This will call refreshLibrary when done
});

// --- UI Navigation ---
function switchTab(tabId, event) {
    if(event) event.preventDefault();
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active-tab'));
    document.getElementById(`${tabId}-section`).classList.add('active-tab');
    
    document.querySelectorAll('.nav-links a').forEach(el => el.classList.remove('active'));
    let activeLink = Array.from(document.querySelectorAll('.nav-links a')).find(el => el.textContent.toLowerCase().includes(tabId));
    if(activeLink) activeLink.classList.add('active');

    if(tabId === 'home') renderRecentlyRead();
    if(isSpeaking) toggleTts(); // stop speaking when switching tabs
}

function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.body.setAttribute('data-theme', savedTheme);
    document.getElementById('theme-icon').className = savedTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
}

function toggleTheme() {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    const newTheme = isDark ? 'light' : 'dark';
    document.body.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    document.getElementById('theme-icon').className = newTheme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
}

// --- Library & Filtering ---
let currentMainCategory = 'all';
let currentSubCategory = 'all';

function filterCategory(cat, event) {
    document.querySelectorAll('#main-filter-controls .filter-btn').forEach(btn => btn.classList.remove('active'));
    if (event) {
        event.currentTarget.classList.add('active');
    } else {
        const btn = document.querySelector(`#main-filter-controls .filter-btn[onclick*="filterCategory('${cat}'"]`);
        if (btn) btn.classList.add('active');
    }

    currentMainCategory = cat;
    currentSubCategory = 'all';
    setupSubFilters(cat);
    refreshLibrary();
}

function setupSubFilters(cat) {
    const subContainer = document.getElementById('sub-filter-controls');
    subContainer.innerHTML = '';
    
    let subCats = [];
    if(cat === 'school') subCats = schoolSubCategories;
    else if(cat === 'general') subCats = generalSubCategories;
    
    if(subCats.length > 0) {
        subContainer.style.display = 'flex';
        let allBtn = document.createElement('button');
        allBtn.className = 'sub-filter-btn active';
        allBtn.textContent = 'All';
        allBtn.onclick = (e) => filterSubCategory('all', e);
        subContainer.appendChild(allBtn);
        
        subCats.forEach(sub => {
            let btn = document.createElement('button');
            btn.className = 'sub-filter-btn';
            btn.textContent = sub;
            btn.onclick = (e) => filterSubCategory(sub, e);
            subContainer.appendChild(btn);
        });
    } else {
        subContainer.style.display = 'none';
    }
}

function filterSubCategory(subCat, event) {
    document.querySelectorAll('.sub-filter-btn').forEach(btn => btn.classList.remove('active'));
    if(event) event.currentTarget.classList.add('active');
    currentSubCategory = subCat;
    refreshLibrary();
}

function getBadgeColor(cat, subCat) {
    if(cat === 'school') return categoryColors['school'];
    return categoryColors[subCat] || '#6366f1';
}

function refreshLibrary(searchQuery = '') {
    const grid = document.getElementById('main-book-grid');
    grid.innerHTML = '';
    
    let allBooks = [...books, ...customBooks];
    let filtered = allBooks;
    
    if (currentMainCategory === 'favorites') {
        filtered = filtered.filter(b => favorites.includes(b.id));
    } else if (currentMainCategory !== 'all') {
        filtered = filtered.filter(b => b.category === currentMainCategory);
    }
    
    if (currentSubCategory !== 'all') {
        filtered = filtered.filter(b => b.subCategory === currentSubCategory);
    }

    if (searchQuery) {
        filtered = filtered.filter(b => b.title.toLowerCase().includes(searchQuery.toLowerCase()) || b.author.toLowerCase().includes(searchQuery.toLowerCase()));
    }

    if (filtered.length === 0) {
        grid.innerHTML = '<p style="grid-column: 1/-1; text-align:center; color: var(--text-muted); padding:3rem;">No books found. Try importing some!</p>';
        return;
    }

    filtered.forEach(book => {
        const isFav = favorites.includes(book.id);
        const badgeColor = getBadgeColor(book.category, book.subCategory);
        const card = document.createElement('div');
        card.className = 'book-card';
        card.onclick = () => openBook(book.id);
        card.innerHTML = `
            <div class="book-cover">
                <span class="badge" style="background:${badgeColor}">${book.category === 'school' ? book.subCategory : book.subCategory.split(' ')[0]}</span>
                ${book.cover}
            </div>
            <div class="book-info">
                <div class="book-title">${book.title}</div>
                <div class="book-author">${book.author}</div>
                <div class="book-actions">
                    <button class="btn-primary" style="padding: 0.5rem 1rem; font-size: 0.9rem;" onclick="event.stopPropagation(); openBook('${book.id}')">Read</button>
                    <button class="btn-fav ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFavorite('${book.id}', event)">
                        <i class="fas fa-heart"></i>
                    </button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

function searchBooks() {
    const q = document.getElementById('searchInput').value;
    switchTab('library', new Event('click'));
    filterCategory('all');
    refreshLibrary(q);
}

// --- Favorites & Recent ---
function toggleFavorite(id, event) {
    if(event) event.stopPropagation();
    const index = favorites.indexOf(id);
    if(index > -1) favorites.splice(index, 1);
    else favorites.push(id);
    localStorage.setItem('favorites', JSON.stringify(favorites));
    
    if(event) event.currentTarget.classList.toggle('active');
    else {
        // sync bookmark icon in reader
        const bmIcon = document.getElementById('bookmark-icon');
        bmIcon.classList.toggle('active');
        bmIcon.style.color = favorites.includes(id) ? '#f43f5e' : 'var(--text-color)';
    }
}

function toggleBookmark() {
    if(currentBookId) {
        const index = favorites.indexOf(currentBookId);
        if(index > -1) favorites.splice(index, 1);
        else favorites.push(currentBookId);
        localStorage.setItem('favorites', JSON.stringify(favorites));
        const icon = document.getElementById('bookmark-icon');
        if(index > -1) { icon.style.color = 'var(--text-color)'; icon.classList.remove('active'); }
        else { icon.style.color = '#f43f5e'; icon.classList.add('active'); }
        refreshLibrary();
    }
}

function addToRecentlyRead(id) {
    recentlyRead = recentlyRead.filter(bid => bid !== id);
    recentlyRead.unshift(id);
    if(recentlyRead.length > 5) recentlyRead.pop();
    localStorage.setItem('recentlyRead', JSON.stringify(recentlyRead));
}

function renderRecentlyRead() {
    const container = document.getElementById('recently-read-container');
    const grid = document.getElementById('recent-books-grid');
    grid.innerHTML = '';
    
    let allBooks = [...books, ...customBooks];
    let validRecents = recentlyRead.filter(id => allBooks.some(b => b.id === id));
    
    if(validRecents.length === 0) {
        container.style.display = 'none';
        return;
    }
    
    container.style.display = 'block';
    validRecents.forEach(id => {
        const book = allBooks.find(b => b.id === id);
        if(book) {
            const card = document.createElement('div');
            card.className = 'book-card';
            card.onclick = () => openBook(book.id);
            card.innerHTML = `
                <div class="book-cover" style="height:140px; font-size:2.5rem;">${book.cover}</div>
                <div class="book-info" style="padding:1rem;">
                    <div class="book-title" style="font-size:1rem;">${book.title}</div>
                    <button class="btn-primary" style="margin-top:0.5rem; padding: 0.4rem 1rem; width:100%;" onclick="event.stopPropagation(); openBook('${book.id}')">Resume</button>
                </div>
            `;
            grid.appendChild(card);
        }
    });
}

// --- Reader ---
let currentBookId = null;
let currentBookType = null;

function openBook(id, startPage = null) {
    let allBooks = [...books, ...customBooks];
    const book = allBooks.find(b => b.id === id);
    if(!book) return;
    
    currentBookId = book.id;
    currentBookType = book.type;
    localStorage.setItem('lastOpenedBookId', id);
    addToRecentlyRead(id);
    
    document.getElementById('reader-title').textContent = book.title;
    
    if(book.type === 'pdf') {
        document.getElementById('text-content').style.display = 'none';
        document.getElementById('pdf-container').style.display = 'block';
        document.querySelector('.btn-tts').style.display = 'none';
        
        const typedarray = new Uint8Array(book.pdfData);
        pdfjsLib.getDocument(typedarray).promise.then(doc => {
            pdfDoc = doc;
            document.getElementById('total-pages').textContent = pdfDoc.numPages;
            pageNum = startPage || readingProgress[id] || 1;
            renderPage(pageNum);
        }).catch(err => {
            console.error(err);
            alert("Could not load PDF. It might be corrupted.");
        });

    } else {
        document.getElementById('text-content').style.display = 'block';
        document.getElementById('pdf-container').style.display = 'none';
        document.querySelector('.btn-tts').style.display = 'inline-block';
        
        document.getElementById('text-content').innerHTML = `<p>${book.content.replace(/\\n/g, '<br>')}</p>`;
        updateProgress(1, 1);
        document.getElementById('current-page').textContent = "1";
        document.getElementById('total-pages').textContent = "1";
    }
    
    const bmIcon = document.getElementById('bookmark-icon');
    if(favorites.includes(id)) {
        bmIcon.style.color = '#f43f5e';
        bmIcon.classList.add('active');
    } else {
        bmIcon.style.color = 'var(--text-color)';
        bmIcon.classList.remove('active');
    }
    
    switchTab('reader');
    window.scrollTo(0,0);
}

function changeFontSize(val) {
    currentFontSize += val;
    currentFontSize = Math.max(12, Math.min(32, currentFontSize));
    document.getElementById('reader-content-area').style.fontSize = currentFontSize + 'px';
}

function renderPage(num) {
    pageIsRendering = true;
    pdfDoc.getPage(num).then(page => {
        const viewport = page.getViewport({ scale });
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        const renderCtx = { canvasContext: ctx, viewport: viewport };
        page.render(renderCtx).promise.then(() => {
            pageIsRendering = false;
            if(pageNumIsPending !== null) {
                renderPage(pageNumIsPending);
                pageNumIsPending = null;
            }
        });

        document.getElementById('current-page').textContent = num;
        updateProgress(num, pdfDoc.numPages);
        
        // Save progress to localStorage
        if (currentBookId) {
            readingProgress[currentBookId] = num;
            localStorage.setItem('readingProgress', JSON.stringify(readingProgress));
        }
    });
}

function queueRenderPage(num) {
    if(pageIsRendering) pageNumIsPending = num;
    else renderPage(num);
}

function prevPage() {
    if(currentBookType !== 'pdf' || pageNum <= 1) return;
    pageNum--;
    queueRenderPage(pageNum);
}

function nextPage() {
    if(currentBookType !== 'pdf' || pageNum >= pdfDoc.numPages) return;
    pageNum++;
    queueRenderPage(pageNum);
}

function updateProgress(current, total) {
    const percentage = (current / total) * 100;
    document.getElementById('reading-progress').style.width = percentage + '%';
}

// --- Text To Speech ---
function toggleTts() {
    const ttsBtn = document.querySelector('.btn-tts');
    if(isSpeaking) {
        synth.cancel();
        isSpeaking = false;
        ttsBtn.classList.remove('tts-active');
        ttsBtn.innerHTML = '<i class="fas fa-volume-up"></i> Read';
    } else {
        const textToRead = document.getElementById('text-content').innerText;
        if(textToRead) {
            const utterance = new SpeechSynthesisUtterance(textToRead);
            synth.speak(utterance);
            isSpeaking = true;
            ttsBtn.classList.add('tts-active');
            ttsBtn.innerHTML = '<i class="fas fa-stop"></i> Stop';
            utterance.onend = () => { 
                isSpeaking = false; 
                ttsBtn.classList.remove('tts-active');
                ttsBtn.innerHTML = '<i class="fas fa-volume-up"></i> Read';
            }
        }
    }
}

// --- Import Modal Handlers ---
function openImportModal() { document.getElementById('importModal').style.display = 'flex'; }
function closeImportModal() { document.getElementById('importModal').style.display = 'none'; }
function updateImportSubCategories() {
    const cat = document.getElementById('importCategory').value;
    const subSel = document.getElementById('importSubCategory');
    subSel.innerHTML = '<option value="" disabled selected>Select Sub-category</option>';
    let subs = cat === 'school' ? schoolSubCategories : generalSubCategories;
    subs.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = s;
        subSel.appendChild(opt);
    });
}

function handleImport(e) {
    e.preventDefault();
    const title = document.getElementById('importTitle').value;
    const author = document.getElementById('importAuthor').value;
    const cat = document.getElementById('importCategory').value;
    const subCat = document.getElementById('importSubCategory').value;
    const file = document.getElementById('importFile').files[0];

    if(!file) return alert("Please select a PDF file");

    const reader = new FileReader();
    reader.onload = function() {
        // Read file as ArrayBuffer
        const arrayBuffer = this.result;
        
        // Generate random mock cover emoji for the grid
        const emojis = ["📖", "📚", "📘", "📗", "📓", "📕"];
        const cover = emojis[Math.floor(Math.random() * emojis.length)];

        const newBook = {
            id: 'custom_' + Date.now(),
            title, author, category: cat, subCategory: subCat,
            cover, type: 'pdf', pdfData: arrayBuffer
        };

        saveBookToDB(newBook);
        e.target.reset();
    };
    reader.readAsArrayBuffer(file);
}

// --- Login Modal (Mock) ---
function openLoginModal() { document.getElementById('loginModal').style.display = 'flex'; }
function closeLoginModal() { document.getElementById('loginModal').style.display = 'none'; }
function handleLogin(e) {
    e.preventDefault();
    currentUser = document.getElementById('username').value;
    localStorage.setItem('currentUser', currentUser);
    updateNavUI();
    closeLoginModal();
}
function updateNavUI() {
    const loginLink = Array.from(document.querySelectorAll('.nav-links a')).find(el => el.innerHTML.includes('fa-user-circle'));
    if(loginLink) {
        if(currentUser) {
            loginLink.innerHTML = `<i class="fas fa-user-circle glow-icon"></i> ${currentUser}`;
            loginLink.onclick = logout;
        } else {
            loginLink.innerHTML = `<i class="fas fa-user-circle"></i> Login`;
            loginLink.onclick = openLoginModal;
        }
    }
}
function logout(e) {
    if(e) e.preventDefault();
    currentUser = null;
    localStorage.removeItem('currentUser');
    updateNavUI();
}
