
/* =========================================================
   CASH MANAGER - SALES SYSTEM
   Version: 2.3.0
   Stock Source: MAIN STORE ONLY
   Stock Authority: CMStockCore 1.4.1
   FIFO + Discount + VAT + Payment + Cancellation
========================================================= */

(() => {
  "use strict";

  const PRODUCT_KEY = "cm_products";
  const SALES_KEY = "cm_sales";
  const MAIN_STORE = "main";
  const REQUIRED_CORE_VERSION = "1.4.1";

  let cart = [];
  let saleProcessing = false;
  let cancelProcessing = false;

  const $ = id => document.getElementById(id);

  const productSelect = $("productSelect");
  const selectedProductInfo = $("selectedProductInfo");
  const saleQty = $("saleQty");
  const salePrice = $("salePrice");
  const cartList = $("cartList");
  const grandTotal = $("grandTotal");
  const paymentType = $("paymentType");
  const paidAmount = $("paidAmount");

  /* =========================================================
     CORE VALIDATION
  ========================================================= */

  function requireCore() {
    const core = window.CMStockCore;

    if (!core) {
      throw new Error(
        "CMStockCore পাওয়া যায়নি। sales.html-এ stock-core.js আগে লোড করুন।"
      );
    }

    if (String(core.version) !== REQUIRED_CORE_VERSION) {
      throw new Error(
        "Stock Core version মিলছে না। প্রয়োজন: " +
        REQUIRED_CORE_VERSION
      );
    }

    const requiredMethods = [
      "getProducts",
      "saveProducts",
      "getStock",
      "deductFIFO",
      "restoreAllocations"
    ];

    for (const method of requiredMethods) {
      if (typeof core[method] !== "function") {
        throw new Error(
          "Stock Core-এর প্রয়োজনীয় ফাংশন পাওয়া যায়নি: " + method
        );
      }
    }

    return core;
  }

  /* =========================================================
     DATA HELPERS
  ========================================================= */

  function readData(key, fallback = []) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function saveSales(sales) {
    localStorage.setItem(SALES_KEY, JSON.stringify(sales));

    const saved = readData(SALES_KEY, null);

    if (!saved || saved.length !== sales.length) {
      throw new Error("বিক্রয়ের তথ্য সংরক্ষণ যাচাই করা যায়নি।");
    }
  }

  function getProducts() {
    return requireCore().getProducts();
  }

  function saveProducts(products) {
    requireCore().saveProducts(products);

    const saved = requireCore().getProducts();

    if (!Array.isArray(saved)) {
      throw new Error("পণ্যের তথ্য সংরক্ষণ যাচাই করা যায়নি।");
    }

    if (saved.length !== products.length) {
      throw new Error("সংরক্ষিত পণ্যের সংখ্যা মিলছে না।");
    }

    return saved;
  }

  function getSales() {
    return readData(SALES_KEY);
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

  function cloneData(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function getProduct(id) {
    return getProducts().find(
      product => String(product.productId) === String(id)
    );
  }

  /* =========================================================
     MAIN STORE STOCK ONLY
  ========================================================= */

  function getStock(product) {
    if (!product) return 0;

    return number(
      requireCore().getStock(product, MAIN_STORE)
    );
  }

  function isActiveProduct(product) {
    return product && product.isActive !== false;
  }

  function getCartQty(productId) {
    return cart
      .filter(item => String(item.productId) === String(productId))
      .reduce((sum, item) => sum + number(item.qty), 0);
  }

  /* =========================================================
     PRODUCT SELECT
  ========================================================= */

  function renderProductOptions() {
    if (!productSelect) return;

    try {
      const products = getProducts();

      productSelect.innerHTML =
        '<option value="">পণ্য নির্বাচন করুন</option>';

      products.forEach(product => {
        if (!isActiveProduct(product)) return;

        const stock = getStock(product);

        if (stock <= 0) return;

        const option = document.createElement("option");

        option.value = product.productId;
        option.textContent =
          `${product.name} — প্রধান স্টোর: ${stock}`;

        productSelect.appendChild(option);
      });

    } catch (error) {
      productSelect.innerHTML =
        '<option value="">স্টক তথ্য পাওয়া যায়নি</option>';

      console.error("Sales product loading error:", error);
    }
  }

  function showSelectedProduct() {
    if (!selectedProductInfo || !productSelect) return;

    try {
      const product = getProduct(productSelect.value);

      if (!product || !isActiveProduct(product)) {
        selectedProductInfo.textContent =
          "পণ্য নির্বাচন করলে বিস্তারিত দেখা যাবে।";
        return;
      }

      const stock = getStock(product);
      const cartQty = getCartQty(product.productId);
      const remaining = Math.max(0, stock - cartQty);

      selectedProductInfo.innerHTML = `
        <strong>${escapeHTML(product.name)}</strong>
        <p>স্টোর: প্রধান স্টোর</p>
        <p>প্রধান স্টোরের মোট স্টক: ${stock}</p>
        <p>কার্টে যোগ হয়েছে: ${cartQty}</p>
        <p>বিক্রয়ের জন্য অবশিষ্ট: ${remaining}</p>
      `;

      if (salePrice) {
        salePrice.value = number(product.salePrice);
      }

    } catch (error) {
      selectedProductInfo.textContent = error.message;
    }
  }

  /* =========================================================
     ADD PRODUCT TO CART
  ========================================================= */

  function addToCart() {
    try {
      const product = getProduct(productSelect?.value);

      if (!product || !isActiveProduct(product)) {
        alert("সক্রিয় পণ্য নির্বাচন করুন।");
        return false;
      }

      const qty = number(saleQty?.value);
      const price = number(salePrice?.value);

      if (!Number.isFinite(qty) || qty <= 0) {
        alert("সঠিক বিক্রয় পরিমাণ লিখুন।");
        return false;
      }

      if (!Number.isFinite(price) || price < 0) {
        alert("সঠিক বিক্রয় মূল্য লিখুন।");
        return false;
      }

      const currentStock = getStock(product);
      const alreadyAdded = getCartQty(product.productId);

      if (qty + alreadyAdded > currentStock) {
        alert(
          "প্রধান স্টোরে পর্যাপ্ত স্টক নেই।\n" +
          "বর্তমান স্টক: " + currentStock + "\n" +
          "কার্টে আছে: " + alreadyAdded
        );
        return false;
      }

      const existing = cart.find(
        item => String(item.productId) === String(product.productId)
      );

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

      return true;

    } catch (error) {
      alert("কার্টে পণ্য যোগ করা যায়নি: " + error.message);
      return false;
    }
  }

  /* =========================================================
     CART CONTROLS
  ========================================================= */

  function changeCartQty(index, change) {
    const item = cart[index];
    if (!item) return;

    try {
      const product = getProduct(item.productId);

      if (!product || !isActiveProduct(product)) {
        alert("পণ্যটি বর্তমানে সক্রিয় নয়।");
        return;
      }

      const nextQty = item.qty + change;

      if (nextQty <= 0) {
        removeCartItem(index);
        return;
      }

      const otherQty = cart
        .filter((row, i) =>
          i !== index &&
          String(row.productId) === String(item.productId)
        )
        .reduce((sum, row) => sum + number(row.qty), 0);

      if (nextQty + otherQty > getStock(product)) {
        alert("প্রধান স্টোরে পর্যাপ্ত স্টক নেই।");
        return;
      }

      item.qty = nextQty;

      renderCart();
      showSelectedProduct();

    } catch (error) {
      alert(error.message);
    }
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

        <p>স্টোর: প্রধান স্টোর</p>

        <p>দর: ${money(item.price)}</p>

        <p>
          পরিমাণ:
          <button type="button" data-minus="${index}">−</button>
          <strong>${item.qty}</strong>
          <button type="button" data-plus="${index}">+</button>
        </p>

        <p>
          মোট:
          <strong>${money(item.qty * item.price)}</strong>
        </p>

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

  /* =========================================================
     BILL CALCULATION
  ========================================================= */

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

    if (paymentType?.value === "cash") {
      paid = bill.total;
    } else if (paymentType?.value === "partial") {
      paid = number(paidAmount?.value);
    }

    paid = Math.min(bill.total, Math.max(0, paid));

    const due = Math.max(0, bill.total - paid);

    return {
      paid,
      due,
      paidPercent: bill.total > 0
        ? paid / bill.total * 100
        : 0,
      duePercent: bill.total > 0
        ? due / bill.total * 100
        : 0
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

    let payment = getPayment();

    if (paymentType.value === "cash") {
      paidAmount.value = payment.paid.toFixed(2);
      paidAmount.disabled = true;

    } else if (paymentType.value === "due") {
      paidAmount.value = "0";
      paidAmount.disabled = true;

    } else {
      paidAmount.disabled = false;
    }

    payment = getPayment();

    if ($("paidPreview")) {
      $("paidPreview").textContent = money(payment.paid);
    }

    if ($("duePreview")) {
      $("duePreview").textContent = money(payment.due);
    }

    if ($("paidPercentPreview")) {
      $("paidPercentPreview").textContent =
        payment.paidPercent.toFixed(2) + "%";
    }

    if ($("duePercentPreview")) {
      $("duePercentPreview").textContent =
        payment.duePercent.toFixed(2) + "%";
    }
  }

  /* =========================================================
     FIFO DEDUCTION - MAIN STORE ONLY
     No direct batch mutation is allowed here.
  ========================================================= */

  function deductStock(products, items, invoiceId) {
    const core = requireCore();
    const allocations = [];

    for (const item of items) {
      const product = products.find(
        row => String(row.productId) === String(item.productId)
      );

      if (!product || !isActiveProduct(product)) {
        throw new Error("সক্রিয় পণ্য পাওয়া যায়নি: " + item.name);
      }

      const available = core.getStock(product, MAIN_STORE);

      if (number(available) < number(item.qty)) {
        throw new Error(
          "প্রধান স্টোরে পর্যাপ্ত স্টক নেই: " + item.name
        );
      }

      const result = core.deductFIFO(
        product,
        MAIN_STORE,
        item.qty,
        "SALE:" + invoiceId
      );

      if (!Array.isArray(result)) {
        throw new Error(
          "FIFO স্টক কর্তন সম্পন্ন হয়েছে কি না যাচাই করা যায়নি: " +
          item.name
        );
      }

      result.forEach(allocation => {
        allocations.push({
          ...allocation,
          productId: product.productId,
          store: MAIN_STORE
        });
      });
    }

    return allocations;
  }

  /* =========================================================
     PROFIT CALCULATION
  ========================================================= */

  function calculateProfit(items, allocations, discount) {
    const revenue = items.reduce(
      (sum, item) => sum + item.qty * item.price,
      0
    );

    const cost = allocations.reduce(
      (sum, allocation) =>
        sum + number(allocation.qty) * number(allocation.cost),
      0
    );

    return revenue - number(discount) - cost;
  }

  /* =========================================================
     CONFIRM SALE
  ========================================================= */

  function confirmSale() {
    if (saleProcessing) return;

    if (!cart.length) {
      alert("কার্টে কোনো পণ্য নেই।");
      return;
    }

    let bill;
    let payment;

    try {
      requireCore();

      bill = getBill();
      payment = getPayment();

      if (bill.total <= 0) {
        alert("বিলের মোট মূল্য সঠিক নয়।");
        return;
      }

      if (payment.paid > bill.total || payment.paid < 0) {
        alert("পেমেন্টের পরিমাণ সঠিক নয়।");
        return;
      }

      if (
        paymentType.value === "partial" &&
        payment.paid >= bill.total
      ) {
        alert(
          "সম্পূর্ণ টাকা জমা হলে নগদ পেমেন্ট নির্বাচন করুন।"
        );
        return;
      }

      /* Recheck every product before confirmation. */
      for (const item of cart) {
        const product = getProduct(item.productId);

        if (!product || !isActiveProduct(product)) {
          throw new Error("পণ্যটি সক্রিয় নয়: " + item.name);
        }

        if (getStock(product) < item.qty) {
          throw new Error(
            "প্রধান স্টোরে পর্যাপ্ত স্টক নেই: " + item.name
          );
        }
      }

    } catch (error) {
      alert("বিক্রয় যাচাই করা যায়নি: " + error.message);
      return;
    }

    if (!confirm(
      "বিল তৈরি করবেন?\n\n" +
      "স্টোর: প্রধান স্টোর\n" +
      "মোট: " + money(bill.total) +
      "\nজমা: " + money(payment.paid) +
      "\nবাকি: " + money(payment.due)
    )) {
      return;
    }

    saleProcessing = true;

    const oldProducts = localStorage.getItem(PRODUCT_KEY);
    const oldSales = localStorage.getItem(SALES_KEY);

    let products;

    try {
      products = getProducts();

      const invoiceId =
        "INV-" + Date.now() + "-" +
        Math.random().toString(36).slice(2, 7);

      const allocations = deductStock(
        products,
        cart,
        invoiceId
      );

      const profit = calculateProfit(
        cart,
        allocations,
        bill.discount
      );

      const invoice = {
        id: invoiceId,
        store: MAIN_STORE,
        storeName: "প্রধান স্টোর",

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

      const sales = getSales();
      sales.unshift(invoice);

      /* Save stock first, then invoice. */
      saveProducts(products);
      saveSales(sales);

      /* Read-after-write verification. */
      const savedSales = getSales();

      const savedInvoice = savedSales.find(
        row => String(row.id) === String(invoice.id)
      );

      if (!savedInvoice) {
        throw new Error("বিল সংরক্ষণ যাচাই করা যায়নি।");
      }

      for (const item of invoice.items) {
        const savedProduct = getProduct(item.productId);

        if (!savedProduct) {
          throw new Error(
            "সংরক্ষিত পণ্য যাচাই করা যায়নি: " + item.name
          );
        }
      }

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
      updateBill();

      alert(
        "বিল তৈরি হয়েছে।\n" +
        "স্টোর: প্রধান স্টোর\n" +
        "বিল নম্বর: " + invoice.id
      );

    } catch (error) {
      /*
       * Best-effort rollback.
       * LocalStorage does not provide multi-key atomic transactions.
       */
      try {
        if (oldProducts === null) {
          localStorage.removeItem(PRODUCT_KEY);
        } else {
          localStorage.setItem(PRODUCT_KEY, oldProducts);
        }

        if (oldSales === null) {
          localStorage.removeItem(SALES_KEY);
        } else {
          localStorage.setItem(SALES_KEY, oldSales);
        }

      } catch (rollbackError) {
        console.error("Sales rollback error:", rollbackError);

        alert(
          "গুরুত্বপূর্ণ: সংরক্ষণে সমস্যা হয়েছে এবং " +
          "আগের তথ্য ফেরানো নিশ্চিত করা যায়নি। " +
          "একই বিক্রয় আবার করবেন না। আগে স্টক ও বিল যাচাই করুন।"
        );

        saleProcessing = false;
        return;
      }

      alert("বিল তৈরি করা যায়নি: " + error.message);

      renderProductOptions();
      renderCart();
      renderSalesHistory();

    } finally {
      saleProcessing = false;
    }
  }

  /* =========================================================
     CANCEL SALE - RESTORE ORIGINAL MAIN STORE BATCHES
  ========================================================= */

  function cancelSale(invoiceId) {
    if (cancelProcessing) return;

    if (!confirm(
      "এই বিল বাতিল করবেন?\n" +
      "স্টক মূল ব্যাচে ফেরত দেওয়া হবে।"
    )) {
      return;
    }

    cancelProcessing = true;

    const oldProducts = localStorage.getItem(PRODUCT_KEY);
    const oldSales = localStorage.getItem(SALES_KEY);

    try {
      const core = requireCore();
      const products = getProducts();
      const sales = getSales();

      const invoice = sales.find(
        sale => String(sale.id) === String(invoiceId)
      );

      if (!invoice || invoice.cancelled) {
        throw new Error(
          "বিলটি পাওয়া যায়নি অথবা আগেই বাতিল হয়েছে।"
        );
      }

      if (invoice.store && invoice.store !== MAIN_STORE) {
        throw new Error(
          "এই বিল প্রধান স্টোরের নয়। স্বয়ংক্রিয়ভাবে বাতিল করা যাবে না।"
        );
      }

      if (
        !Array.isArray(invoice.allocations) ||
        !invoice.allocations.length
      ) {
        throw new Error(
          "বিলে মূল FIFO ব্যাচের বরাদ্দ নেই। নিরাপদে স্টক ফেরত দেওয়া সম্ভব নয়।"
        );
      }

      /*
       * Old invoices without explicit store metadata are accepted
       * only when their allocations identify the main store or
       * contain no conflicting store.
       */
      const grouped = new Map();

      for (const allocation of invoice.allocations) {
        if (
          allocation.store &&
          allocation.store !== MAIN_STORE
        ) {
          throw new Error(
            "বিলে অন্য স্টোরের ব্যাচ পাওয়া গেছে।"
          );
        }

        const productId = String(allocation.productId || "");

        if (!productId) {
          throw new Error("বিলের একটি ব্যাচে Product ID নেই।");
        }

        if (
          number(allocation.qty) <= 0 ||
          !allocation.batchId
        ) {
          throw new Error("বিলের FIFO ব্যাচ তথ্য অসম্পূর্ণ।");
        }

        if (!grouped.has(productId)) {
          grouped.set(productId, []);
        }

        grouped.get(productId).push(allocation);
      }

      /*
       * Restore each product separately.
       * Restore ID is unique per invoice and product.
       */
      for (const [productId, allocations] of grouped.entries()) {
        const product = products.find(
          row => String(row.productId) === productId
        );

        if (!product) {
          throw new Error(
            "স্টক ফেরতের পণ্য পাওয়া যায়নি: " + productId
          );
        }

        const restoreId =
          "SALE-CANCEL:" + invoice.id + ":" + productId;

        const result = core.restoreAllocations(
          product,
          MAIN_STORE,
          allocations,
          "বাতিল বিক্রয়: " + invoice.id,
          restoreId
        );

        if (result === false) {
          throw new Error(
            "স্টক ফেরত দেওয়া যায়নি: " + productId
          );
        }
      }

      invoice.cancelled = true;
      invoice.cancelledAt = new Date().toISOString();
      invoice.cancellationStore = MAIN_STORE;

      saveProducts(products);
      saveSales(sales);

      /* Verify cancellation status. */
      const verifiedInvoice = getSales().find(
        row => String(row.id) === String(invoice.id)
      );

      if (!verifiedInvoice || verifiedInvoice.cancelled !== true) {
        throw new Error("বিল বাতিলের তথ্য যাচাই করা যায়নি।");
      }

      renderProductOptions();
      renderSalesHistory();
      showSelectedProduct();

      alert(
        "বিল বাতিল হয়েছে।\n" +
        "স্টক প্রধান স্টোরে ফেরত দেওয়া হয়েছে।"
      );

    } catch (error) {
      try {
        if (oldProducts === null) {
          localStorage.removeItem(PRODUCT_KEY);
        } else {
          localStorage.setItem(PRODUCT_KEY, oldProducts);
        }

        if (oldSales === null) {
          localStorage.removeItem(SALES_KEY);
        } else {
          localStorage.setItem(SALES_KEY, oldSales);
        }

      } catch (rollbackError) {
        console.error("Cancellation rollback error:", rollbackError);

        alert(
          "গুরুত্বপূর্ণ: বাতিল প্রক্রিয়ায় সমস্যা হয়েছে। " +
          "একই বিল আবার বাতিল করবেন না। আগে স্টক ও বিল যাচাই করুন।"
        );

        return;
      }

      alert("বিল বাতিল করা যায়নি: " + error.message);

    } finally {
      cancelProcessing = false;
    }
  }

  /* =========================================================
     SALES HISTORY
  ========================================================= */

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

        <p>স্টোর: প্রধান স্টোর</p>

        <p>
          ক্রেতা:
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
          <button type="button"
            data-cancel="${escapeHTML(invoice.id)}">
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

  /* =========================================================
     TABS
  ========================================================= */

  function setupTabs() {
    const storageTab = $("storageSaleTab");
    const deliveryTab = $("deliveryTab");
    const storageSection = $("storageSaleSection");
    const deliverySection = $("deliverySection");

    if (storageTab && storageSection && deliverySection) {
      storageTab.addEventListener("click", () => {
        storageSection.hidden = false;
        deliverySection.hidden = true;
      });
    }

    if (deliveryTab && storageSection && deliverySection) {
      deliveryTab.addEventListener("click", () => {
        storageSection.hidden = true;
        deliverySection.hidden = false;
      });
    }
  }

  /* =========================================================
     EVENTS
  ========================================================= */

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

  /* =========================================================
     START
  ========================================================= */

  function start() {
    if (paidAmount) {
      paidAmount.disabled = true;
    }

    setupTabs();

    try {
      requireCore();
      renderProductOptions();
    } catch (error) {
      console.error("CASH MANAGER Sales:", error);

      if (productSelect) {
        productSelect.innerHTML =
          '<option value="">স্টক Core প্রস্তুত নয়</option>';
      }
    }

    renderCart();
    renderSalesHistory();
    updateBill();
  }

  start();

  /* =========================================================
     PUBLIC API - OTHER MODULES
  ========================================================= */

  window.CMSales = {
    getCart: () => cart.map(item => ({ ...item })),

    addProduct: productId => {
      try {
        const product = getProduct(productId);

        if (!product || !isActiveProduct(product)) {
          return false;
        }

        if (!productSelect) return false;

        productSelect.value = product.productId;

        showSelectedProduct();

        return addToCart();

      } catch (error) {
        console.error("CMSales.addProduct:", error);
        return false;
      }
    },

    refresh: () => {
      renderProductOptions();
      renderCart();
      renderSalesHistory();
      showSelectedProduct();
    },

    getStore: () => MAIN_STORE
  };

})();
