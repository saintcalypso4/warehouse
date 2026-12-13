/* =========================================================
   WAREHOUSE — склад ресторана
   Только браузер: данные лежат в localStorage.
   Файл состоит из трёх частей:
     1) данные и хранение
     2) логика (остатки, списание, заказ, стоп-лист)
     3) отрисовка и обработчики кнопок
   ========================================================= */


/* ============ 1. МАЛЕНЬКИЕ ПОМОЩНИКИ ============ */

function pad(n) {
    return String(n).padStart(2, '0');
}

/** дата в формате 2026-12-14 */
function isoDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function todayISO() {
    return isoDate(new Date());
}

/** дата через N дней от сегодня */
function shiftDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return isoDate(d);
}

/** сколько дней осталось до даты; 0 — сегодня, минус — просрочено */
function daysLeft(iso) {
    const a = Date.parse(iso + 'T00:00:00Z');
    const b = Date.parse(todayISO() + 'T00:00:00Z');
    return Math.round((a - b) / 86400000);
}

/** 2026-12-14 -> 14.12.2026 */
function ruDate(iso) {
    if (!iso) return '—';
    const p = iso.split('-');
    return p[2] + '.' + p[1] + '.' + p[0];
}

/** 5 -> "5", 0.15 -> "0.15" */
function fmt(n) {
    return String(Math.round(n * 1000) / 1000);
}

function daysText(d) {
    if (d === null || d === undefined) return 'нет на складе';
    if (d < 0) return 'просрочено';
    if (d === 0) return 'истекает сегодня';
    return d + ' дн.';
}


/* ============ 2. ДАННЫЕ И ХРАНЕНИЕ ============ */

const STORAGE_KEY = 'warehouse_v1';

let db = null;          // здесь лежит весь склад
let currentTab = 'stock';

/** демо-набор: продукты, блюда с рецептами и две поставки */
function demoData() {
    const products = [
        { id: 1, name: 'Молоко', unit: 'л' },
        { id: 2, name: 'Куриное филе', unit: 'кг' },
        { id: 3, name: 'Мука', unit: 'кг' },
        { id: 4, name: 'Помидор', unit: 'кг' },
        { id: 5, name: 'Сыр', unit: 'кг' },
        { id: 6, name: 'Сливки', unit: 'л' },
        { id: 7, name: 'Бекон', unit: 'кг' },
        { id: 8, name: 'Картофель', unit: 'кг' },
        { id: 9, name: 'Трюфель', unit: 'кг' }
    ];

    const dishes = [
        { id: 1, name: 'Паста карбонара', items: [
            { productId: 5, amount: 0.03 },
            { productId: 6, amount: 0.10 },
            { productId: 7, amount: 0.06 }
        ]},
        { id: 2, name: 'Пицца Маргарита', items: [
            { productId: 3, amount: 0.25 },
            { productId: 4, amount: 0.15 },
            { productId: 5, amount: 0.12 }
        ]},
        { id: 3, name: 'Куриный суп', items: [
            { productId: 2, amount: 0.15 },
            { productId: 8, amount: 0.20 },
            { productId: 3, amount: 0.02 }
        ]},
        { id: 4, name: 'Сырный соус', items: [
            { productId: 5, amount: 0.05 },
            { productId: 6, amount: 0.08 },
            { productId: 3, amount: 0.01 }
        ]},
        { id: 5, name: 'Куриные наггетсы', items: [
            { productId: 2, amount: 0.20 },
            { productId: 3, amount: 0.05 }
        ]},
        { id: 6, name: 'Блинчики', items: [
            { productId: 3, amount: 0.08 },
            { productId: 1, amount: 0.15 }
        ]},
        // трюфель в рецепте есть, а на склад не поступал -> блюдо сразу в стоп-листе
        { id: 7, name: 'Паста с трюфелем', items: [
            { productId: 9, amount: 0.01 },
            { productId: 6, amount: 0.05 },
            { productId: 3, amount: 0.10 }
        ]}
    ];

    const supplies = [
        { id: 1, number: 'П-001', date: shiftDays(-4), batches: [
            { id: 1, productId: 1, qty: 5,  remaining: 5,  expiry: shiftDays(2)  },
            { id: 2, productId: 2, qty: 4,  remaining: 4,  expiry: shiftDays(1)  },
            { id: 3, productId: 3, qty: 10, remaining: 10, expiry: shiftDays(30) },
            { id: 4, productId: 4, qty: 3,  remaining: 3,  expiry: shiftDays(5)  },
            { id: 5, productId: 5, qty: 2,  remaining: 2,  expiry: shiftDays(9)  }
        ]},
        { id: 2, number: 'П-002', date: shiftDays(-2), batches: [
            { id: 6, productId: 6, qty: 2, remaining: 2, expiry: shiftDays(1)  },
            { id: 7, productId: 7, qty: 1, remaining: 1, expiry: shiftDays(12) },
            { id: 8, productId: 8, qty: 8, remaining: 8, expiry: shiftDays(20) }
        ]}
    ];

    return { products: products, dishes: dishes, supplies: supplies, orders: [] };
}

/** читаем склад из памяти браузера; если там пусто — кладём демо-набор */
function load() {
    let raw = null;

    try {
        raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
        raw = null;   // браузер запретил доступ — работаем без сохранения
    }

    if (raw) {
        try {
            db = JSON.parse(raw);
        } catch (e) {
            db = demoData();
        }
    } else {
        db = demoData();
    }

    save();
}

function save() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
        // ничего страшного: склад просто не сохранится между перезагрузками
    }
}


/* ============ 3. ЛОГИКА ============ */

function allBatches() {
    const result = [];
    for (const supply of db.supplies) {
        for (const batch of supply.batches) {
            result.push(batch);
        }
    }
    return result;
}

/** партии продукта, где ещё есть остаток; самые «горящие» — первыми */
function batchesOf(productId) {
    return allBatches()
        .filter(b => b.productId === productId && b.remaining > 0)
        .sort((a, b) => a.expiry.localeCompare(b.expiry));
}

/** остаток продукта — сумма партий */
function available(productId) {
    let sum = 0;
    for (const b of batchesOf(productId)) sum += b.remaining;
    return sum;
}

/** таблица остатков для экрана */
function stockRows() {
    const rows = [];

    for (const product of db.products) {
        const list = batchesOf(product.id);
        let total = 0;
        let nearest = null;

        for (const b of list) {
            total += b.remaining;
            if (nearest === null || b.expiry < nearest) nearest = b.expiry;
        }

        const days = nearest === null ? null : daysLeft(nearest);

        let status = 'ok';
        if (total <= 0.0001) status = 'empty';
        else if (days < 0) status = 'expired';
        else if (days <= 3) status = 'soon';

        rows.push({
            product: product,
            total: total,
            nearest: nearest,
            days: days,
            status: status
        });
    }

    rows.sort((a, b) => a.product.name.localeCompare(b.product.name, 'ru'));
    return rows;
}

/** списание по FEFO: вычитаем из партий, начиная с самой ранней даты */
function writeOffFefo(productId, qty) {
    let left = qty;

    for (const b of batchesOf(productId)) {
        if (left <= 0.0001) break;
        const take = Math.min(b.remaining, left);
        b.remaining = Math.round((b.remaining - take) * 1000) / 1000;
        left = Math.round((left - take) * 1000) / 1000;
    }

    if (left > 0.0001) {
        throw new Error('Недостаточно продукта на складе');
    }
}

/**
 * Оформление заказа.
 * lines = [{ dishId: 1, qty: 2 }, ...]
 * Ответ: { ok: true, message, order } либо { ok: false, message, shortages }.
 */
function placeOrder(lines) {
    // 1) переводим блюда в потребность по продуктам
    const required = new Map();

    for (const line of lines) {
        const dish = db.dishes.find(d => d.id === line.dishId);
        if (!dish) continue;
        for (const item of dish.items) {
            const prev = required.get(item.productId) || 0;
            required.set(item.productId, prev + item.amount * line.qty);
        }
    }

    // 2) сверяем с остатками
    const shortages = [];

    for (const [productId, need] of required) {
        const have = available(productId);
        if (have + 0.0001 < need) {
            const p = db.products.find(x => x.id === productId);
            const name = p ? p.name : 'продукт ' + productId;
            const unit = p ? ' ' + p.unit : '';
            shortages.push(name + ': нужно ' + fmt(need) + unit + ', есть ' + fmt(have) + unit);
        }
    }

    if (shortages.length > 0) {
        return {
            ok: false,
            message: 'Заказ отклонён: не хватает ингредиентов',
            shortages: shortages
        };
    }

    // 3) списываем и сохраняем заказ
    for (const [productId, need] of required) {
        writeOffFefo(productId, need);
    }

    let id = 0;
    for (const o of db.orders) id = Math.max(id, o.id);
    id = id + 1;

    const order = { id: id, date: new Date().toISOString(), lines: lines.slice() };
    db.orders.push(order);
    save();

    return {
        ok: true,
        message: 'Заказ №' + id + ' оформлен. Продукты списаны по FEFO.',
        order: order
    };
}

/** стоп-лист: у каких блюд не хватает хотя бы одного ингредиента */
function stopList() {
    const rows = [];

    for (const dish of db.dishes) {
        const missing = [];

        for (const item of dish.items) {
            const have = available(item.productId);
            if (have + 0.0001 < item.amount) {
                const p = db.products.find(x => x.id === item.productId);
                missing.push(p.name + ': нужно ' + fmt(item.amount) + ' ' + p.unit + ', есть ' + fmt(have));
            }
        }

        if (missing.length > 0) {
            rows.push({ dish: dish, missing: missing.join('; ') });
        }
    }

    return rows;
}

/**
 * Горячие предложения.
 * Срочность: 7 дней -> 0, 0 дней -> 1. Чем больше запас, тем выше балл.
 * Балл блюда — максимум по его ингредиентам.
 */
function hotOffers(limit) {
    const HORIZON = 7;
    const offers = [];

    for (const dish of db.dishes) {
        // блюдо из стоп-листа не предлагаем: его всё равно нельзя приготовить
        let cookable = true;
        for (const item of dish.items) {
            if (available(item.productId) + 0.0001 < item.amount) {
                cookable = false;
                break;
            }
        }
        if (!cookable) continue;

        let best = 0;
        let reason = '';

        for (const item of dish.items) {
            const list = batchesOf(item.productId);
            if (list.length === 0) continue;

            const d = daysLeft(list[0].expiry);
            if (d < 0 || d > HORIZON) continue;

            const urgency = (HORIZON - d) / HORIZON;

            let have = 0;
            for (const b of list) have += b.remaining;

            const portions = have / Math.max(0.001, item.amount);
            const coverage = Math.min(1, portions / 3);
            const score = urgency * (0.6 + 0.4 * coverage);

            if (score > best) {
                best = score;
                const p = db.products.find(x => x.id === item.productId);
                reason = p.name + ': ' + d + ' дн. до истечения, ' + fmt(have) + ' ' + p.unit
                       + ' на складе — хватит на ' + Math.floor(portions) + ' порц.';
            }
        }

        if (best > 0) {
            offers.push({ dish: dish, score: best, reason: reason });
        }
    }

    offers.sort((a, b) => b.score - a.score);
    return offers.slice(0, limit);
}

/* ============ 4. ОТРИСОВКА ============ */

function $(selector) {
    return document.querySelector(selector);
}

function renderClock() {
    const d = new Date();
    $('#clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function renderKpi() {
    const rows = stockRows();

    let total = 0;
    let soon = 0;
    let expired = 0;

    for (const r of rows) {
        if (r.total > 0) total++;
        if (r.status === 'soon') soon++;
        if (r.status === 'expired') expired++;
    }

    let batches = 0;
    for (const b of allBatches()) {
        if (b.remaining > 0) batches++;
    }

    $('#kpi-total').textContent = total;
    $('#kpi-soon').textContent = soon;
    $('#kpi-expired').textContent = expired;
    $('#kpi-batches').textContent = batches;
}

function renderStock() {
    const body = $('#stock-body');

    body.innerHTML = stockRows().map(r => `
        <tr class="row-${r.status}">
            <td>${r.product.name}</td>
            <td class="num">${fmt(r.total)}</td>
            <td>${r.product.unit}</td>
            <td>${r.nearest ? ruDate(r.nearest) : '—'}</td>
            <td><span class="pill pill-${r.status}">${daysText(r.days)}</span></td>
        </tr>`).join('');
}

function renderExpiring() {
    const box = $('#expiring-list');

    const list = allBatches()
        .filter(b => b.remaining > 0 && daysLeft(b.expiry) <= 3)
        .sort((a, b) => a.expiry.localeCompare(b.expiry));

    if (list.length === 0) {
        box.innerHTML = '<p class="empty">Истекающих партий нет.</p>';
        return;
    }

    box.innerHTML = list.map(b => {
        const p = db.products.find(x => x.id === b.productId);
        const supply = db.supplies.find(s => s.batches.indexOf(b) !== -1);
        const d = daysLeft(b.expiry);

        return `
            <div class="exp-item ${d < 0 ? 'is-bad' : ''}">
                <div class="exp-name">${p.name}</div>
                <div class="exp-meta">${supply ? supply.number : '—'} · ${fmt(b.remaining)} ${p.unit} · до ${ruDate(b.expiry)}</div>
                <span class="pill pill-${d < 0 ? 'expired' : 'soon'}">${daysText(d)}</span>
            </div>`;
    }).join('');
}

function renderSupplyHistory() {
    const box = $('#supply-history');
    const supplies = db.supplies.slice().sort((a, b) => b.id - a.id);

    if (supplies.length === 0) {
        box.innerHTML = '<p class="empty">Поставок пока нет.</p>';
        return;
    }

    box.innerHTML = supplies.map(s => `
        <div class="supply-block">
            <div class="supply-head">
                <strong>${s.number}</strong>
                <span class="muted">${ruDate(s.date)}</span>
            </div>
            <table>
                <thead>
                <tr>
                    <th>Продукт</th>
                    <th class="num">Пришло</th>
                    <th class="num">Осталось</th>
                    <th>Срок</th>
                    <th>Осталось</th>
                </tr>
                </thead>
                <tbody>
                ${s.batches.map(b => {
                    const p = db.products.find(x => x.id === b.productId);
                    const d = daysLeft(b.expiry);
                    const status = d < 0 ? 'expired' : (d <= 3 ? 'soon' : 'ok');

                    return `<tr>
                        <td>${p.name}</td>
                        <td class="num">${fmt(b.qty)}</td>
                        <td class="num">${fmt(b.remaining)}</td>
                        <td>${ruDate(b.expiry)}</td>
                        <td><span class="pill pill-${status}">${daysText(d)}</span></td>
                    </tr>`;
                }).join('')}
                </tbody>
            </table>
        </div>`).join('');
}

function renderOrderHistory() {
    const box = $('#order-history');
    const orders = db.orders.slice().sort((a, b) => b.id - a.id).slice(0, 5);

    if (orders.length === 0) {
        box.innerHTML = '<p class="empty">Заказов пока нет.</p>';
        return;
    }

    box.innerHTML = orders.map(o => {
        const parts = o.lines.map(l => {
            const d = db.dishes.find(x => x.id === l.dishId);
            return (d ? d.name : '?') + ' × ' + fmt(l.qty);
        }).join(', ');

        return `<div class="order-row">
                    <span class="order-id">№${o.id}</span>
                    <span>${parts}</span>
                </div>`;
    }).join('');
}

function renderAnalysis() {
    const stops = stopList();

    $('#stoplist').innerHTML = stops.length === 0
        ? '<p class="empty">Стоп-листа нет — все блюда доступны.</p>'
        : stops.map(s => `
            <div class="stop-row">
                <div class="stop-name">${s.dish.name}</div>
                <div class="stop-why">${s.missing}</div>
            </div>`).join('');

    const offers = hotOffers(5);

    $('#offers').innerHTML = offers.length === 0
        ? '<p class="empty">Истекающих продуктов нет — стимулировать продажи не нужно.</p>'
        : offers.map(o => `
            <div class="offer">
                <div class="offer-top">
                    <span class="offer-name">${o.dish.name}</span>
                    <span class="score">${Math.round(o.score * 100)} / 100</span>
                </div>
                <div class="offer-why">${o.reason}</div>
            </div>`).join('');
}

function renderResult(result) {
    const box = $('#order-result');
    box.hidden = false;

    if (result.ok) {
        box.className = 'result ok';
        box.innerHTML = '<strong>' + result.message + '</strong>';
        return;
    }

    box.className = 'result bad';

    let html = '<strong>' + result.message + '</strong>';
    if (result.shortages) {
        html += '<ul>' + result.shortages.map(s => '<li>' + s + '</li>').join('') + '</ul>';
    }
    box.innerHTML = html;
}

function renderAll() {
    renderKpi();
    renderStock();
    renderExpiring();
    renderSupplyHistory();
    renderOrderHistory();
    renderAnalysis();
}


/* ============ 5. ВКЛАДКИ И ПОДСКАЗКИ ============ */

const TAB_INFO = {
    stock:    ['Склад',    'Остатки, сроки годности и партии'],
    supply:   ['Поставки', 'Приём поставок и регистрация партий'],
    order:    ['Заказ',    'Проверка состава и списание по FEFO'],
    analysis: ['Анализ',   'Стоп-лист и горячие предложения']
};

function switchTab() {
    document.querySelectorAll('.tab').forEach(el => {
        el.hidden = el.id !== 'tab-' + currentTab;
    });

    document.querySelectorAll('.menu-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.tab === currentTab);
    });

    const info = TAB_INFO[currentTab];
    $('#page-title').textContent = info[0];
    $('#page-sub').textContent = info[1];
}

let toastTimer = null;

function toast(text, kind) {
    const el = $('#toast');
    el.textContent = text;
    el.className = 'toast ' + (kind || 'ok');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}


/* ============ 6. СТРОКИ ФОРМ ============ */

function productOptions() {
    return db.products
        .map(p => `<option value="${p.id}">${p.name} (${p.unit})</option>`)
        .join('');
}

function addSupplyLine() {
    const div = document.createElement('div');
    div.className = 'line';
    div.innerHTML = `
        <select class="p-select">
            <option value="">— продукт —</option>
            ${productOptions()}
        </select>
        <input class="p-qty" type="number" min="0" step="0.01" value="1">
        <input class="p-date" type="date" value="${shiftDays(7)}">
        <button type="button" class="icon-btn remove-line" title="Удалить">×</button>`;

    $('#supply-lines').appendChild(div);
}

function resetSupplyLines() {
    $('#supply-lines').innerHTML = '';
    addSupplyLine();
    addSupplyLine();
}

function dishOptions() {
    return db.dishes
        .map(d => `<option value="${d.id}">${d.name}</option>`)
        .join('');
}

function addOrderLine() {
    const div = document.createElement('div');
    div.className = 'line line-order';
    div.innerHTML = `
        <select class="d-select">${dishOptions()}</select>
        <input class="d-qty" type="number" min="0" step="1" value="0">
        <span></span>
        <button type="button" class="icon-btn remove-line" title="Удалить">×</button>`;

    $('#order-lines').appendChild(div);
}

function resetOrderLines() {
    $('#order-lines').innerHTML = '';
    addOrderLine();
    addOrderLine();
}
/* ============ 7. УСЛОВНЫЙ СЕРВЕР ============ */

let networkLog = [];

function renderLog() {
    const box = $('#net-log');
    if (!box) return;

    if (networkLog.length === 0) {
        box.innerHTML = '<p class="empty">Запросов пока не было.</p>';
        return;
    }

    box.innerHTML = networkLog.map(r => `
        <div class="net-row">
            <span class="net-method">${r.method}</span>
            <span class="net-url">${r.url}</span>
            <span class="net-status ${r.status < 400 ? 'is-ok' : 'is-bad'}">${r.status}</span>
            <span class="net-ms">${r.ms} мс</span>
            <span class="net-time">${r.at}</span>
        </div>`).join('');
}

function logRequest(method, url, status, ms) {
    networkLog.unshift({
        method: method,
        url: url,
        status: status,
        ms: ms,
        at: new Date().toLocaleTimeString('ru-RU')
    });

    if (networkLog.length > 6) networkLog.pop();
    renderLog();
}

/**
 * Имитация HTTP-запроса: пауза «как по сети» и запись в журнал.
 * handler — то, что условный сервер делает с данными.
 */
function request(method, url, handler) {
    const started = Date.now();

    return new Promise(resolve => {
        setTimeout(() => {
            let body;
            let status = 200;

            try {
                body = handler();
            } catch (e) {
                status = 400;
                body = { ok: false, message: e.message, shortages: [] };
            }

            logRequest(method, url, status, Date.now() - started);
            resolve(body);
        }, 150 + Math.round(Math.random() * 150));
    });
}

/** «серверная» операция: принять поставку */
function createSupplyOnServer(number, batches) {
    let batchId = 0;
    for (const b of allBatches()) batchId = Math.max(batchId, b.id);

    let supplyId = 0;
    for (const s of db.supplies) supplyId = Math.max(supplyId, s.id);

    for (const b of batches) b.id = ++batchId;

    db.supplies.push({
        id: supplyId + 1,
        number: number,
        date: todayISO(),
        batches: batches
    });

    save();

    return { ok: true, supplyId: supplyId + 1, batches: batches.length };
}

/** точки «API», к которым обращается интерфейс */
const api = {
    getState() {
        return request('GET', '/api/state', () => {
            load();
            return db;
        });
    },

    addSupply(number, batches) {
        return request('POST', '/api/supplies', () => createSupplyOnServer(number, batches));
    },

    makeOrder(lines) {
        return request('POST', '/api/orders', () => placeOrder(lines));
    },

    reset() {
        return request('POST', '/api/reset', () => {
            db = demoData();
            save();
            return { ok: true };
        });
    }
};


/* ============ 8. ДЕЙСТВИЯ ============ */

async function submitSupply() {
    const number = $('#supply-number').value.trim() || 'без номера';
    const rows = document.querySelectorAll('#supply-lines .line');
    const batches = [];
    let error = '';

    rows.forEach((row, index) => {
        const productId = Number(row.querySelector('.p-select').value);
        const qty = Number(row.querySelector('.p-qty').value);
        const expiry = row.querySelector('.p-date').value;

        if (!productId) return;

        if (!qty || qty <= 0 || !expiry) {
            error = 'Строка ' + (index + 1) + ': заполни количество и срок годности';
            return;
        }

        batches.push({ id: 0, productId: productId, qty: qty, remaining: qty, expiry: expiry });
    });

    if (error) {
        toast(error, 'bad');
        return;
    }

    if (batches.length === 0) {
        toast('Добавь хотя бы один продукт', 'bad');
        return;
    }

    const button = $('#supply-form button[type="submit"]');
    button.disabled = true;

    const answer = await api.addSupply(number, batches);

    button.disabled = false;

    if (!answer.ok) {
        toast(answer.message || 'Не удалось сохранить поставку', 'bad');
        return;
    }

    $('#supply-number').value = '';
    resetSupplyLines();
    renderAll();
    toast('Поставка сохранена, партий: ' + answer.batches, 'ok');
}

async function submitOrder() {
    const rows = document.querySelectorAll('#order-lines .line');
    const lines = [];

    rows.forEach(row => {
        const dishId = Number(row.querySelector('.d-select').value);
        const qty = Number(row.querySelector('.d-qty').value);
        if (dishId && qty > 0) lines.push({ dishId: dishId, qty: qty });
    });

    if (lines.length === 0) {
        renderResult({ ok: false, message: 'Выбери блюдо и укажи количество порций' });
        return;
    }

    const button = $('#order-form button[type="submit"]');
    button.disabled = true;

    const result = await api.makeOrder(lines);

    button.disabled = false;

    renderAll();
    renderResult(result);
    resetOrderLines();
}

async function resetData() {
    if (!confirm('Сбросить склад и вернуть демо-набор?')) return;

    await api.reset();

    $('#supply-number').value = '';
    $('#order-result').hidden = true;

    resetSupplyLines();
    resetOrderLines();
    renderAll();
    toast('Склад сброшен к демо-набору', 'ok');
}


/* ============ 9. СТАРТ ============ */

async function init() {
    await api.getState();

    resetSupplyLines();
    resetOrderLines();
    switchTab();
    renderAll();
    renderClock();
    setInterval(renderClock, 30000);

    document.querySelectorAll('.menu-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            currentTab = btn.dataset.tab;
            switchTab();
        });
    });

    $('#add-line').addEventListener('click', addSupplyLine);
    $('#add-order-line').addEventListener('click', addOrderLine);
    $('#reset-data').addEventListener('click', resetData);

    $('#supply-lines').addEventListener('click', event => {
        if (event.target.classList.contains('remove-line')) {
            event.target.closest('.line').remove();
            if ($('#supply-lines').children.length === 0) addSupplyLine();
        }
    });

    $('#order-lines').addEventListener('click', event => {
        if (event.target.classList.contains('remove-line')) {
            event.target.closest('.line').remove();
            if ($('#order-lines').children.length === 0) addOrderLine();
        }
    });

    $('#supply-form').addEventListener('submit', event => {
        event.preventDefault();
        submitSupply();
    });

    $('#order-form').addEventListener('submit', event => {
        event.preventDefault();
        submitOrder();
    });
}

init();