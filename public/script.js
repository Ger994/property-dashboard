/*
 * Shared client-side utilities for the property dashboard.
 */

async function apiRequest(method, endpoint, data) {
  const options = { method, headers: {} };
  if (data) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  const res = await fetch(endpoint, options);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || 'Request failed');
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res.text();
}

function showMessage(container, msg, type = 'success') {
  const div = document.createElement('div');
  div.className = `message ${type}`;
  div.innerText = msg;
  container.prepend(div);
  setTimeout(() => div.remove(), 4000);
}

// Utility to populate select options from a collection
async function populateSelect(selectEl, collection, labelField = 'name') {
  selectEl.innerHTML = '';
  const data = await apiRequest('GET', `/api/${collection}`);
  data.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item[labelField] || item.id;
    selectEl.appendChild(opt);
  });
}

// Format ISO date to YYYY-MM-DD
function formatDate(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d)) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}