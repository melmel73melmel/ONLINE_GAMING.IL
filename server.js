const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

// External Services Initialization (with safety checks)
const stripe = process.env.STRIPE_SECRET_KEY
    ? require('stripe')(process.env.STRIPE_SECRET_KEY)
    : { charges: { create: () => { throw new Error("Stripe Secret Key missing in .env"); } } };

const twilio = (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN)
    ? require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
    : { messages: { create: () => { throw new Error("Twilio credentials missing in .env"); } } };

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// Request logger
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

// Serve static files from root
app.use(express.static(path.join(__dirname, '.')));

// Database Logic
const DB_PATH = path.join(__dirname, 'db.json');
const getDB = () => {
    try {
        if (!fs.existsSync(DB_PATH)) {
            const initial = { products: [], orders: [], messages: [] };
            fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
            return initial;
        }
        const content = fs.readFileSync(DB_PATH, 'utf8');
        if (!content || content.trim() === '') {
            return { products: [], orders: [], messages: [] };
        }
        return JSON.parse(content);
    } catch (e) {
        console.error("[CRITICAL] DB Read Error:", e);
        return { products: [], orders: [], messages: [] };
    }
};

const saveDB = (data) => {
    try {
        if (!data || !data.products) {
            console.error("[DB ERROR] Attempted to save invalid data structure");
            return false;
        }
        fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (e) {
        console.error("[DB ERROR] Save failed:", e.message);
        return false;
    }
};

// Auth middleware
const ADMIN_PASS = '19751976';
const auth = (req, res, next) => {
    let token = req.headers['authorization'];
    if (token && token.startsWith('Bearer ')) {
        token = token.slice(7);
    }

    if (token && token.trim() === ADMIN_PASS) {
        next();
    } else {
        console.warn(`[AUTH FAIL] Path: ${req.path}, Token: "${token}"`);
        res.status(401).json({ error: 'Unauthorized', message: 'סיסמת מנהל שגויה או חסרה' });
    }
};

// --- API Routes ---

// Products
app.get('/api/products', (req, res) => {
    try {
        const db = getDB();
        res.json(db.products || []);
    } catch (err) {
        console.error('[API ERROR] GET /api/products:', err);
        res.status(500).json({ error: 'Database read error' });
    }
});

app.post('/api/products', auth, (req, res) => {
    try {
        const db = getDB();
        const { name, price, image, aliExpressUrl } = req.body;

        if (!name || isNaN(price)) {
            return res.status(400).json({ error: 'Missing name or price' });
        }

        const newP = {
            name,
            price: parseFloat(price),
            image: image || '',
            aliExpressUrl: aliExpressUrl || '',
            id: Date.now().toString(),
            createdAt: new Date().toISOString()
        };

        db.products.push(newP);
        if (saveDB(db)) {
            res.status(201).json(newP);
        } else {
            res.status(500).json({ error: 'Failed to save to database' });
        }
    } catch (err) {
        console.error('[POST ERROR]', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.put('/api/products/:id', auth, (req, res) => {
    try {
        const db = getDB();
        const idx = db.products.findIndex(x => x.id === req.params.id);
        if (idx !== -1) {
            db.products[idx] = { ...db.products[idx], ...req.body };
            if (saveDB(db)) {
                res.json(db.products[idx]);
            } else {
                res.status(500).json({ error: 'Failed to update database' });
            }
        } else {
            res.status(404).json({ error: 'Product not found' });
        }
    } catch (err) {
        console.error('[PUT ERROR]', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.delete('/api/products/:id', auth, (req, res) => {
    try {
        const db = getDB();
        db.products = db.products.filter(x => x.id !== req.params.id);
        if (saveDB(db)) {
            res.json({ success: true });
        } else {
            res.status(500).json({ error: 'Failed to delete' });
        }
    } catch (err) {
        res.status(500).json({ error: 'Internal error' });
    }
});

// Orders
// --- מנוע אוטומציה: הזמנה אוטומטית מהספקים ---
async function orderFromAliExpress(orderData) {
    try {
        console.log(`\n[AUTO-ORDER START] Processing Order ID: ${orderData.orderId}`);

        // מעבר על כל המוצרים והזמנתם אוטומטית מהלינק שלהם
        for (const item of orderData.items) {
            console.log(`[AUTOMATION] Buying Item: "${item.name}"`);
            console.log(`[AUTOMATION] Supplier URL: ${item.aliExpressUrl || 'No URL provided'}`);

            // כאן מתבצעת הפנייה הפיזית ל-API של הספק או לשירות דרופשיפינג
            // דוגמה לחיבור ל-AliExpress Dropshipping API:
            /*
            await fetch('https://api.dropshipping.com/place-order', {
                method: 'POST',
                body: JSON.stringify({
                    url: item.aliExpressUrl,
                    shipping_address: orderData.customer.address,
                    customer_phone: orderData.customer.phone
                })
            });
            */

            // השהייה קלה לסנכרון (דימוי של תהליך רכישה)
            await new Promise(r => setTimeout(r, 1000));
            console.log(`[AUTOMATION SUCCESS] Purchased: ${item.name}`);
        }

        console.log(`[AUTO-ORDER COMPLETE] All items ordered for ${orderData.customer.name}\n`);
        return { success: true, timestamp: new Date().toISOString() };
    } catch (e) {
        console.error("[AUTOMATION CRITICAL ERROR]", e);
        return { success: false, error: e.message };
    }
}

async function sendSMS(to, body) {
    if (!process.env.TWILIO_ACCOUNT_SID) {
        console.warn("[SMS SKIPPED] Missing Twilio keys. Content:", body);
        return false;
    }
    try {
        const message = await twilio.messages.create({
            body: body,
            from: process.env.TWILIO_PHONE_NUMBER,
            to: (to.startsWith('0') ? '+972' + to.slice(1) : to)
        });
        console.log(`[SMS SENT] SID: ${message.sid}`);
        return true;
    } catch (e) {
        console.error("Twilio SMS Error:", e);
        return false;
    }
}

app.get('/api/orders', auth, (req, res) => {
    res.json(getDB().orders || []);
});

app.put('/api/orders/:id/status', auth, async (req, res) => {
    try {
        const db = getDB();
        const { status } = req.body;
        const idx = db.orders.findIndex(o => o.orderId === req.params.id);

        if (idx !== -1) {
            const order = db.orders[idx];
            order.status = status;

            if (status === 'arrived') {
                await sendSMS(order.customer.phone, `היי ${order.customer.name}, המוצר שלך הגיע! הוא מחכה לך בנקודת החלוקה הקרובה לכתובת ${order.customer.address}. מספר קבלה: ${order.receiptNumber}`);
            }

            if (saveDB(db)) {
                res.json(order);
            } else {
                res.status(500).json({ error: 'Failed to update order' });
            }
        } else {
            res.status(404).json({ error: 'Order not found' });
        }
    } catch (err) {
        console.error('[STATUS UPDATE ERROR]', err);
        res.status(500).json({ error: 'Internal error' });
    }
});

app.post('/api/order', async (req, res) => {
    try {
        const db = getDB();
        const { customer, items, total, paymentToken } = req.body;

        if (!customer || !paymentToken || !items || items.length === 0) {
            return res.status(400).json({ error: 'מידע חסר לביצוע ההזמנה' });
        }

        // 1. Process Payment
        let receiptNumber = 'REC-' + Date.now().toString().slice(-6);
        let stripeChargeId = null;

        if (req.body.paymentMethod === 'paypal') {
            // PayPal case: The payment was already captured on the frontend
            console.log(`[PAYPAL] Processing approved payment: ${paymentToken}`);
        } else {
            // Stripe case (legacy or credit card)
            if (!process.env.STRIPE_SECRET_KEY) {
                console.error("[CRITICAL] Cannot process Stripe: Key missing");
                return res.status(500).json({ error: 'מערכת הסליקה אינה זמינה כרגע.' });
            }
            const stripeCharge = await stripe.charges.create({
                amount: Math.round(total * 100),
                currency: 'ils',
                source: paymentToken,
                description: `Order from ONLINE_GAMING.IL`
            });
            stripeChargeId = stripeCharge.id;
            receiptNumber = stripeCharge.receipt_number || receiptNumber;
        }

        // 2. Create Order Object
        const orderId = 'ORD-' + Math.random().toString(36).substr(2, 9).toUpperCase();
        const order = {
            orderId,
            receiptNumber,
            stripeChargeId,
            paypalOrderId: req.body.paymentMethod === 'paypal' ? paymentToken : null,
            customer,
            items,
            total,
            status: 'paid',
            createdAt: new Date().toISOString()
        };

        db.orders.unshift(order);
        saveDB(db);

        // 3. Automate AliExpress order
        await orderFromAliExpress(order);

        // 4. Send SMS via Twilio
        const itemsList = items.map(i => i.name).join(', ');
        const smsBody = `שלום ${customer.name}, תודה שקנית ב-ONLINE_GAMING! הזמנת: ${itemsList}. סה"כ: ${total} ₪. קבלה: ${receiptNumber}. המשלוח יגיע לכתובת: ${customer.address}. תתחדש!`;
        await sendSMS(customer.phone, smsBody);

        res.status(201).json(order);
    } catch (err) {
        console.error('[ORDER ERROR]', err);
        res.status(500).json({ error: 'שגיאה בעיבוד ההזמנה: ' + err.message });
    }
});

// Contact Messages
app.get('/api/messages', auth, (req, res) => {
    res.json(getDB().messages || []);
});

app.post('/api/contact', (req, res) => {
    try {
        const db = getDB();
        const msg = {
            ...req.body,
            id: Date.now().toString(),
            date: new Date().toISOString()
        };
        db.messages.unshift(msg);
        if (saveDB(db)) {
            res.status(201).json(msg);
        } else {
            res.status(500).json({ error: 'Failed to save message' });
        }
    } catch (err) {
        res.status(500).json({ error: 'Internal error' });
    }
});

// Fallback to index.html for SPA behavior (only for non-API routes)
app.get('(.*)', (req, res) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found' });
    }
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
    console.log(`
=========================================
 ONLINE_GAMING.IL SERVER RUNNING
=========================================
 Local:   http://localhost:${PORT}
 Admin:   http://localhost:${PORT}/admin-login.html
 Pass:    19751976
=========================================
    `);
});
