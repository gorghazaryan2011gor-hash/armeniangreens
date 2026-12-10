'use strict';

    // ========================================================
    // КОНФИГУРАЦИЯ
    // ВАЖНО: при смене workerUrl обновите адрес в Content-Security-Policy
    // (connect-src) в index.html.
    // ========================================================
    const CONFIG = Object.freeze({
      // Важно: именно /api, а не корень. В Worker включены статические
      // ассеты, поэтому "/" отдаёт сайт, а к коду Worker попадает любой
      // путь, которого нет среди файлов (например /api).
      workerUrl: 'https://armeniangreens.gorghazaryan2011gor.workers.dev/api',
      minOrderUnits: 12,
      maxItemQty: 99,
      maxTotalUnits: 500,
      requestTimeoutMs: 20000
    });

    const MIN_ORDER_UNITS = CONFIG.minOrderUnits;
    const MAX_ITEM_QTY = CONFIG.maxItemQty;
    const MAX_TOTAL_UNITS = CONFIG.maxTotalUnits;
    const CART_STORAGE_KEY = 'arm_greens_cart_v2';
    const LEGACY_CART_STORAGE_KEY = 'arm_greens_cart';

    const CATEGORY_NAMES = {
      'all': 'Каталог',
      'herbs': 'Травы и зелень',
      'mixes': 'Приправы и смеси',
      'peppers': 'Перцы',
      'spices': 'Пряности и овощи'
    };

    // ========================================================
    // КАТАЛОГ: единственный источник цен в браузере.
    // Сервер всё равно пересчитывает заказ по своим ценам.
    // ========================================================
    const PRODUCTS = new Map();
    const NAME_TO_ID = new Map();

    document.querySelectorAll('.catalog-grid .card[data-id]').forEach((card) => {
      const id = (card.getAttribute('data-id') || '').trim();
      const buyBtn = card.querySelector('.btn-buy');
      if (!id || !buyBtn) return;

      const price = Number.parseInt(buyBtn.getAttribute('data-price') || '', 10);
      const name = (buyBtn.getAttribute('data-name') || card.querySelector('h3')?.textContent || '').trim();
      if (!name || !Number.isFinite(price) || price <= 0) return;

      const img = card.querySelector('.card-thumb img');
      PRODUCTS.set(id, {
        id,
        name,
        price,
        category: card.getAttribute('data-category') || 'spices',
        desc: (card.querySelector('.card-desc')?.textContent || '').trim(),
        imgSrc: img ? img.getAttribute('src') || '' : ''
      });
      NAME_TO_ID.set(name, id);
    });

    // ========================================================
    // КОРЗИНА
    // ========================================================
    let CART = {};
    let isSubmitting = false;

    function readStorage(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    }

    function clampQty(value) {
      const number = Math.floor(Number(value));
      if (!Number.isFinite(number) || number <= 0) return 0;
      return Math.min(number, MAX_ITEM_QTY);
    }

    function normalizeStoredCart(raw) {
      let source = raw;
      if (typeof source === 'string') {
        try {
          source = JSON.parse(source);
        } catch {
          return {};
        }
      }
      if (!source || typeof source !== 'object' || Array.isArray(source)) return {};

      const normalized = {};
      let remaining = MAX_TOTAL_UNITS;

      Object.entries(source).forEach(([key, value]) => {
        if (remaining <= 0) return;

        const id = PRODUCTS.has(key) ? key : NAME_TO_ID.get(key);
        if (!id || Object.prototype.hasOwnProperty.call(normalized, id)) return;

        const rawQty = value && typeof value === 'object' ? value.count : value;
        const qty = Math.min(clampQty(rawQty), remaining);
        if (qty <= 0) return;

        normalized[id] = qty;
        remaining -= qty;
      });

      return normalized;
    }

    // Старая корзина хранила названия и цену. Новый формат — только id -> количество,
    // а цена всегда берётся из каталога. Отрицательные значения отбрасываются.
    CART = normalizeStoredCart(
      readStorage(CART_STORAGE_KEY) || readStorage(LEGACY_CART_STORAGE_KEY)
    );

    function saveCart() {
      try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(CART));
        localStorage.removeItem(LEGACY_CART_STORAGE_KEY);
      } catch {
        // Приватный режим браузера — работаем без сохранения.
      }
    }

    saveCart();

    function resolveProductId(key) {
      if (PRODUCTS.has(key)) return key;
      if (NAME_TO_ID.has(key)) return NAME_TO_ID.get(key);
      return null;
    }

    function getCartTotals() {
      let units = 0;
      let price = 0;

      Object.entries(CART).forEach(([id, qty]) => {
        const product = PRODUCTS.get(id);
        if (!product || !Number.isInteger(qty) || qty <= 0) return;
        units += qty;
        price += product.price * qty;
      });

      return { units, price };
    }

    function formatPrice(value) {
      return Number(value).toLocaleString('ru-RU');
    }

    // ========================================================
    // DOM
    // ========================================================
    const cartModal = document.getElementById('cartModal');
    const openCartBtn = document.getElementById('openCartBtn');
    const closeCartModal = document.getElementById('closeCartModal');
    const cartBadge = document.getElementById('cartCountBadge');
    const cartContainer = document.getElementById('cartItemsContainer');
    const cartProgressCard = document.getElementById('cartProgressAlert');
    const cartProgressTitle = document.getElementById('cartProgressTitle');
    const cartProgressFraction = document.getElementById('cartProgressFraction');
    const cartProgressBarFill = document.getElementById('cartProgressBarFill');
    const checkoutBtn = document.getElementById('cartCheckoutBtn');
    const totalQtyText = document.getElementById('cartSummaryTotalQty');
    const totalPriceText = document.getElementById('cartSummaryTotalPrice');
    const checkoutForm = document.getElementById('cartCheckoutForm');
    const statusMsg = document.getElementById('cartStatusMsg');
    const companyInput = document.getElementById('orderCompany');

    const phoneInput = document.getElementById('orderCustomerPhone');
    const nameInput = document.getElementById('orderCustomerName');
    const messengerSelect = document.getElementById('orderMessenger');
    const addressInput = document.getElementById('orderCustomerAddress');

    const searchInput = document.getElementById('catalogSearchInput');
    const searchClearBtn = document.getElementById('searchClearBtn');
    const catalogCountText = document.getElementById('catalogCountText');
    const noResultsBlock = document.getElementById('noResultsBlock');

    const toast = document.getElementById('toastNotification');
    const toastMsg = document.getElementById('toastMessage');
    const toastCartBtn = document.getElementById('toastCartBtn');

    const productModal = document.getElementById('productModal');
    const closeProductModal = document.getElementById('closeProductModal');
    const productModalBadge = document.getElementById('productModalBadge');
    const productModalImg = document.getElementById('productModalImg');
    const productModalImgContainer = document.getElementById('productModalImgContainer');
    const productModalTitle = document.getElementById('productModalTitle');
    const productModalDesc = document.getElementById('productModalDesc');
    const productModalPrice = document.getElementById('productModalPrice');
    const productModalBuyBtn = document.getElementById('productModalBuyBtn');
    const productModalStepper = document.getElementById('productModalStepper');
    const productModalCount = document.getElementById('productModalCount');
    const productModalMinus = document.getElementById('productModalMinus');
    const productModalPlus = document.getElementById('productModalPlus');
    let currentModalProduct = null;

    // Восстановление данных клиента (только на его устройстве).
    try {
      if (readStorage('arm_user_name')) nameInput.value = readStorage('arm_user_name');
      if (readStorage('arm_user_phone')) phoneInput.value = readStorage('arm_user_phone');
      if (readStorage('arm_user_address')) addressInput.value = readStorage('arm_user_address');
      if (readStorage('arm_user_messenger')) messengerSelect.value = readStorage('arm_user_messenger');
    } catch {
      // ignore
    }

    // ========================================================
    // УВЕДОМЛЕНИЕ О ПОСЕТИТЕЛЕ
    // ========================================================
    (function notifyVisit() {
      try {
        // Не тревожим Telegram при локальной разработке.
        if (location.protocol === 'file:' || ['localhost', '127.0.0.1', '::1'].includes(location.hostname)) return;

        const lastVisit = Number(readStorage('arm_last_visit_notify')) || 0;
        const now = Date.now();
        if (lastVisit && now - lastVisit < 30 * 60 * 1000) return;
        localStorage.setItem('arm_last_visit_notify', String(now));

        let referrer = 'Прямой заход / закладка';
        if (document.referrer) {
          try {
            const url = new URL(document.referrer);
            referrer = `${url.origin}${url.pathname}`.slice(0, 200);
          } catch {
            referrer = 'Внешний переход';
          }
        }

        fetch(CONFIG.workerUrl, {
          method: 'POST',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'visit',
            visit: {
              referrer,
              device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
              screen: `${window.screen.width}x${window.screen.height}`
            }
          })
        }).catch(() => {});
      } catch {
        // ignore
      }
    })();

    // ========================================================
    // СЕРВИСНЫЕ ФУНКЦИИ ИНТЕРФЕЙСА
    // ========================================================
    window.handleImageFallback = function handleImageFallback(img) {
      if (!img) return;
      const parent = img.parentElement;
      if (!parent) return;

      img.style.display = 'none';
      if (parent.querySelector('.thumb-fallback')) return;

      const fallback = document.createElement('div');
      fallback.className = 'thumb-fallback';
      fallback.innerHTML = `
        <div class="icon">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/>
            <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
          </svg>
        </div>
        <span style="font-size:0.75rem; color:var(--text-muted); font-weight:600;">Мистер Вкус</span>
      `;
      parent.appendChild(fallback);
    };

    // onerror-атрибуты убраны из HTML: так CSP-friendly и не ломается,
    // если картинка не загрузилась раньше, чем выполнился скрипт.
    document.querySelectorAll('.card-thumb img, #productModalImg').forEach((img) => {
      img.addEventListener('error', () => window.handleImageFallback(img));
      if (img.getAttribute('src') && img.complete && img.naturalWidth === 0) {
        window.handleImageFallback(img);
      }
    });

    let toastTimeout;
    function showToast(text) {
      toastMsg.textContent = text;
      toast.classList.add('active');
      clearTimeout(toastTimeout);
      toastTimeout = setTimeout(() => toast.classList.remove('active'), 3000);
    }

    let statusTimer;
    function showStatus(element, ok, text) {
      clearTimeout(statusTimer);
      element.style.display = 'block';
      element.style.color = ok ? '#52b788' : '#ef4444';
      element.textContent = text;
      statusTimer = setTimeout(() => {
        element.style.display = 'none';
      }, 6000);
    }

    function animateCartBadge() {
      cartBadge.classList.remove('bump');
      void cartBadge.offsetWidth;
      cartBadge.classList.add('bump');
    }

    // ========================================================
    // ОТРИСОВКА КОРЗИНЫ
    // ========================================================
    function updateCartUI() {
      const totals = getCartTotals();
      cartContainer.replaceChildren();

      const itemIds = Object.keys(CART).filter((id) => PRODUCTS.has(id) && CART[id] > 0);

      if (itemIds.length === 0) {
        const empty = document.createElement('p');
        empty.style.cssText = 'color:var(--text-muted); font-size:0.85rem; padding:14px 0; text-align:center;';
        empty.textContent = 'Корзина пока пуста. Выберите нужные специи в каталоге.';
        cartContainer.appendChild(empty);
      }

      itemIds.forEach((id) => {
        const product = PRODUCTS.get(id);
        const qty = CART[id];
        if (!product || qty <= 0) return;

        const row = document.createElement('div');
        row.className = 'cart-item-row';

        const info = document.createElement('div');
        info.className = 'cart-item-info';

        const title = document.createElement('div');
        title.className = 'cart-item-title';
        title.textContent = product.name;

        const price = document.createElement('div');
        price.className = 'cart-item-price';
        price.textContent = `${formatPrice(product.price)} ₽ × ${qty} = ${formatPrice(product.price * qty)} ₽`;

        info.append(title, price);

        const controls = document.createElement('div');
        controls.className = 'cart-item-controls';

        const minus = document.createElement('button');
        minus.type = 'button';
        minus.className = 'cart-qty-btn';
        minus.textContent = '−';
        minus.setAttribute('aria-label', `Уменьшить количество: ${product.name}`);
        minus.addEventListener('click', () => changeCount(id, -1));

        const count = document.createElement('span');
        count.style.cssText = 'font-weight:700; width:22px; text-align:center; font-family:var(--font-mono);';
        count.textContent = String(qty);

        const plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'cart-qty-btn';
        plus.textContent = '+';
        plus.setAttribute('aria-label', `Увеличить количество: ${product.name}`);
        plus.addEventListener('click', () => changeCount(id, 1));

        controls.append(minus, count, plus);
        row.append(info, controls);
        cartContainer.appendChild(row);
      });

      // Синхронизация степперов на карточках.
      document.querySelectorAll('.catalog-grid .card[data-id]').forEach((card) => {
        const id = card.getAttribute('data-id');
        const btn = card.querySelector('.btn-buy');
        const stepper = card.querySelector('.card-stepper');
        const countSpan = card.querySelector('.card-stepper-count');
        const qty = id ? CART[id] || 0 : 0;

        if (!btn || !stepper || !countSpan) return;
        if (qty > 0) {
          btn.style.display = 'none';
          stepper.classList.add('active');
          countSpan.textContent = String(qty);
        } else {
          btn.style.display = 'block';
          stepper.classList.remove('active');
        }
      });

      syncProductModalCart();

      cartBadge.textContent = String(totals.units);
      totalQtyText.textContent = `${totals.units} шт.`;
      totalPriceText.textContent = `${formatPrice(totals.price)} ₽`;

      const progressPercent = Math.min(100, Math.round((totals.units / MIN_ORDER_UNITS) * 100));
      cartProgressBarFill.style.width = `${progressPercent}%`;
      cartProgressFraction.textContent = `${totals.units} / ${MIN_ORDER_UNITS}`;

      if (totals.units >= MIN_ORDER_UNITS) {
        cartProgressCard.className = 'cart-progress-card completed';
        cartProgressTitle.textContent = `Минимальный объем набран (${totals.units} шт.)!`;
      } else {
        cartProgressCard.className = 'cart-progress-card';
        cartProgressTitle.replaceChildren();
        cartProgressTitle.append('Добавьте ещё ');
        const strong = document.createElement('strong');
        strong.textContent = String(MIN_ORDER_UNITS - totals.units);
        cartProgressTitle.append(strong, ' шт. до минимального заказа:');
      }

      if (isSubmitting) {
        checkoutBtn.disabled = true;
        checkoutBtn.textContent = 'Отправка заказа...';
      } else if (totals.units >= MIN_ORDER_UNITS) {
        checkoutBtn.disabled = false;
        checkoutBtn.textContent = 'Подтвердить заказ';
      } else {
        checkoutBtn.disabled = true;
        checkoutBtn.textContent = totals.units > 0
          ? `Минимум ${MIN_ORDER_UNITS} шт. (выбрано ${totals.units})`
          : `Минимум ${MIN_ORDER_UNITS} шт. для заказа`;
      }
    }

    function syncProductModalCart() {
      if (!currentModalProduct) return;
      const count = CART[currentModalProduct.id] || 0;

      if (count > 0) {
        productModalBuyBtn.style.display = 'none';
        productModalStepper.classList.add('active');
        productModalCount.textContent = String(count);
      } else {
        productModalBuyBtn.style.display = 'block';
        productModalStepper.classList.remove('active');
      }
    }

    function changeCount(key, delta) {
      const id = resolveProductId(key);
      const step = Number(delta);
      if (!id || !Number.isFinite(step) || step === 0) return false;

      const current = CART[id] || 0;
      const next = clampQty(current + step);
      if (next === current) return false;

      if (step > 0 && next > current) {
        const totals = getCartTotals();
        if (totals.units + (next - current) > MAX_TOTAL_UNITS) {
          showToast(`Максимум ${MAX_TOTAL_UNITS} шт. в одном заказе`);
          return false;
        }
      }

      if (next <= 0) {
        delete CART[id];
      } else {
        CART[id] = next;
      }

      saveCart();
      updateCartUI();
      if (step > 0) animateCartBadge();
      return true;
    }

    // Кнопки − / + на карточках. Обработчик общий, без inline-JS.
    document.querySelectorAll('.catalog-grid .card[data-id] .card-stepper').forEach((stepper) => {
      stepper.addEventListener('click', (event) => {
        const button = event.target.closest('.card-stepper-btn');
        if (!button) return;
        event.stopPropagation();

        const card = stepper.closest('.card[data-id]');
        const delta = Number(button.getAttribute('data-delta'));
        if (card && (delta === 1 || delta === -1)) {
          changeCount(card.getAttribute('data-id'), delta);
        }
      });
    });

    function addToCart(id) {      const product = PRODUCTS.get(id);
      if (!product) return;

      if ((CART[id] || 0) >= MAX_ITEM_QTY) {
        showToast(`Максимум ${MAX_ITEM_QTY} шт. одного товара`);
        return;
      }
      if (changeCount(id, 1)) {
        showToast(`Добавлено: ${product.name}`);
      }
    }

    // ========================================================
    // МОДАЛКА ТОВАРА
    // ========================================================
    function openProductModalFromCard(card) {
      const product = PRODUCTS.get(card.getAttribute('data-id'));
      if (!product) return;

      currentModalProduct = product;
      productModalBadge.textContent = CATEGORY_NAMES[product.category] || 'Горные специи';
      productModalTitle.textContent = product.name;
      productModalDesc.textContent = product.desc;
      productModalPrice.innerHTML = `${formatPrice(product.price)} <span>₽</span>`;

      const fallback = productModalImgContainer.querySelector('.thumb-fallback');
      if (fallback) fallback.remove();

      if (product.imgSrc) {
        productModalImg.style.display = 'block';
        productModalImg.src = product.imgSrc;
        productModalImg.alt = product.name;
      } else {
        productModalImg.style.display = 'none';
      }

      syncProductModalCart();
      productModal.classList.add('active');
    }

    document.querySelectorAll('.catalog-grid .btn-buy').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const card = btn.closest('.card[data-id]');
        if (card) addToCart(card.getAttribute('data-id'));
      });
    });

    document.querySelectorAll('.catalog-grid .card[data-id]').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (event.target.closest('.card-footer') || event.target.closest('.btn-buy') || event.target.closest('.card-stepper')) {
          return;
        }
        openProductModalFromCard(card);
      });
    });

    productModalBuyBtn.addEventListener('click', () => {
      if (currentModalProduct) addToCart(currentModalProduct.id);
    });

    productModalMinus.addEventListener('click', () => {
      if (currentModalProduct) changeCount(currentModalProduct.id, -1);
    });

    productModalPlus.addEventListener('click', () => {
      if (currentModalProduct) changeCount(currentModalProduct.id, 1);
    });

    closeProductModal.addEventListener('click', () => productModal.classList.remove('active'));
    productModal.addEventListener('click', (event) => {
      if (event.target === productModal) productModal.classList.remove('active');
    });

    // ========================================================
    // ПОИСК И ФИЛЬТРЫ
    // ========================================================
    let currentFilter = 'all';
    let currentSearch = '';

    function applyCatalogFilters() {
      let visibleCount = 0;

      document.querySelectorAll('.catalog-grid .card').forEach((card) => {
        const title = (card.querySelector('h3')?.textContent || '').toLowerCase();
        const desc = (card.querySelector('.card-desc')?.textContent || '').toLowerCase();
        const category = card.getAttribute('data-category');

        const matchesCat = currentFilter === 'all' || category === currentFilter;
        const matchesSearch = !currentSearch || title.includes(currentSearch) || desc.includes(currentSearch);

        if (matchesCat && matchesSearch) {
          card.style.display = 'flex';
          visibleCount += 1;
        } else {
          card.style.display = 'none';
        }
      });

      catalogCountText.textContent = `Найдено: ${visibleCount} товаров`;
      if (noResultsBlock) noResultsBlock.style.display = visibleCount === 0 ? 'block' : 'none';
    }

    searchInput.addEventListener('input', (event) => {
      currentSearch = event.target.value.trim().toLowerCase();
      searchClearBtn.style.display = currentSearch ? 'block' : 'none';
      applyCatalogFilters();
    });

    searchClearBtn.addEventListener('click', () => {
      searchInput.value = '';
      currentSearch = '';
      searchClearBtn.style.display = 'none';
      applyCatalogFilters();
      searchInput.focus();
    });

    document.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach((other) => other.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.getAttribute('data-filter') || 'all';
        applyCatalogFilters();
      });
    });

    // ========================================================
    // МАСКА ТЕЛЕФОНА
    // ========================================================
    phoneInput.addEventListener('input', (event) => {
      let value = event.target.value.replace(/\D/g, '');
      if (!value) {
        event.target.value = '';
        return;
      }

      if (['7', '8', '9'].includes(value[0])) {
        if (value[0] === '9') value = `7${value}`;
        let formatted = '+7 ';
        if (value.length > 1) formatted += `(${value.substring(1, 4)}`;
        if (value.length >= 5) formatted += `) ${value.substring(4, 7)}`;
        if (value.length >= 8) formatted += `-${value.substring(7, 9)}`;
        if (value.length >= 10) formatted += `-${value.substring(9, 11)}`;
        event.target.value = formatted;
      } else {
        event.target.value = `+${value.substring(0, 16)}`;
      }
    });

    // ========================================================
    // ОФОРМЛЕНИЕ ЗАКАЗА
    // ========================================================
    function escapeTelegramHtml(value) {
      return String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]);
    }

    function validateCustomer(name, phone, address) {
      if (name.length < 2 || name.length > 60) return 'Укажите имя (от 2 до 60 символов).';
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) return 'Укажите корректный номер телефона.';
      if (address.length < 5 || address.length > 250) return 'Укажите город и адрес доставки (от 5 до 250 символов).';
      return '';
    }

    // Резервный текст для старого Worker. Новый Worker это поле игнорирует
    // и собирает сообщение сам из проверенных order.items.
    function buildLegacyMessage(items, totals, customer) {
      const rows = items.map((item) => {
        const product = PRODUCTS.get(item.id);
        if (!product) return '';
        const sum = product.price * item.qty;
        return `• ${escapeTelegramHtml(product.name)} — ${item.qty} × ${formatPrice(product.price)} = ${formatPrice(sum)} ₽`;
      }).filter(Boolean);

      return `<b>📦 НОВЫЙ ЗАКАЗ (ОПТ / МИКС)</b>\n\n` +
        `<b>Состав корзины:</b>\n${rows.join('\n')}\n` +
        `<b>Всего банок:</b> ${totals.units} шт.\n` +
        `<b>Итого к оплате:</b> ${formatPrice(totals.price)} ₽\n\n` +
        `<b>Покупатель:</b> ${escapeTelegramHtml(customer.name)}\n` +
        `<b>Телефон:</b> <code>${escapeTelegramHtml(customer.phone)}</code>\n` +
        `<b>Связь через:</b> <b>${escapeTelegramHtml(customer.messenger)}</b>\n` +
        `<b>Доставка/СДЭК:</b> ${escapeTelegramHtml(customer.address)}\n\n` +
        `<i>100% предоплата перед отправкой</i>`;
    }

    checkoutForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (isSubmitting) return;

      const totals = getCartTotals();
      if (totals.units < MIN_ORDER_UNITS) {
        showStatus(statusMsg, false, `Минимальный заказ — ${MIN_ORDER_UNITS} шт. Сейчас выбрано ${totals.units}.`);
        return;
      }

      const name = nameInput.value.replace(/\s+/g, ' ').trim();
      const phone = phoneInput.value.trim();
      const messenger = messengerSelect.value;
      const address = addressInput.value.replace(/\s+/g, ' ').trim();

      const validationError = validateCustomer(name, phone, address);
      if (validationError) {
        showStatus(statusMsg, false, validationError);
        return;
      }

      // Ловушка для ботов. Человек это поле не видит.
      if (companyInput && companyInput.value.trim()) {
        showStatus(statusMsg, true, 'Заказ принят! Скоро свяжемся с вами.');
        return;
      }

      const items = Object.entries(CART)
        .filter(([id, qty]) => PRODUCTS.has(id) && qty > 0)
        .map(([id, qty]) => ({ id, qty }));

      if (items.length === 0) return;

      isSubmitting = true;
      updateCartUI();

      const customer = { name, phone, messenger, address };
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs);
      let succeeded = false;

      try {
        const response = await fetch(CONFIG.workerUrl, {
          method: 'POST',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            type: 'order',
            order: { items, customer },
            // Совместимость со старым Worker. Новый Worker игнорирует text.
            text: buildLegacyMessage(items, totals, customer),
            parse_mode: 'HTML'
          })
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.ok === false) {
          throw new Error(typeof data.error === 'string' ? data.error : 'Ошибка отправки заказа.');
        }

        succeeded = true;
        CART = {};
        saveCart();
        showStatus(
          statusMsg,
          true,
          data.orderId
            ? `Заказ ${data.orderId} принят! Скоро свяжемся с вами.`
            : 'Заказ успешно оформлен! Скоро свяжемся с вами.'
        );

        try {
          localStorage.setItem('arm_user_name', name);
          localStorage.setItem('arm_user_phone', phone);
          localStorage.setItem('arm_user_address', address);
          localStorage.setItem('arm_user_messenger', messenger);
        } catch {
          // ignore
        }
      } catch (error) {
        const message = error && error.name === 'AbortError'
          ? 'Сервер долго не отвечает. Проверьте интернет и попробуйте ещё раз.'
          : (error && error.message) || 'Ошибка отправки заказа. Попробуйте ещё раз или напишите нам в WhatsApp.';
        showStatus(statusMsg, false, message);
      } finally {
        clearTimeout(timeout);
        isSubmitting = false;
        updateCartUI();
      }

      if (succeeded) {
        setTimeout(() => cartModal.classList.remove('active'), 4000);
      }
    });

    // ========================================================
    // КОРЗИНА: ОТКРЫТИЕ, ЗАКРЫТИЕ, TOAST
    // ========================================================
    toastCartBtn.addEventListener('click', () => {
      toast.classList.remove('active');
      updateCartUI();
      cartModal.classList.add('active');
    });

    openCartBtn.addEventListener('click', () => {
      updateCartUI();
      cartModal.classList.add('active');
    });

    closeCartModal.addEventListener('click', () => cartModal.classList.remove('active'));
    cartModal.addEventListener('click', (event) => {
      if (event.target === cartModal) cartModal.classList.remove('active');
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        productModal.classList.remove('active');
        cartModal.classList.remove('active');
        document.getElementById('chatWindow')?.classList.remove('open');
      }
    });

    // ========================================================
    // ЧАТ ПОДДЕРЖКИ (FORMSPREE)
    // ========================================================
    const chatToggle = document.getElementById('chatToggle');
    const chatWindow = document.getElementById('chatWindow');
    const chatClose = document.getElementById('chatClose');
    const supportForm = document.getElementById('supportForm');
    const supportChatStatus = document.getElementById('supportChatStatus');
    const supportSubmitBtn = document.getElementById('supportSubmitBtn');

    chatToggle.addEventListener('click', () => chatWindow.classList.toggle('open'));
    chatClose.addEventListener('click', () => chatWindow.classList.remove('open'));

    supportForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (supportSubmitBtn.disabled) return;

      const gotcha = supportForm.querySelector('input[name="_gotcha"]');
      if (gotcha && gotcha.value) {
        showStatus(supportChatStatus, true, 'Спасибо! Сообщение отправлено.');
        supportForm.reset();
        return;
      }

      supportSubmitBtn.disabled = true;
      supportSubmitBtn.textContent = 'Отправка...';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CONFIG.requestTimeoutMs);

      try {
        const response = await fetch(supportForm.action, {
          method: 'POST',
          body: new FormData(supportForm),
          headers: { 'Accept': 'application/json' },
          signal: controller.signal
        });

        if (!response.ok) throw new Error();

        showStatus(supportChatStatus, true, 'Спасибо! Сообщение отправлено. Мы ответим на ваш email.');
        supportForm.reset();
        setTimeout(() => chatWindow.classList.remove('open'), 3500);
      } catch {
        showStatus(supportChatStatus, false, 'Ошибка отправки сообщения. Попробуйте ещё раз.');
      } finally {
        clearTimeout(timeout);
        supportSubmitBtn.disabled = false;
        supportSubmitBtn.textContent = 'Отправить';
      }
    });

    // ========================================================
    // КРАСИВОЕ ПОЯВЛЕНИЕ ПРИ СКРОЛЛЕ
    // ========================================================
    (function setupRevealAnimations() {
      const targets = [
        ...document.querySelectorAll('.features-row .feature-box'),
        ...document.querySelectorAll('.catalog-grid .card')
      ];

      if (!targets.length) return;

      targets.forEach((element, index) => {
        element.classList.add('reveal');
        const delay = element.closest('.features-row')
          ? (index % 3) * 55
          : (index % 4) * 55;
        element.style.setProperty('--reveal-delay', `${delay}ms`);
      });

      if (!('IntersectionObserver' in window)) {
        targets.forEach((element) => element.classList.add('in'));
        return;
      }

      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

      targets.forEach((element) => observer.observe(element));
    })();

    // Ripple на кнопках навигации.
    document.querySelectorAll('.btn-nav').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        const rect = btn.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height);
        const ripple = document.createElement('span');
        ripple.className = 'ripple';
        ripple.style.width = ripple.style.height = `${size}px`;
        ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
        ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
        btn.appendChild(ripple);
        ripple.addEventListener('animationend', () => ripple.remove());
      });
    });

    // Стартовое состояние.
    updateCartUI();

  
