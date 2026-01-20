const ADMIN_PASS = '19751976';

// Dynamically determine API base
const API_BASE = (window.location.protocol === 'file:')
    ? 'http://localhost:3000/api'
    : '/api';

// --- Global State ---
const state = {
    products: [],
    cart: JSON.parse(localStorage.getItem('cart') || '[]'),
    orders: [],
    messages: [],
    get isAdmin() {
        return sessionStorage.getItem('adminToken') === ADMIN_PASS;
    }
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    const path = window.location.pathname.toLowerCase();

    updateCartIcon();
    setupMobileMenu();

    // Route handling - more robust path detection
    const isHomePage = path.endsWith('index.html') ||
        path.endsWith('/') ||
        path === '' ||
        path.includes('index') ||
        (!path.includes('.html') && !path.includes('admin') && !path.includes('cart') && !path.includes('contact') && !path.includes('product'));

    if (isHomePage) {
        fetchProducts();
    } else if (path.includes('admin-dashboard.html')) {
        verifyAdminAccess();
    } else if (path.includes('product.html')) {
        const id = new URLSearchParams(window.location.search).get('id');
        fetchSingleProduct(id);
    } else if (path.includes('cart.html')) {
        renderCartPage && renderCartPage();
    }
}

function setupMobileMenu() {
    const toggle = document.getElementById('menuToggle');
    const links = document.getElementById('navLinks');
    if (toggle && links) {
        toggle.addEventListener('click', () => {
            links.classList.toggle('active');
            toggle.classList.toggle('active');
        });
    }
}

// --- API Calls ---
async function fetchProducts() {
    const list = document.getElementById('product-list');
    try {
        const res = await fetch(`${API_BASE}/products`);
        if (!res.ok) throw new Error('Refresh failed');
        state.products = await res.json();
        renderProducts();
    } catch (err) {
        console.error('Fetch products error:', err);
        showToast('שגיאה בחיבור לשרת - וודא שהשרת פועל', 'danger');
    }
}

async function fetchSingleProduct(id) {
    try {
        const res = await fetch(`${API_BASE}/products`);
        const all = await res.json();
        const p = all.find(x => x.id === id);
        if (p) renderProductDetail(p);
    } catch (err) {
        showToast('שגיאה בטעינת המוצר', 'danger');
    }
}

async function fetchAdminData() {
    const token = sessionStorage.getItem('adminToken');
    const h = { 'Authorization': token };
    try {
        const [o, m, p] = await Promise.all([
            fetch(`${API_BASE}/orders`, { headers: h }),
            fetch(`${API_BASE}/messages`, { headers: h }),
            fetch(`${API_BASE}/products`)
        ]);

        if (o.status === 401) {
            showToast('הסשן פג תוקף', 'danger');
            return logoutAdmin();
        }

        state.orders = await o.json();
        state.messages = await m.json();
        state.products = await p.json();

        renderAdminOrders();
        renderAdminProducts();
        renderAdminMessages();
    } catch (err) {
        console.error('Admin fetch error:', err);
        showToast('שגיאה בטעינת נתוני ניהול', 'danger');
    }
}

// --- Renderers ---
function renderProducts() {
    const list = document.getElementById('product-list');
    if (!list) return;

    if (state.products.length === 0) {
        list.innerHTML = '<p style="text-align:center; padding:2rem; color:var(--text-dim);">אין מוצרים להצגה כרגע.</p>';
        return;
    }

    list.innerHTML = state.products.map(p => `
        <div class="card">
            <img src="${p.image}" alt="${p.name}" onclick="location.href='product.html?id=${p.id}'" onerror="this.src='https://via.placeholder.com/300x200?text=No+Image'">
            <div class="card-body">
                <h3>${p.name}</h3>
                <p class="price">${p.price} ₪</p>
                <button class="btn-primary" onclick="addToCart('${p.id}')">הוסף לעגלה</button>
            </div>
        </div>
    `).join('');
}

function renderProductDetail(p) {
    const div = document.getElementById('product-detail');
    if (!div) return;
    div.innerHTML = `
        <div class="detail-grid">
            <img src="${p.image}" class="main-img" onerror="this.src='https://via.placeholder.com/600x400?text=No+Image'">
            <div class="info">
                <h1>${p.name}</h1>
                <p class="price-big">${p.price} ₪</p>
                <p class="desc">חווית גיימינג בלתי נשכחת. מוצר פרימיום מבית ONLINE_GAMING.IL.</p>
                <button class="btn-primary" onclick="addToCart('${p.id}')">הוסף לעגלה</button>
            </div>
        </div>
    `;
}

// --- Admin Section ---
function verifyAdminAccess() {
    if (!state.isAdmin) {
        window.location.href = 'admin-login.html';
    } else {
        fetchAdminData();
    }
}

function loginAdmin() {
    const input = document.getElementById('admin-pass');
    const val = input.value.trim();
    if (val === ADMIN_PASS) {
        sessionStorage.setItem('adminToken', ADMIN_PASS);
        window.location.href = 'admin-dashboard.html';
    } else {
        showToast('סיסמה שגויה', 'danger');
    }
}

function logoutAdmin() {
    sessionStorage.removeItem('adminToken');
    window.location.href = 'index.html';
}

// --- Admin Renderers ---
function renderAdminOrders() {
    const list = document.getElementById('admin-orders-list');
    if (!list) return;
    list.innerHTML = state.orders.length ? state.orders.map(o => `
        <tr>
            <td>
                <strong>#${(o.orderId || '').slice(-5)}</strong><br>
                <small style="color:var(--primary)">${o.receiptNumber || 'אין קבלה'}</small>
            </td>
            <td>
                ${o.customer?.name || 'לקוח'}<br>
                <small>${o.customer?.phone || ''}</small>
            </td>
            <td>
                <span class="badge ${o.status}">${o.status === 'paid' ? 'שולם' : (o.status === 'arrived' ? 'הגיע' : o.status)}</span>
            </td>
            <td style="display:flex; gap:0.5rem;">
                <button class="btn-primary" style="width:auto; padding:0.3rem 0.8rem; font-size:0.8rem;" onclick="viewOrder('${o.orderId}')">פרטים</button>
                ${o.status === 'paid' ? `<button class="btn-primary" style="width:auto; padding:0.3rem 0.8rem; font-size:0.8rem; background:var(--secondary);" onclick="updateOrderStatus('${o.orderId}', 'arrived')">סמן כהגיע</button>` : ''}
            </td>
        </tr>
    `).join('') : '<tr><td colspan="4" style="text-align:center; padding:2rem;">אין הזמנות חדשות</td></tr>';
}

function renderAdminProducts() {
    const list = document.getElementById('admin-products-list');
    if (!list) return;
    list.innerHTML = state.products.map(p => `
        <div class="card" style="padding:1rem;">
            <img src="${p.image}" style="height:100px; border-radius:10px; object-fit:cover;" onerror="this.src='https://via.placeholder.com/100?text=No+Image'">
            <h4 style="margin:1rem 0;">${p.name}</h4>
            <div style="display:flex; gap:0.5rem;">
                <button class="btn-primary" style="font-size:0.8rem;" onclick="editProduct('${p.id}')">ערוך</button>
                <button class="btn-primary" style="background:var(--danger); font-size:0.8rem;" onclick="deleteProduct('${p.id}')">מחק</button>
            </div>
        </div>
    `).join('');
}

function renderAdminMessages() {
    const list = document.getElementById('admin-messages-list');
    if (!list) return;
    list.innerHTML = state.messages.length ? state.messages.map(m => `
        <div class="card" style="padding:1.5rem; margin-bottom:1rem;">
            <h3>${m.name} <small style="color:var(--text-dim)">(${m.contact})</small></h3>
            <p style="margin-top:0.5rem;">${m.message}</p>
        </div>
    `).join('') : '<p style="text-align:center; color:var(--text-dim);">אין הודעות חדשות</p>';
}

function viewOrder(id) {
    const o = state.orders.find(x => x.orderId === id);
    if (!o) return;
    alert(`
=== פרטי הזמנה ===
מזהה: ${o.orderId}
קבלה: ${o.receiptNumber}
תאריך: ${new Date(o.createdAt).toLocaleString('he-IL')}
סטטוס אוטומציה: ✅ בוצעה רכישה מהספק

-- לקוח --
שם: ${o.customer.name}
טלפון: ${o.customer.phone}
כתובת: ${o.customer.address}

-- מוצרים לרכישה --
${o.items.map(i => `- ${i.name}\n  לינק: ${i.aliExpressUrl || 'חסר'}`).join('\n\n')}

סה"כ שולם: ${o.total} ₪
    `);
}

async function updateOrderStatus(id, status) {
    const token = sessionStorage.getItem('adminToken');
    try {
        const res = await fetch(`${API_BASE}/orders/${id}/status`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': token
            },
            body: JSON.stringify({ status })
        });
        if (res.ok) {
            showToast('סטטוס עודכן ו-SMS נשלח (בדיקה)');
            fetchAdminData();
        } else {
            showToast('שגיאה בעדכון הסטטוס', 'danger');
        }
    } catch (err) {
        showToast('שגיאת תקשורת', 'danger');
    }
}

function editProduct(id) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    document.getElementById('edit-id').value = p.id;
    document.getElementById('edit-name').value = p.name;
    document.getElementById('edit-price').value = p.price;
    document.getElementById('edit-image').value = p.image;
    document.getElementById('edit-url').value = p.aliExpressUrl || '';
    document.getElementById('modal-title').innerText = 'עריכת מוצר';
    document.getElementById('product-modal').style.display = 'flex';
}

function openProductModal() {
    const modal = document.getElementById('product-modal');
    if (!modal) return;
    document.getElementById('edit-id').value = '';
    document.getElementById('edit-name').value = '';
    document.getElementById('edit-price').value = '';
    document.getElementById('edit-image').value = '';
    document.getElementById('edit-url').value = '';
    document.getElementById('modal-title').innerText = 'מוצר חדש';
    modal.style.display = 'flex';
}

// --- CRUD Actions ---
async function saveProduct() {
    const id = document.getElementById('edit-id').value;
    const pData = {
        name: document.getElementById('edit-name').value,
        price: parseFloat(document.getElementById('edit-price').value),
        image: document.getElementById('edit-image').value,
        aliExpressUrl: document.getElementById('edit-url').value
    };

    if (!pData.name || isNaN(pData.price)) {
        return showToast('נא להזין שם ומחיר תקין', 'danger');
    }

    const method = id ? 'PUT' : 'POST';
    const url = id ? `${API_BASE}/products/${id}` : `${API_BASE}/products`;
    const h = {
        'Content-Type': 'application/json',
        'Authorization': sessionStorage.getItem('adminToken')
    };

    try {
        console.log(`[DEBUG] Saving product to ${url} using ${method}`, pData);
        const res = await fetch(url, {
            method, headers: h,
            body: JSON.stringify(pData)
        });

        if (res.ok) {
            showToast('נשמר בהצלחה!');
            closeModal();
            fetchAdminData();
        } else {
            const errData = await res.json().catch(() => ({}));
            console.error('[DEBUG] Save failed status:', res.status, errData);
            const errMsg = errData.message || errData.error || 'שגיאה לא ידועה';

            if (res.status === 401) {
                showToast('שגיאת הרשאה: ' + errMsg, 'danger');
            } else {
                showToast(`שגיאת שרת (${res.status}): ${errMsg}`, 'danger');
            }
        }
    } catch (err) {
        console.error('[DEBUG] Network error during save:', err);
        showToast('שגיאת תקשורת - וודא שהשרת פועל בכתובת localhost:3000', 'danger');
    }
}

async function deleteProduct(id) {
    if (!confirm('למחוק מוצר זה לצמיתות?')) return;
    const h = { 'Authorization': sessionStorage.getItem('adminToken') };
    try {
        const res = await fetch(`${API_BASE}/products/${id}`, { method: 'DELETE', headers: h });
        if (res.ok) {
            showToast('המוצר נמחק');
            fetchAdminData();
        } else {
            showToast('שגיאה במחיקה', 'danger');
        }
    } catch (err) {
        showToast('שגיאת תקשורת', 'danger');
    }
}

// --- UI Helpers ---
function showToast(msg, type = 'success') {
    const t = document.getElementById('toast');
    if (!t) return;
    t.innerText = msg;
    t.className = 'toast show';
    t.style.background = type === 'danger' ? 'var(--danger)' : 'var(--secondary)';
    setTimeout(() => t.classList.remove('show'), 3000);
}

function updateCartIcon() {
    const el = document.getElementById('cart-count');
    if (el) el.innerText = state.cart.length;
}

function addToCart(id) {
    const p = state.products.find(x => x.id === id);
    if (!p) return;
    state.cart.push(p);
    localStorage.setItem('cart', JSON.stringify(state.cart));
    updateCartIcon();
    showToast('התווסף לעגלה! 🚀');
}

function closeModal() {
    const m = document.getElementById('product-modal');
    if (m) m.style.display = 'none';
}
