
/**
 * Família Lanche — Cliente
 * MVP sem framework: estado + render + events + api
 */
(() => {
  'use strict';

  // ========= CONFIG =========
  const CONFIG = {
    // Cole aqui a URL do seu Web App do Google Apps Script (deploy como Web App).
    API_URL: 'https://script.google.com/macros/s/AKfycby25hjQKnYEhbM0KiQpZ3kUMqPow-n8MSioIIvZFbp18IGvTOZwRpxe2bnJiVbq-az3/exec',
    // Chave pública (MVP) para criar pedidos. Troque e mantenha fora do Git quando for real.
    PUBLIC_API_KEY: '$2a$12$nbNm1NWNP0gE7uZpvj.4U.bY7YHaYzam9Hyu53nGEhpE4ZR3kf2u2',
    // Número do WhatsApp do estabelecimento (DDI+DDD+numero, sem +, espaços ou traços).
    WHATSAPP_NUMBER: '5544997735324',
    POLL_STATUS: false, // futuro: exibir status do pedido ao vivo no cliente
  };

  // ========= UTIL =========
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const money = (n) => (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // Sanitização básica para evitar XSS quando for renderizar strings vindas do usuário.
  // (No GAS também validamos e sanitizamos. Defesa em profundidade.)
  const escapeHTML = (s = '') =>
    String(s).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

  const toast = (msg) => {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2600);
  };

  const uid = () => 'P' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1e4).toString(36).toUpperCase();

  // ========= CATÁLOGO (simulado) =========
  // O Admin pode editar no Sheets e o cliente pode consumir via getMenu.
  // Aqui deixamos um catálogo local como fallback (offline).
  const FALLBACK_MENU = [
    { id: 'b1', cat: 'Burgers', name: 'Burger Clássico', desc: 'Pão, hambúrguer, queijo, alface e molho da casa.', price: 24.9, active: true },
    { id: 'b2', cat: 'Burgers', name: 'Burger Bacon', desc: 'Bacon crocante + cheddar + molho especial.', price: 29.9, active: true },
    { id: 'h1', cat: 'Hot-dog', name: 'Hot-dog Completo', desc: 'Salsicha, purê, batata palha, vinagrete e ketchup.', price: 18.9, active: true },
    { id: 'p1', cat: 'Porções', name: 'Batata Frita M', desc: 'Crocante e sequinha.', price: 19.9, active: true },
    { id: 'p2', cat: 'Porções', name: 'Frango a Passarinho', desc: 'Com alho e ervas.', price: 34.9, active: true },
    { id: 'bb1', cat: 'Bebidas', name: 'Refrigerante Lata', desc: '350ml (sabores)', price: 6.5, active: true },
    { id: 'bb2', cat: 'Bebidas', name: 'Água', desc: '500ml', price: 4.0, active: true },
    { id: 's1', cat: 'Sobremesas', name: 'Pudim', desc: 'Caseiro', price: 9.9, active: true },
  ];

  // ========= STATE =========
  const state = {
    menu: [...FALLBACK_MENU],
    cat: 'all',
    q: '',
    cart: loadCart(),
    loadingMenu: false,
  };

  function loadCart() {
    try {
      const raw = localStorage.getItem('fl_cart_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }
  function saveCart() {
    localStorage.setItem('fl_cart_v1', JSON.stringify(state.cart));
  }

  // ========= API =========
  async function apiCall(action, payload) {
    if (!CONFIG.API_URL || CONFIG.API_URL.includes('COLE_AQUI')) {
      // Para teste local sem backend
      throw new Error('API_URL não configurada.');
    }
    const res = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // GAS aceita melhor text/plain
      body: JSON.stringify({ action, apiKey: CONFIG.PUBLIC_API_KEY, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
    return data;
  }

  async function fetchMenu() {
    state.loadingMenu = true;
    render();
    try {
      // GET via query string (mais simples no GAS)
      if (!CONFIG.API_URL || CONFIG.API_URL.includes('COLE_AQUI')) return;
      const url = new URL(CONFIG.API_URL);
      url.searchParams.set('action', 'getMenu');
      url.searchParams.set('apiKey', CONFIG.PUBLIC_API_KEY);
      const res = await fetch(url.toString());
      const data = await res.json();
      if (data.ok && Array.isArray(data.menu)) {
        state.menu = data.menu.filter(x => x && x.active !== false);
      }
    } catch (e) {
      // fallback silencioso
      console.warn('Falha ao buscar menu, usando fallback.', e);
    } finally {
      state.loadingMenu = false;
      render();
    }
  }

  // ========= CART =========
  function cartCount() {
    return state.cart.reduce((s, it) => s + it.qty, 0);
  }
  function cartTotal() {
    return state.cart.reduce((s, it) => s + it.qty * it.price, 0);
  }
  function addToCart(productId, qty) {
    const p = state.menu.find(x => x.id === productId);
    if (!p) return;
    const existing = state.cart.find(x => x.id === productId);
    if (existing) existing.qty += qty;
    else state.cart.push({ id: p.id, name: p.name, price: p.price, qty });
    state.cart = state.cart.filter(x => x.qty > 0);
    saveCart();
    renderCart();
    toast('Adicionado ao carrinho ✅');
  }
  function setCartQty(productId, qty) {
    const it = state.cart.find(x => x.id === productId);
    if (!it) return;
    it.qty = Math.max(0, qty);
    state.cart = state.cart.filter(x => x.qty > 0);
    saveCart();
    renderCart();
  }
  function clearCart() {
    state.cart = [];
    saveCart();
    renderCart();
  }

  // ========= RENDER =========
  function render() {
    renderProducts();
    renderCart();
  }

  function renderProducts() {
    const grid = $('#grid');
    const q = state.q.trim().toLowerCase();
    const cat = state.cat;

    const items = state.menu
      .filter(p => p.active !== false)
      .filter(p => (cat === 'all' ? true : p.cat === cat))
      .filter(p => (!q ? true : (p.name + ' ' + p.desc + ' ' + p.cat).toLowerCase().includes(q)));

    grid.innerHTML = items.map(p => {
      return `
        <article class="product" data-id="${p.id}">
          <div class="pimg" aria-hidden="true"></div>
          <div class="pbody">
            <div class="ptitle">
              <h3>${escapeHTML(p.name)}</h3>
              <div class="price">${money(p.price)}</div>
            </div>
            <p class="pdesc">${escapeHTML(p.desc || '')}</p>
            <div class="row">
              <div class="qty" aria-label="Selecionar quantidade">
                <button class="qminus" aria-label="Diminuir">−</button>
                <span class="qval">1</span>
                <button class="qplus" aria-label="Aumentar">+</button>
              </div>
              <button class="btn primary add" aria-label="Adicionar ao carrinho">Adicionar</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Eventos por delegação
    grid.onclick = (ev) => {
      const card = ev.target.closest('.product');
      if (!card) return;
      const id = card.dataset.id;
      const qEl = $('.qval', card);
      let qty = Number(qEl.textContent || '1');

      if (ev.target.classList.contains('qminus')) qty = Math.max(1, qty - 1);
      if (ev.target.classList.contains('qplus')) qty = Math.min(99, qty + 1);
      qEl.textContent = String(qty);

      if (ev.target.classList.contains('add')) addToCart(id, qty);
    };
  }

  function renderCart() {
    $('#cartCount').textContent = String(cartCount());
    $('#cartMeta').textContent = `${cartCount()} itens`;
    $('#cartTotal').textContent = money(cartTotal());

    const list = $('#cartItems');
    if (!state.cart.length) {
      list.innerHTML = `<div class="muted">Seu carrinho está vazio. 👀</div>`;
      $('#goCheckout').disabled = true;
      $('#clearCart').disabled = true;
      $('#checkout').hidden = true;
      return;
    }

    $('#goCheckout').disabled = false;
    $('#clearCart').disabled = false;

    list.innerHTML = state.cart.map(it => `
      <div class="cart-item" data-id="${it.id}">
        <div>
          <div style="font-weight:800">${escapeHTML(it.name)}</div>
          <small>${money(it.price)} • <span class="muted">Subtotal:</span> ${money(it.price * it.qty)}</small>
        </div>
        <div class="qty" aria-label="Quantidade no carrinho">
          <button class="cminus" aria-label="Diminuir">−</button>
          <span class="cval">${it.qty}</span>
          <button class="cplus" aria-label="Aumentar">+</button>
        </div>
      </div>
    `).join('');

    list.onclick = (ev) => {
      const row = ev.target.closest('.cart-item');
      if (!row) return;
      const id = row.dataset.id;
      const it = state.cart.find(x => x.id === id);
      if (!it) return;
      if (ev.target.classList.contains('cminus')) setCartQty(id, it.qty - 1);
      if (ev.target.classList.contains('cplus')) setCartQty(id, it.qty + 1);
    };
  }

  // ========= DRAWER =========
  function openDrawer() {
    const d = $('#drawer');
    d.classList.add('show');
    d.setAttribute('aria-hidden', 'false');
    $('#closeCart').focus();
  }
  function closeDrawer() {
    const d = $('#drawer');
    d.classList.remove('show');
    d.setAttribute('aria-hidden', 'true');
  }

  // ========= CHECKOUT =========
  function toggleCheckout(show) {
    $('#checkout').hidden = !show;
    if (show) $('#phone').focus();
  }

  function updateTypeUI() {
    const t = $('#type').value;
    $('#addrWrap').style.display = (t === 'entrega') ? 'flex' : 'none';
  }

  function normalizePhone(p) {
    return String(p || '').replace(/\D+/g, '').slice(-13); // simples: pega últimos dígitos
  }

  function buildWhatsappMessage(order) {
    const lines = [];
    lines.push(`*Família Lanche* 🍔`);
    lines.push(`Pedido *${order.orderId}*`);
    lines.push(`Cliente: ${order.customer.name} (${order.customer.phone})`);
    lines.push(`Tipo: ${order.type.toUpperCase()} • Pagamento: ${order.payment.toUpperCase()}`);
    if (order.type === 'entrega') lines.push(`Endereço: ${order.customer.address || '-'}`);
    lines.push('');
    lines.push('*Itens:*');
    order.items.forEach(it => lines.push(`• ${it.qty}x ${it.name} — ${money(it.price * it.qty)}`));
    lines.push('');
    lines.push(`*Total:* ${money(order.total)}`);
    if (order.notes) {
      lines.push('');
      lines.push(`Obs: ${order.notes}`);
    }
    return lines.join('\n');
  }

  async function placeOrder() {
    if (!state.cart.length) return;

    const phone = normalizePhone($('#phone').value);
    const name = $('#name').value.trim();
    const type = $('#type').value;
    const payment = $('#pay').value;
    const address = $('#addr').value.trim();
    const notes = $('#notes').value.trim();

    if (phone.length < 10) return toast('Telefone inválido.');
    if (!name) return toast('Informe seu nome.');
    if (type === 'entrega' && address.length < 6) return toast('Informe o endereço (entrega).');

    const order = {
      orderId: uid(),
      createdAtISO: new Date().toISOString(),
      type,
      payment,
      notes: notes.slice(0, 400), // limite MVP
      total: cartTotal(),
      customer: { phone, name, address: type === 'entrega' ? address : '' },
      items: state.cart.map(it => ({ id: it.id, name: it.name, qty: it.qty, price: it.price })),
    };

    $('#placeOrder').disabled = true;
    try {
      // 1) grava no Sheets via Apps Script
      await apiCall('placeOrder', { order });

      // 2) abre WhatsApp com mensagem
      const msg = buildWhatsappMessage(order);
      const wa = `https://wa.me/${encodeURIComponent(CONFIG.WHATSAPP_NUMBER)}?text=${encodeURIComponent(msg)}`;
      window.open(wa, '_blank', 'noopener,noreferrer');

      clearCart();
      toggleCheckout(false);
      toast('Pedido enviado! ✅');
      closeDrawer();
    } catch (e) {
      console.error(e);
      toast(e.message || 'Falha ao enviar pedido.');
    } finally {
      $('#placeOrder').disabled = false;
    }
  }

  // ========= EVENTS =========
  function bind() {
    $('#openCart').addEventListener('click', openDrawer);
    $('#closeCart').addEventListener('click', closeDrawer);
    $('#drawerBackdrop').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });

    $$('#topbar .chip'); // (id inexistente no HTML) — ignorar

    // Tabs/chips
    $$('.chip').forEach(btn => btn.addEventListener('click', () => {
      $$('.chip').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.cat = btn.dataset.cat;
      renderProducts();
    }));

    $('#q').addEventListener('input', (e) => {
      state.q = e.target.value;
      renderProducts();
    });

    $('#clearCart').addEventListener('click', clearCart);
    $('#goCheckout').addEventListener('click', () => toggleCheckout(true));

    $('#type').addEventListener('change', updateTypeUI);
    updateTypeUI();

    $('#placeOrder').addEventListener('click', placeOrder);
  }

  // ========= INIT =========
  bind();
  render();
  fetchMenu();
})();
