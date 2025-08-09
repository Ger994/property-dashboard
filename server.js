const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

/*
 * Simple API and static file server for the property dashboard.
 * This server uses only Node's built‑in modules to avoid external
 * dependencies. Data is stored in a JSON file (db.json) in the
 * project root. The API exposes CRUD endpoints for quotes, jobs,
 * invoices, properties and customers as well as a summary endpoint
 * to calculate totals within a date range.
 */

const DB_PATH = path.join(__dirname, 'db.json');

// Load database from disk or initialize if it doesn't exist.
function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = {
      quotes: [],
      jobs: [],
      invoices: [],
      properties: [],
      customers: []
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
    return initial;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to parse DB. Using empty.');
    return { quotes: [], jobs: [], invoices: [], properties: [], customers: [] };
  }
}

// Save database to disk.
function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

// Helper to send JSON response
function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

// Helper to parse request body (expects JSON)
function parseBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const data = body ? JSON.parse(body) : {};
        resolve(data);
      } catch (e) {
        resolve({});
      }
    });
  });
}

// Generate a simple unique ID based on timestamp and random value.
function generateId(prefix = '') {
  return prefix + Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}

// Compute summary totals between date range
function computeSummary(db, start, end) {
  const startDate = start ? new Date(start) : null;
  const endDate = end ? new Date(end) : null;
  let acceptedQuote = 0;
  let paidInvoice = 0;
  let outstandingInvoice = 0;
  db.quotes.forEach(q => {
    const created = new Date(q.createdAt);
    if (q.status === 'accepted' && (!startDate || created >= startDate) && (!endDate || created <= endDate)) {
      acceptedQuote += parseFloat(q.amount) || 0;
    }
  });
  db.invoices.forEach(inv => {
    const created = new Date(inv.createdAt);
    if ((!startDate || created >= startDate) && (!endDate || created <= endDate)) {
      if (inv.status === 'paid') {
        paidInvoice += parseFloat(inv.amount) || 0;
      } else {
        outstandingInvoice += parseFloat(inv.amount) || 0;
      }
    }
  });
  return { acceptedQuote, paidInvoice, outstandingInvoice };
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // Serve static files under /public
  if (pathname.startsWith('/public/')) {
    const filePath = path.join(__dirname, pathname);
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(404);
        res.end('Not found');
      } else {
        // Determine content type based on file extension
        const ext = path.extname(filePath).toLowerCase();
        const mimeTypes = {
          '.html': 'text/html',
          '.css': 'text/css',
          '.js': 'application/javascript',
          '.json': 'application/json',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.svg': 'image/svg+xml'
        };
        const contentType = mimeTypes[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(content);
      }
    });
    return;
  }

  // API routes
  if (pathname.startsWith('/api/')) {
    const parts = pathname.split('/').filter(Boolean); // e.g. ['api', 'quotes', 'id']
    const collection = parts[1];
    const id = parts[2];
    const db = loadDb();

    if (collection === 'summary' && method === 'GET') {
      const { start, end } = parsedUrl.query;
      const summary = computeSummary(db, start, end);
      return sendJson(res, 200, summary);
    }

    // Validate collection
    const validCollections = ['quotes', 'jobs', 'invoices', 'properties', 'customers'];
    if (!validCollections.includes(collection)) {
      return sendJson(res, 404, { error: 'Not found' });
    }

    // Handle CRUD operations
    if (method === 'GET') {
      if (!id) {
        // list
        return sendJson(res, 200, db[collection]);
      } else {
        // get by id
        const item = db[collection].find(i => i.id === id);
        if (item) {
          return sendJson(res, 200, item);
        } else {
          return sendJson(res, 404, { error: 'Not found' });
        }
      }
    }
    if (method === 'POST') {
      const body = await parseBody(req);
      const newId = generateId(collection + '-');
      const item = Object.assign({}, body, { id: newId, createdAt: new Date().toISOString() });
      db[collection].push(item);
      saveDb(db);
      return sendJson(res, 201, item);
    }
    if (method === 'PUT' && id) {
      const body = await parseBody(req);
      const index = db[collection].findIndex(i => i.id === id);
      if (index === -1) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      db[collection][index] = Object.assign({}, db[collection][index], body);
      saveDb(db);
      return sendJson(res, 200, db[collection][index]);
    }
    if (method === 'DELETE' && id) {
      const index = db[collection].findIndex(i => i.id === id);
      if (index === -1) {
        return sendJson(res, 404, { error: 'Not found' });
      }
      db[collection].splice(index, 1);
      saveDb(db);
      return sendJson(res, 200, { success: true });
    }
    // Method not allowed
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  // Root: redirect to public/index.html
  if (pathname === '/' || pathname === '') {
    res.writeHead(302, { Location: '/public/index.html' });
    return res.end();
  }

  // Fallback
  res.writeHead(404);
  res.end('Not found');
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});