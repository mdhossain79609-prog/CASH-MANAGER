
/* =========================================
   CASH MANAGER - SALES SYSTEM
   Cart + FIFO + Discount + VAT + Payment
========================================= */

(() => {
  "use strict";

  const PRODUCT_KEY = "cm_products";
  const SALES_KEY = "cm_sales";

  let cart = [];

  const $ = id => document.getElementById(id);

  const productSelect = $("productSelect");
  const selectedProductInfo = $("selectedProductInfo");
  const saleQty = $("saleQty");
  const salePrice = $("salePrice");
  const cartList = $("cartList");
  const grandTotal = $("grandTotal");
  const paymentType = $("paymentType");
  const paidAmount = $("paidAmount");

  function readData(key, fallback = []) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function saveData(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function money(value) {
    return "৳ " + (Number(value) || 0).toFixed(2);
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function getProducts() {
    return readData(PRODUCT_KEY);
  }

  function getSales() {
    return readData(SALES_KEY);
  }

  function getStock(product) {
    return (product.batches || []).reduce(
      (total, batch) => total + number(batch.qty),
      0
    );
  }

  function getProduct(id) {
    return getProducts().find(
      product => String(product.productId) === String(id)
    );
  }

  /* =========================================
     PRODUCT SELECT
  ========================================= */

  function renderProductOptions() {
    if (!productSelect) return;

    const products = getProducts();

    productSelect.innerHTML =
      '<option value="">পণ্য নির্বাচন করুন</option>';

    products.forEach(product => {
      const stock = getStock(product);

      if (stock <= 0) return;

      const option = document.createElement("option");
      option.value = product.productId;
      option.textContent =
        `${product.name} — স্টক: ${stock}`;

      productSelect.appendChild(option);
    });
  }

  function showSelectedProduct() {
    const product = getProduct(productSelect.value);

    if (!product) {
      selectedProductInfo.textContent =
        "পণ্য নির্বাচন করলে বিস্তারিত দেখা যাবে।";
      return;
    }

    const stock = getStock(product);
    const cartQty = cart
      .filter(item => String(item.productId) === String(product.productId))
      .reduce((sum, item) => sum + item.qty, 0);

    selectedProductInfo.innerHTML = `
      <strong>${escapeHTML(product.name)}</strong>
      <p>মোট স্টক: ${stock}</p>
      <p>কার্টে যোগ হয়েছে: ${cartQty}</p>
      <p>অবশিষ্ট: ${Math.max(0, stock - cartQty)}</p>
    `;

    salePrice.value = number(product.salePrice);
  }

  /* =========================================
     ADD PRODUCT TO CART
  ========================================= */

  function addToCart() {
    const product = getProduct(productSelect.value);

    if (!product) {
      alert("প্রথমে একটি পণ্য নির্বাচন করুন।");
      return;
    }

    const qty = number(saleQty.value);
    const price = number(salePrice.value);

    if (qty <= 0 || price < 0) {
      alert("সঠিক পরিমাণ ও মূল্য লিখুন।");
      return;
    }

    const currentStock = getStock(product);

    const existing = cart.find(
      item => String(item.productId) === String(product.productId)
    );

    const alreadyAdded = existing ? existing.qty : 0;

    if (qty + alreadyAdded > currentStock) {
      alert("পর্যাপ্ত স্টক নেই।");
      return;
    }

    if (existing) {
      existing.qty += qty;
      existing.price = price;
    } else {
      cart.push({
        productId: product.productId,
        name: product.name,
        qty,
        price,
        photo: product.photo || ""
      });
    }

    renderCart();
    showSelectedProduct();
  }

  /* =========================================
     CART CONTROLS
  ========================================= */

  function changeCartQty(index, change) {
    const item = cart[index];
    if (!item) return;

    const product = getProduct(item.productId);
    if (!product) return;

    const nextQty = item.qty + change;

    if (nextQty <= 0) {
      removeCartItem(index);
      return;
    }

    if (nextQty > getStock(product)) {
      alert("স্টকের চেয়ে বেশি পরিমাণ যোগ করা যাবে না।");
      return;
    }

    item.qty = nextQty;
    renderCart();
    showSelectedProduct();
  }

  function removeCartItem(index) {
    cart.splice(index, 1);
    renderCart();
    showSelectedProduct();
  }

  function renderCart() {
    if (!cartList) return;

    if (!cart.length) {
      cartList.innerHTML =
        '<p class="empty">এখনো কোনো পণ্য যোগ করা হয়নি।</p>';
      updateBill();
      return;
    }

    cartList.innerHTML = cart.map((item, index) => `
      <div class="cart-item" style="
        padding:12px;
        margin-bottom:10px;
        border:1px solid #d8e2ef;
        border-radius:9px;
      ">
        <strong>${escapeHTML(item.name)}</strong>

        <p>দর: ${money(item.price)}</p>

        <p>
          পরিমাণ:
          <button type="button" data-minus="${index}">−</button>
          <strong>${item.qty}</strong>
          <button type="button" data-plus="${index}">+</button>
        </p>

        <p>মোট: <strong>${money(item.qty * item.price)}</strong></p>

        <button type="button" data-remove="${index}">
          পণ্য বাদ দিন
        </button>
      </div>
    `).join("");

    cartList.querySelectorAll("[data-minus]").forEach(button => {
      button.addEventListener("click", () => {
        changeCartQty(Number(button.dataset.minus), -1);
      });
    });

    cartList.querySelectorAll("[data-plus]").forEach(button => {
      button.addEventListener("click", () => {
        changeCartQty(Number(button.dataset.plus), 1);
      });
    });

    cartList.querySelectorAll("[data-remove]").forEach(button => {
      button.addEventListener("click", () => {
        removeCartItem(Number(button.dataset.remove));
      });
    });

    updateBill();
  }

  /* =========================================
     BILL CALCULATION
  ========================================= */

  function getBill() {
    const subtotal = cart.reduce(
      (sum, item) => sum + item.qty * item.price,
      0
    );

    const discountPercent = Math.min(
      100,
      Math.max(0, number($("discountPercent")?.value))
    );

    const vatPercent = Math.max(
      0,
      number($("vatPercent")?.value)
    );

    const discount = subtotal * discountPercent / 100;
    const taxable = Math.max(0, subtotal - discount);
    const vat = taxable * vatPercent / 100;
    const total = taxable + vat;

    return {
      subtotal,
      discountPercent,
      discount,
      vatPercent,
      vat,
      total
    };
  }

  function getPayment() {
    const bill = getBill();

    let paid = 0;

    if (paymentType.value === "cash") {
      paid = bill.total;
    } else if (paymentType.value === "partial") {
      paid = number(paidAmount.value);
    }

    paid = Math.min(bill.total, Math.max(0, paid));

    const due = Math.max(0, bill.total - paid);

    const paidPercent = bill.total > 0
      ? paid / bill.total * 100
      : 0;

    const duePercent = bill.total > 0
      ? due / bill.total * 100
      : 0;

    return {
      paid,
      due,
      paidPercent,
      duePercent
    };
  }

  function updateBill() {
    const bill = getBill();

    if ($("subTotalPreview")) {
      $("subTotalPreview").textContent = money(bill.subtotal);
    }

    if ($("discountAmountPreview")) {
      $("discountAmountPreview").textContent =
        "ছাড়: " + money(bill.discount);
    }

    if ($("vatAmountPreview")) {
      $("vatAmountPreview").textContent =
        "VAT: " + money(bill.vat);
    }

    if (grandTotal) {
      grandTotal.textContent = money(bill.total);
    }

    updatePaymentPreview();
  }

  function updatePaymentPreview() {
    if (!paymentType || !paidAmount) return;

    const payment = getPayment();

    if (paymentType.value === "cash") {
      paidAmount.value = payment.paid.toFixed(2);
      paidAmount.disabled = true;
    } else if (paymentType.value === "due") {
      paidAmount.value = "0";
      paidAmount.disabled = true;
    } else {
      paidAmount.disabled = false;
    }

    const updated = getPayment();

    if ($("paidPreview")) {
      $("paidPreview").textContent = money(updated.paid);
    }

    if ($("duePreview")) {
      $("duePreview").textContent = money(updated.due);
    }

    if ($("paidPercentPreview")) {
      $("paidPercentPreview").textContent =
        updated.paidPercent.toFixed(2) + "%";
    }

    if ($("duePercentPreview")) {
      $("duePercentPreview").textContent =
        updated.duePercent.toFixed(2) + "%";
    }
  }

  /* =========================================
     FIFO STOCK DEDUCTION
  ========================================= */

  function deductStock(products, items) {
    const allocations = [];

    for (const item of items) {
      const product = products.find(
        p => String(p.productId) === String(item.productId)
      );

      if (!product) {
        throw new Error("পণ্য পাওয়া যায়নি: " + item.name);
      }

      product.batches = product.batches || [];

      const totalStock = getStock(product);

      if (totalStock < item.qty) {
        throw new Error("পর্যাপ্ত স্টক নেই: " + item.name);
      }

      const batches = product.batches
        .filter(batch => number(batch.qty) > 0)
        .sort((a, b) => {
          return new Date(a.date || 0) - new Date(b.date || 0);
        });

      let remaining = item.qty;

      for (const batch of batches) {
        if (remaining <= 0) break;

        const available = number(batch.qty);
        const take = Math.min(available, remaining);

        batch.qty -= take;
        remaining -= take;

        if (!batch.batchId) {
          batch.batchId =
            "BATCH-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
        }

        allocations.push({
          productId: item.productId,
          batchId: batch.batchId,
          qty: take,
          cost: number(batch.cost),
          date: batch.date || "",
          supplier: batch.supplier || ""
        });
      }

      product.batches = product.batches.filter(
        batch => number(batch.qty) > 0
      );

      product.stockHistory = product.stockHistory || [];

      product.stockHistory.push({
        type: "sale",
        qty: item.qty,
        date: new Date().toISOString(),
        note: "বিক্রয়"
      });
    }

    return allocations;
  }

  /* =========================================
     PROFIT CALCULATION
  ========================================= */

  function calculateProfit(items, allocations, discount) {
    let revenue = items.reduce(
      (sum, item) => sum + item.qty * item.price,
      0
    );

    const cost = allocations.reduce(
      (sum, allocation) =>
        sum + allocation.qty * number(allocation.cost),
      0
    );

    const actualDiscount = revenue > 0
      ? discount
      : 0;

    return revenue - actualDiscount - cost;
  }

  /* =========================================
     CONFIRM SALE
  ========================================= */

  function confirmSale() {
    if (!cart.length) {
      alert("কার্টে কোনো পণ্য নেই।");
      return;
    }

    const bill = getBill();
    const payment = getPayment();

    if (payment.paid > bill.total || payment.paid < 0) {
      alert("পেমেন্টের পরিমাণ সঠিক নয়।");
      return;
    }

    if (
      paymentType.value === "partial" &&
      payment.paid >= bill.total
    ) {
      alert("সম্পূর্ণ টাকা জমা হলে নগদ পেমেন্ট নির্বাচন করুন।");
      return;
    }

    if (!confirm(
      "বিল তৈরি করবেন?\n\n" +
      "মোট: " + money(bill.total) +
      "\nজমা: " + money(payment.paid) +
      "\nবাকি: " + money(payment.due)
    )) {
      return;
    }

    const products = getProducts();
    const sales = getSales();

    const oldProducts = JSON.stringify(products);
    const oldSales = JSON.stringify(sales);

    try {
      const allocations = deductStock(products, cart);

      const profit = calculateProfit(
        cart,
        allocations,
        bill.discount
      );

      const invoice = {
        id: "INV-" + Date.now(),
        date: new Date().toLocaleString(),
        createdAt: new Date().toISOString(),

        customer: {
          name: $("customerName")?.value.trim() || "",
          phone: $("customerPhone")?.value.trim() || ""
        },

        items: cart.map(item => ({ ...item })),

        subtotal: bill.subtotal,
        discountPercent: bill.discountPercent,
        discount: bill.discount,
        vatPercent: bill.vatPercent,
        vat: bill.vat,

        total: bill.total,
        paid: payment.paid,
        due: payment.due,

        paidPercent: payment.paidPercent,
        duePercent: payment.duePercent,

        paymentType: paymentType.value,
        allocations,
        profit,

        note: $("saleNote")?.value || "",
        cancelled: false
      };

      sales.unshift(invoice);

      saveData(PRODUCT_KEY, products);
      saveData(SALES_KEY, sales);

      cart = [];

      if ($("customerName")) $("customerName").value = "";
      if ($("customerPhone")) $("customerPhone").value = "";
      if ($("saleNote")) $("saleNote").value = "";

      if ($("discountPercent")) $("discountPercent").value = "0";
      if ($("vatPercent")) $("vatPercent").value = "0";

      if (paymentType) paymentType.value = "cash";

      if (paidAmount) {
        paidAmount.value = "";
        paidAmount.disabled = true;
      }

      if (saleQty) saleQty.value = "1";

      renderProductOptions();
      renderCart();
      renderSalesHistory();
      showSelectedProduct();

      alert(
        "বিল তৈরি হয়েছে।\n" +
        "বিল নম্বর: " + invoice.id
      );

    } catch (error) {
      try {
        localStorage.setItem(PRODUCT_KEY, oldProducts);
        localStorage.setItem(SALES_KEY, oldSales);
      } catch {}

      alert("বিল তৈরি করা যায়নি: " + error.message);
    }
  }

  /* =========================================
     CANCEL SALE AND RESTORE STOCK
  ========================================= */

  function cancelSale(invoiceId) {
    if (!confirm("এই বিল বাতিল করবেন? স্টক ফেরত দেওয়া হবে।")) {
      return;
    }

    const products = getProducts();
    const sales = getSales();

    const invoice = sales.find(
      sale => String(sale.id) === String(invoiceId)
    );

    if (!invoice || invoice.cancelled) {
      alert("বিলটি পাওয়া যায়নি অথবা আগেই বাতিল হয়েছে।");
      return;
    }

    const oldProducts = JSON.stringify(products);
    const oldSales = JSON.stringify(sales);

    try {
      (invoice.allocations || []).forEach(allocation => {
        const product = products.find(
          p => String(p.productId) === String(allocation.productId)
        );

        if (!product) return;

        product.batches = product.batches || [];

        let batch = product.batches.find(
          b => String(b.batchId) === String(allocation.batchId)
        );

        if (batch) {
          batch.qty = number(batch.qty) + number(allocation.qty);
        } else {
          batch = {
            batchId: allocation.batchId,
            qty: number(allocation.qty),
            cost: number(allocation.cost),
            date: allocation.date || new Date().toISOString(),
            supplier: allocation.supplier || ""
          };

          product.batches.push(batch);
        }

        product.stockHistory = product.stockHistory || [];

        product.stockHistory.push({
          type: "cancel_sale",
          qty: number(allocation.qty),
          date: new Date().toISOString(),
          note: "বাতিল বিলের স্টক ফেরত"
        });
      });

      invoice.cancelled = true;
      invoice.cancelledAt = new Date().toISOString();

      saveData(PRODUCT_KEY, products);
      saveData(SALES_KEY, sales);

      renderProductOptions();
      renderSalesHistory();
      showSelectedProduct();

      alert("বিল বাতিল হয়েছে এবং স্টক ফেরত দেওয়া হয়েছে।");

    } catch (error) {
      try {
        localStorage.setItem(PRODUCT_KEY, oldProducts);
        localStorage.setItem(SALES_KEY, oldSales);
      } catch {}

      alert("বিল বাতিল করা যায়নি: " + error.message);
    }
  }

  /* =========================================
     SALES HISTORY
  ========================================= */

  function renderSalesHistory() {
    const history = $("salesHistory");
    if (!history) return;

    const sales = getSales();

    if (!sales.length) {
      history.innerHTML =
        '<p class="empty">এখনো কোনো বিক্রয় নেই।</p>';
      return;
    }

    history.innerHTML = sales.map(invoice => `
      <div class="sale-history-item" style="
        border:1px solid #d8e2ef;
        border-radius:9px;
        padding:12px;
        margin-bottom:10px;
      ">

        <strong>বিল: ${escapeHTML(invoice.id)}</strong>

        <p>${escapeHTML(invoice.date || "")}</p>

        <p>ক্রেতা:
          ${escapeHTML(invoice.customer?.name || "সাধারণ ক্রেতা")}
        </p>

        <p>মোট: ${money(invoice.total)}</p>
        <p>জমা: ${money(invoice.paid)}</p>
        <p>বাকি: ${money(invoice.due)}</p>

        <p>
          অবস্থা:
          <strong>
            ${invoice.cancelled ? "বাতিল" : "সম্পন্ন"}
          </strong>
        </p>

        ${!invoice.cancelled ? `
          <button type="button" data-cancel="${escapeHTML(invoice.id)}">
            বিল বাতিল
          </button>
        ` : ""}

      </div>
    `).join("");

    history.querySelectorAll("[data-cancel]").forEach(button => {
      button.addEventListener("click", () => {
        cancelSale(button.dataset.cancel);
      });
    });
  }

  /* =========================================
     TABS
  ========================================= */

  function setupTabs() {
    const storageTab = $("storageSaleTab");
    const deliveryTab = $("deliveryTab");
    const storageSection = $("storageSaleSection");
    const deliverySection = $("deliverySection");

    if (storageTab) {
      storageTab.addEventListener("click", () => {
        storageSection.hidden = false;
        deliverySection.hidden = true;
      });
    }

    if (deliveryTab) {
      deliveryTab.addEventListener("click", () => {
        storageSection.hidden = true;
        deliverySection.hidden = false;
      });
    }
  }

  /* =========================================
     EVENTS
  ========================================= */

  if (productSelect) {
    productSelect.addEventListener("change", showSelectedProduct);
  }

  if ($("addToCartBtn")) {
    $("addToCartBtn").addEventListener("click", addToCart);
  }

  if ($("confirmSaleBtn")) {
    $("confirmSaleBtn").addEventListener("click", confirmSale);
  }

  ["discountPercent", "vatPercent"].forEach(id => {
    if ($(id)) {
      $(id).addEventListener("input", updateBill);
    }
  });

  if (paymentType) {
    paymentType.addEventListener("change", updatePaymentPreview);
  }

  if (paidAmount) {
    paidAmount.addEventListener("input", updatePaymentPreview);
  }

  /* =========================================
     START
  ========================================= */

  function start() {
    if (paidAmount) paidAmount.disabled = true;

    setupTabs();
    renderProductOptions();
    renderCart();
    renderSalesHistory();
    updateBill();
  }

  start();

  /* Other modules can use these methods */
  window.CMSales = {
    getCart: () => cart.map(item => ({ ...item })),
    addProduct: productId => {
      const product = getProduct(productId);
      if (!product) return false;

      productSelect.value = productId;
      showSelectedProduct();
      return addToCart();
    },
    refresh: () => {
      renderProductOptions();
      renderCart();
      renderSalesHistory();
    }
  };

})();
