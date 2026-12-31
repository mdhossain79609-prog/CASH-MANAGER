
/* =========================================================
   CASH MANAGER - SALES SYSTEM
   Version: 2.4.0

   Main Store Only
   Core FIFO Stock Deduction
   Exact Batch Allocation Restore on Cancellation
   Discount + VAT + Payment
   Fail-Closed Sales Data Handling
   Best-Effort Rollback + Read-After-Write Verification

   IMPORTANT:
   1. All sales are from Main Store only.
   2. Reserved Store cannot be sold directly.
   3. CMStockCore is the only stock mutation authority.
   4. LocalStorage does not provide atomic transactions.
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
  let dataReady = false;
     const SALES_DRAFT_KEY = "cm_sales_draft_v1";
  const SALES_DRAFT_MAX_AGE = 24 * 60 * 60 * 1000;

  function saveDraft() {
    try {
      sessionStorage.setItem(
        SALES_DRAFT_KEY,
        JSON.stringify({
          version: 1,
          updatedAt: Date.now(),
          cart: cart
        })
      );
      return true;
    } catch (error) {
      console.warn("Sales draft সংরক্ষণ ব্যর্থ:", error);
      return false;
    }
  }

  function loadDraft() {
    try {
      const raw = sessionStorage.getItem(SALES_DRAFT_KEY);
      if (!raw) return;

      const draft = JSON.parse(raw);

      if (
        !draft ||
        draft.version !== 1 ||
        !Array.isArray(draft.cart) ||
        Date.now() - Number(draft.updatedAt) > SALES_DRAFT_MAX_AGE
      ) {
        sessionStorage.removeItem(SALES_DRAFT_KEY);
        return;
      }

      const products = readProducts();

      cart = draft.cart.filter(item => {
        const product = getProductById(products, item.productId);

        return (
          product &&
          isActive(product) &&
          Number.isFinite(Number(item.qty)) &&
          Number(item.qty) > 0 &&
          Number.isFinite(Number(item.price)) &&
          Number(item.price) >= 0
        );
      }).map(item => ({
        productId: String(item.productId),
        name: String(item.name || "নাম নেই"),
        qty: Number(item.qty),
        price: Number(item.price),
        estimatedCost: number(item.estimatedCost),
        photo: String(item.photo || "")
      }));

    } catch (error) {
      console.warn("Sales draft পড়া যায়নি:", error);
      cart = [];
    }
  }

  function clearDraft() {
    try {
      sessionStorage.removeItem(SALES_DRAFT_KEY);
    } catch (error) {
      console.warn("Sales draft পরিষ্কার করা যায়নি:", error);
    }
  }

  const $ = id => document.getElementById(id);

  const money = value =>
    "৳" + Number(value || 0).toLocaleString("en-BD", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const number = value => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };

  function showMessage(message, type = "info") {
    let el = $("salesMessage");

    if (!el) {
      el = document.createElement("div");
      el.id = "salesMessage";
      el.style.cssText =
        "padding:10px;margin:10px 0;border-radius:7px;font-size:14px;";
      const target = $("storageSaleSection") || document.body;
      target.prepend(el);
    }

    el.textContent = message;
    el.style.background =
      type === "error" ? "#ffe5e5" :
      type === "success" ? "#e4f7e9" : "#e8f1ff";

    el.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" : "#17457a";
  }

  function requireCore() {
    const core = window.CMStockCore;

    if (!core) {
      throw new Error("Stock Core লোড হয়নি।");
    }

    if (String(core.version) !== REQUIRED_CORE_VERSION) {
      throw new Error(
        "Stock Core version mismatch. Required: " +
        REQUIRED_CORE_VERSION
      );
    }

    const required = [
      "getProducts",
      "saveProducts",
      "getStock",
      "deductFIFO",
      "restoreAllocations"
    ];

    for (const method of required) {
      if (typeof core[method] !== "function") {
        throw new Error("Stock Core API অনুপস্থিত: " + method);
      }
    }

    return core;
  }

  function readProducts() {
    const raw = localStorage.getItem(PRODUCT_KEY);

    if (raw === null) return [];

    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(
        "পণ্যের তথ্য পড়া যাচ্ছে না। তথ্য ঠিক না করে বিক্রয় করবেন না।"
      );
    }

    if (!Array.isArray(data)) {
      throw new Error("পণ্যের ডেটা ফরম্যাট সঠিক নয়।");
    }

    return data;
  }

  function readSales() {
    const raw = localStorage.getItem(SALES_KEY);

    if (raw === null) return [];

    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(
        "বিক্রয় ইতিহাসের JSON নষ্ট বা অবৈধ। নতুন বিক্রয় বন্ধ রাখা হয়েছে।"
      );
    }

    if (!Array.isArray(data)) {
      throw new Error(
        "বিক্রয় ইতিহাসের ডেটা ফরম্যাট সঠিক নয়।"
      );
    }

    return data;
  }

  function saveSales(sales) {
    if (!Array.isArray(sales)) {
      throw new Error("বিক্রয় তালিকা সঠিক নয়।");
    }

    const serialized = JSON.stringify(sales);
    localStorage.setItem(SALES_KEY, serialized);

    const saved = JSON.parse(localStorage.getItem(SALES_KEY));

    if (!Array.isArray(saved)) {
      throw new Error("বিক্রয় তথ্য সংরক্ষণ যাচাই করা যায়নি।");
    }

    if (saved.length !== sales.length) {
      throw new Error("বিক্রয় তথ্য সংরক্ষণ সম্পূর্ণ হয়নি।");
    }
  }

  function isActive(product) {
    return product && product.isActive !== false;
  }

  function getProductById(products, productId) {
    return products.find(p =>
      String(p.productId || p.id || "") === String(productId)
    );
  }

  function getMainStock(product) {
    const core = requireCore();
    return number(core.getStock(product, MAIN_STORE));
  }

  function getSalePrice(product) {
    return number(product.salePrice);
  }

  function getPurchaseCost(product) {
    const core = requireCore();
    return number(core.getAverageCost(product, MAIN_STORE));
  }

  function formatProductInfo(product) {
    const stock = getMainStock(product);

    return [
      product.name || "নাম নেই",
      "প্রধান স্টকে: " + stock,
      "বিক্রয় মূল্য: " + money(getSalePrice(product))
    ].join(" | ");
  }

  function getProductsForSale() {
    const products = readProducts();

    return products.filter(product => {
      if (!isActive(product)) return false;

      try {
        return getMainStock(product) > 0;
      } catch {
        return false;
      }
    });
  }

  function renderProductOptions() {
    const select = $("productSelect");
    if (!select) return;

    let products;

    try {
      products = getProductsForSale();
    } catch (error) {
      showMessage(error.message, "error");
      select.innerHTML =
        '<option value="">পণ্যের তথ্য পাওয়া যায়নি</option>';
      return;
    }

    select.innerHTML =
      '<option value="">পণ্য নির্বাচন করুন</option>';

    products.forEach(product => {
      const option = document.createElement("option");
      option.value = product.productId || product.id;
      option.textContent =
        (product.name || "নাম নেই") +
        " — স্টক: " + getMainStock(product) +
        " — " + money(getSalePrice(product));

      select.appendChild(option);
    });

    updateSelectedProductInfo();
  }

  function updateSelectedProductInfo() {
    const select = $("productSelect");
    const info = $("selectedProductInfo");

    if (!select || !info) return;

    if (!select.value) {
      info.textContent = "";
      return;
    }

    try {
      const products = readProducts();
      const product = getProductById(products, select.value);

      if (!product || !isActive(product)) {
        info.textContent = "পণ্যটি সক্রিয় নয় বা পাওয়া যায়নি।";
        return;
      }

      info.textContent = formatProductInfo(product);

      const priceInput = $("salePrice");
      if (priceInput) {
        priceInput.value = getSalePrice(product);
      }
    } catch (error) {
      info.textContent = error.message;
    }
  }

  function getCartTotals() {
    const subtotal = cart.reduce(
      (sum, item) => sum + item.qty * item.price,
      0
    );

    const discountPercent = Math.max(
      0,
      Math.min(100, number($("discountPercent")?.value))
    );

    const discount = subtotal * discountPercent / 100;
    const afterDiscount = Math.max(0, subtotal - discount);

    const vatPercent = Math.max(
      0,
      number($("vatPercent")?.value)
    );

    const vat = afterDiscount * vatPercent / 100;
    const total = afterDiscount + vat;

    const estimatedCost = cart.reduce(
      (sum, item) => sum + item.qty * item.estimatedCost,
      0
    );

    const profit = afterDiscount - estimatedCost;

    return {
      subtotal,
      discountPercent,
      discount,
      vatPercent,
      vat,
      total,
      estimatedCost,
      profit
    };
  }

  function renderCart() {
    const list = $("cartList");
    if (!list) return;

    list.innerHTML = "";

    if (!cart.length) {
      list.textContent = "কার্টে কোনো পণ্য নেই।";
    } else {
      cart.forEach((item, index) => {
        const row = document.createElement("div");
        row.className = "cart-item";
        row.style.cssText =
          "display:flex;gap:8px;align-items:center;" +
          "justify-content:space-between;padding:8px 0;" +
          "border-bottom:1px solid #ddd;";

        const details = document.createElement("div");
        details.style.flex = "1";

        const name = document.createElement("strong");
        name.textContent = item.name;

        const sub = document.createElement("div");
        sub.textContent =
          "পরিমাণ: " + item.qty +
          " × " + money(item.price) +
          " = " + money(item.qty * item.price);

        details.append(name, sub);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "বাদ দিন";
                remove.addEventListener("click", () => {
          removeCartProduct(item.productId);
        });

        row.append(details, remove);
        list.appendChild(row);
      });
    }

    updateTotals();
  }

  function updateTotals() {
    const totals = getCartTotals();

    if ($("subTotalPreview")) {
      $("subTotalPreview").textContent = money(totals.subtotal);
    }

    if ($("discountAmountPreview")) {
      $("discountAmountPreview").textContent =
        money(totals.discount);
    }

    if ($("vatAmountPreview")) {
      $("vatAmountPreview").textContent = money(totals.vat);
    }

    if ($("grandTotal")) {
      $("grandTotal").textContent = money(totals.total);
    }

    if ($("profitPreview")) {
      $("profitPreview").textContent = money(totals.profit);
    }

    updatePaymentPreview(totals.total);
  }

  function updatePaymentPreview(total) {
    const type = $("paymentType")?.value || "cash";
    const paidInput = $("paidAmount");

    let paid = total;

    if (type === "due") {
      paid = 0;
      if (paidInput) paidInput.value = "0";
    } else if (type === "partial") {
      paid = Math.max(0, number(paidInput?.value));
    } else {
      if (paidInput) paidInput.value = total.toFixed(2);
    }

    paid = Math.min(total, paid);
    const due = Math.max(0, total - paid);

    if ($("paidPreview")) {
      $("paidPreview").textContent = money(paid);
    }

    if ($("duePreview")) {
      $("duePreview").textContent = money(due);
    }

    const paidPercent = total > 0 ? paid / total * 100 : 0;
    const duePercent = total > 0 ? due / total * 100 : 0;

    if ($("paidPercent")) {
      $("paidPercent").textContent = paidPercent.toFixed(1) + "%";
    }

    if ($("duePercent")) {
      $("duePercent").textContent = duePercent.toFixed(1) + "%";
    }
  }

    function addProductToCart(productId, qty = 1, priceOverride) {
    if (!dataReady || saleProcessing) return false;

    productId = String(productId || "");
    qty = Number(qty);

    if (!productId) {
      showMessage("পণ্য নির্বাচন করুন।", "error");
      return false;
    }

    if (!Number.isFinite(qty) || qty <= 0) {
      showMessage("সঠিক পরিমাণ দিন।", "error");
      return false;
    }

    try {
      const products = readProducts();
      const product = getProductById(products, productId);

      if (!product || !isActive(product)) {
        throw new Error("পণ্যটি পাওয়া যায়নি বা নিষ্ক্রিয়।");
      }

      const price = priceOverride === undefined
        ? getSalePrice(product)
        : Number(priceOverride);

      if (!Number.isFinite(price) || price < 0) {
        throw new Error("বিক্রয় মূল্য সঠিক নয়।");
      }

      const stock = getMainStock(product);

      const existing = cart.find(
        item => item.productId === productId
      );

      const alreadyInCart = existing ? existing.qty : 0;

      if (alreadyInCart + qty > stock) {
        throw new Error(
          "প্রধান স্টকে পর্যাপ্ত পণ্য নেই। বর্তমান স্টক: " + stock
        );
      }

      if (existing) {
        existing.qty += qty;
        existing.price = price;
        existing.estimatedCost = getPurchaseCost(product);
      } else {
        cart.push({
          productId,
          name: product.name || "নাম নেই",
          qty,
          price,
          estimatedCost: getPurchaseCost(product),
          photo: product.photo || ""
        });
      }

      saveDraft();
      renderCart();

      showMessage("পণ্য ভাউচারে যোগ হয়েছে।", "success");
      return true;

    } catch (error) {
      showMessage(error.message, "error");
      return false;
    }
  }

  function addToCart() {
    const productId = $("productSelect")?.value;
    const qty = number($("saleQty")?.value);
    const price = number($("salePrice")?.value);

    const added = addProductToCart(productId, qty, price);

    if (added && $("saleQty")) {
      $("saleQty").value = "1";
    }
  }

  function updateCartItem(productId, qty, price) {
    if (!dataReady || saleProcessing) return false;

    productId = String(productId || "");
    qty = Number(qty);
    price = Number(price);

    if (
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      showMessage("পরিমাণ অথবা বিক্রয় মূল্য সঠিক নয়।", "error");
      return false;
    }

    try {
      const products = readProducts();
      const product = getProductById(products, productId);
      const item = cart.find(x => x.productId === productId);

      if (!product || !item || !isActive(product)) {
        throw new Error("ভাউচারের পণ্যটি পাওয়া যায়নি।");
      }

      const stock = getMainStock(product);

      if (qty > stock) {
        throw new Error(
          "প্রধান স্টকে পর্যাপ্ত পণ্য নেই। বর্তমান স্টক: " + stock
        );
      }

      item.qty = qty;
      item.price = price;

      saveDraft();
      renderCart();

      return true;

    } catch (error) {
      showMessage(error.message, "error");
      return false;
    }
  }

  function removeCartProduct(productId) {
    if (saleProcessing) return false;

    const index = cart.findIndex(
      item => item.productId === String(productId)
    );

    if (index < 0) return false;

    cart.splice(index, 1);

    saveDraft();
    renderCart();

    return true;
  }

  function createInvoiceId() {
    return "SALE-" +
      Date.now() + "-" +
      Math.random().toString(36).slice(2, 8).toUpperCase();
  }

  function getPayment(total) {
    const type = $("paymentType")?.value || "cash";
    let paid;

    if (type === "due") {
      paid = 0;
    } else if (type === "partial") {
      paid = number($("paidAmount")?.value);

      if (paid < 0 || paid > total) {
        throw new Error("জমার টাকা মোট বিলের মধ্যে হতে হবে।");
      }
    } else {
      paid = total;
    }

    return {
      type,
      paid,
      due: Math.max(0, total - paid)
    };
  }

  function deductStock(products, items, invoiceId) {
    const core = requireCore();
    const allocations = [];

    for (const item of items) {
      const product = getProductById(products, item.productId);

      if (!product || !isActive(product)) {
        throw new Error("বিক্রয়ের পণ্য পাওয়া যায়নি: " + item.name);
      }

      const available = getMainStock(product);

      if (available < item.qty) {
        throw new Error(
          item.name + " এর প্রধান স্টকে পর্যাপ্ত পণ্য নেই।"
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
          "FIFO স্টক কর্তন ব্যর্থ হয়েছে: " + item.name
        );
      }

      const allocatedQty = result.reduce(
        (sum, allocation) => sum + number(allocation.qty),
        0
      );

            if (Math.abs(allocatedQty - item.qty) > 0.000001) {
        throw new Error(
          "FIFO allocation পরিমাণ মিলছে না: " + item.name
        );
      }

      result.forEach(allocation => {
        allocations.push({
          ...allocation,
          productId: item.productId,
          store: MAIN_STORE
        });
      });
    }

    return allocations;
  }

  function confirmSale() {
    if (!dataReady || saleProcessing) return;

    if (!cart.length) {
      showMessage("কার্টে কোনো পণ্য নেই।", "error");
      return;
    }

    saleProcessing = true;

    let oldProductsRaw = null;
    let oldSalesRaw = null;

    try {
      const core = requireCore();

      oldProductsRaw = localStorage.getItem(PRODUCT_KEY);
      oldSalesRaw = localStorage.getItem(SALES_KEY);

      const products = readProducts();
      const sales = readSales();

      const totals = getCartTotals();
      const payment = getPayment(totals.total);

      if (totals.total < 0) {
        throw new Error("বিলের মোট পরিমাণ সঠিক নয়।");
      }

      const invoiceId = createInvoiceId();

      const items = cart.map(item => ({
        productId: item.productId,
        name: item.name,
        qty: item.qty,
        price: item.price,
        lineTotal: item.qty * item.price,
        estimatedCost: item.estimatedCost,
        photo: item.photo || ""
      }));

      const allocations = deductStock(
        products,
        items,
        invoiceId
      );

      const invoice = {
        id: invoiceId,
        invoiceId,
        store: MAIN_STORE,
        storeName: "প্রধান স্টোর",

        date: new Date().toLocaleString("bn-BD"),
        createdAt: new Date().toISOString(),

        customerName: $("customerName")?.value.trim() || "",
        customerPhone: $("customerPhone")?.value.trim() || "",

        items,
        allocations,

        subtotal: totals.subtotal,
        discountPercent: totals.discountPercent,
        discount: totals.discount,
        vatPercent: totals.vatPercent,
        vat: totals.vat,
        total: totals.total,

        paymentType: payment.type,
        paid: payment.paid,
        due: payment.due,

        estimatedCost: totals.estimatedCost,
        profit: totals.profit,

        note: $("saleNote")?.value.trim() || "",
        status: "completed"
      };

      core.saveProducts(products);

      const verifiedProducts = readProducts();

      for (const item of items) {
        const before = getProductById(products, item.productId);
        const after = getProductById(
          verifiedProducts,
          item.productId
        );

        if (!before || !after) {
          throw new Error("সংরক্ষিত পণ্যের তথ্য যাচাই ব্যর্থ।");
        }

        const expected = getMainStock(before);
        const actual = getMainStock(after);

        if (expected !== actual) {
          throw new Error(
            "স্টক সংরক্ষণ যাচাই ব্যর্থ: " + item.name
          );
        }
      }

      sales.push(invoice);
      saveSales(sales);

      const verifiedSales = readSales();

      if (!verifiedSales.some(s => s.id === invoiceId)) {
        throw new Error("ইনভয়েস সংরক্ষণ যাচাই ব্যর্থ।");
      }

            cart = [];
      clearDraft();
      renderCart();
      renderProductOptions();
      renderSalesHistory();

      showMessage(
        "বিক্রয় সফলভাবে সংরক্ষিত হয়েছে। ইনভয়েস: " + invoiceId,
        "success"
      );

    } catch (error) {
      let rollbackOK = true;

      try {
        if (oldProductsRaw === null) {
          localStorage.removeItem(PRODUCT_KEY);
        } else {
          localStorage.setItem(PRODUCT_KEY, oldProductsRaw);
        }

        if (oldSalesRaw === null) {
          localStorage.removeItem(SALES_KEY);
        } else {
          localStorage.setItem(SALES_KEY, oldSalesRaw);
        }
      } catch {
        rollbackOK = false;
      }

      showMessage(
        error.message +
        (rollbackOK
          ? " আগের LocalStorage তথ্য পুনঃস্থাপনের চেষ্টা করা হয়েছে।"
          : " সতর্কতা: তথ্য পুনঃস্থাপন নিশ্চিত করা যায়নি। পুনরায় বিক্রয় করবেন না; আগে তথ্য পরীক্ষা করুন।"),
        "error"
      );

    } finally {
      saleProcessing = false;
    }
  }

  function cancelSale(invoiceId) {
    if (cancelProcessing || !invoiceId) return;

    if (!confirm(
      "এই বিক্রয় বাতিল করবেন? স্টক মূল ব্যাচে ফেরত দেওয়ার চেষ্টা করা হবে।"
    )) return;

    cancelProcessing = true;

    let oldProductsRaw = null;
    let oldSalesRaw = null;

    try {
      const core = requireCore();

      oldProductsRaw = localStorage.getItem(PRODUCT_KEY);
      oldSalesRaw = localStorage.getItem(SALES_KEY);

      const products = readProducts();
      const sales = readSales();

      const invoice = sales.find(
        s => String(s.id) === String(invoiceId)
      );

      if (!invoice) {
        throw new Error("ইনভয়েস পাওয়া যায়নি।");
      }

      if (invoice.status === "cancelled") {
        throw new Error("এই বিক্রয় আগেই বাতিল করা হয়েছে।");
      }

      if (invoice.store && invoice.store !== MAIN_STORE) {
        throw new Error(
          "এই ইনভয়েস প্রধান স্টোরের নয়; স্বয়ংক্রিয়ভাবে বাতিল করা যাবে না।"
        );
      }

      if (!Array.isArray(invoice.allocations) ||
          invoice.allocations.length === 0) {
        throw new Error(
          "এই ইনভয়েসে নির্ভরযোগ্য FIFO allocation নেই। স্বয়ংক্রিয়ভাবে স্টক ফেরত দেওয়া নিরাপদ নয়।"
        );
      }

      const grouped = new Map();

      invoice.allocations.forEach(allocation => {
        const store = allocation.store || MAIN_STORE;

        if (store !== MAIN_STORE) {
          throw new Error(
            "ইনভয়েসে প্রধান স্টরের বাইরের allocation পাওয়া গেছে।"
          );
        }

        if (!allocation.productId) {
          throw new Error("Allocation-এ Product ID নেই।");
        }

        if (!grouped.has(allocation.productId)) {
          grouped.set(allocation.productId, []);
        }

        grouped.get(allocation.productId).push(allocation);
      });

      for (const [productId, allocations] of grouped.entries()) {
        const product = getProductById(products, productId);

        if (!product) {
          throw new Error(
            "স্টক ফেরত দেওয়ার পণ্য পাওয়া যায়নি: " + productId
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
            "মূল ব্যাচে স্টক ফেরত দেওয়া যায়নি: " + productId
          );
        }
      }

      core.saveProducts(products);

      const verifiedProducts = readProducts();

      for (const [productId] of grouped.entries()) {
        const product = getProductById(verifiedProducts, productId);

        if (!product) {
          throw new Error(
            "স্টক ফেরত দেওয়ার পর পণ্য যাচাই ব্যর্থ।"
          );
        }
      }

      invoice.status = "cancelled";
      invoice.cancelledAt = new Date().toISOString();

      saveSales(sales);

      const verifiedSales = readSales();
      const verifiedInvoice = verifiedSales.find(
        s => String(s.id) === String(invoiceId)
      );

      if (!verifiedInvoice || verifiedInvoice.status !== "cancelled") {
        throw new Error("বাতিলের তথ্য সংরক্ষণ যাচাই ব্যর্থ।");
      }

      renderProductOptions();
      renderSalesHistory();

      showMessage(
        "বিক্রয় বাতিল হয়েছে এবং মূল ব্যাচে স্টক ফেরত দেওয়ার প্রক্রিয়া সম্পন্ন হয়েছে।",
        "success"
      );

    } catch (error) {
      let rollbackOK = true;

      try {
        if (oldProductsRaw === null) {
          localStorage.removeItem(PRODUCT_KEY);
        } else {
          localStorage.setItem(PRODUCT_KEY, oldProductsRaw);
        }

        if (oldSalesRaw === null) {
          localStorage.removeItem(SALES_KEY);
        } else {
          localStorage.setItem(SALES_KEY, oldSalesRaw);
        }
      } catch {
        rollbackOK = false;
      }

      showMessage(
        error.message +
        (rollbackOK
          ? " আগের তথ্য পুনঃস্থাপনের চেষ্টা করা হয়েছে।"
          : " সতর্কতা: পুনঃস্থাপন নিশ্চিত নয়। আবার বাতিল করার আগে তথ্য পরীক্ষা করুন।"),
        "error"
      );

    } finally {
      cancelProcessing = false;
    }
  }

  function renderSalesHistory() {
    const container = $("salesHistory");
    if (!container) return;

    let sales;

    try {
      sales = readSales();
    } catch (error) {
      container.textContent = error.message;
      showMessage(error.message, "error");
      return;
    }

    container.innerHTML = "";

    if (!sales.length) {
      container.textContent = "এখনো কোনো বিক্রয় নেই।";
      return;
    }

    [...sales].reverse().forEach(invoice => {
      const card = document.createElement("div");
      card.className = "sales-history-item";
      card.style.cssText =
        "padding:10px;margin:8px 0;border:1px solid #ddd;" +
        "border-radius:8px;";

      const heading = document.createElement("strong");
      heading.textContent =
        (invoice.invoiceId || invoice.id || "ইনভয়েস") +
        " — " + (invoice.date || "");

      const details = document.createElement("div");
      details.textContent =
        "মোট: " + money(invoice.total) +
        " | জমা: " + money(invoice.paid) +
        " | বাকি: " + money(invoice.due) +
        " | স্টোর: প্রধান স্টোর";

      const status = document.createElement("div");
      status.textContent =
        invoice.status === "cancelled"
          ? "অবস্থা: বাতিল"
          : "অবস্থা: সম্পন্ন";

      card.append(heading, details, status);

      if (invoice.status !== "cancelled") {
        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.textContent = "বিক্রয় বাতিল";
        cancelButton.style.marginTop = "8px";

        cancelButton.addEventListener("click", () => {
          cancelSale(invoice.id);
        });

        card.appendChild(cancelButton);
      }

      container.appendChild(card);
    });
  }
   
  function processPendingPickerProducts() {
    const key = "cm_sales_picker_pending_v1";

    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return;

      const pending = JSON.parse(raw);

      // আগে Pending মুছে দিচ্ছি, যাতে Refresh করলে
      // একই পণ্য দ্বিতীয়বার যোগ না হয়।
      sessionStorage.removeItem(key);

      if (
        !pending ||
        pending.version !== 1 ||
        !Array.isArray(pending.ids) ||
        !Number.isFinite(Number(pending.createdAt)) ||
        Date.now() - Number(pending.createdAt) > 10 * 60 * 1000
      ) {
        showMessage(
          "পণ্য নির্বাচনের তথ্যের মেয়াদ শেষ হয়েছে। আবার নির্বাচন করুন।",
          "error"
        );
        return;
      }

      let added = 0;
      let failed = 0;

      const uniqueIds = [...new Set(
        pending.ids.map(id => String(id))
      )];

      uniqueIds.forEach(productId => {
        if (addProductToCart(productId, 1)) {
          added++;
        } else {
          failed++;
        }
      });

      if (added > 0) {
        showMessage(
          added + "টি নির্বাচিত পণ্য ভাউচারে যোগ হয়েছে।" +
          (failed ? " " + failed + "টি পণ্য যোগ করা যায়নি।" : ""),
          failed ? "info" : "success"
        );
      }

    } catch (error) {
      try {
        sessionStorage.removeItem(key);
      } catch {}

      showMessage(
        "নির্বাচিত পণ্য ভাউচারে যোগ করা যায়নি।",
        "error"
      );
    }
  }


  function refresh() {
    try {
      requireCore();
      readProducts();
      readSales();

               dataReady = true;
      loadDraft();

      processPendingPickerProducts();

      renderProductOptions();
      renderCart();
      renderSalesHistory();

    } catch (error) {
      dataReady = false;
      showMessage(error.message, "error");
    }
  }

  function bindEvents() {
    $("productSelect")?.addEventListener(
      "change",
      updateSelectedProductInfo
    );

    $("addToCartBtn")?.addEventListener(
      "click",
      addToCart
    );

    $("confirmSaleBtn")?.addEventListener(
      "click",
      confirmSale
    );

    [
      "discountPercent",
      "vatPercent",
      "paidAmount",
      "paymentType"
    ].forEach(id => {
      $(id)?.addEventListener("input", updateTotals);
      $(id)?.addEventListener("change", updateTotals);
    });
  }

    window.CMSales = {
    getCart() {
      return cart.map(item => ({ ...item }));
    },

    getProducts() {
      try {
        return getProductsForSale().map(product => ({
          productId: String(product.productId || product.id),
          name: product.name || "নাম নেই",
          category: product.category || "অন্যান্য",
          photo: product.photo || "",
          salePrice: getSalePrice(product),
          stock: getMainStock(product)
        }));
      } catch (error) {
        showMessage(error.message, "error");
        return [];
      }
    },

    addProduct(productId, qty = 1, price) {
      return addProductToCart(productId, qty, price);
    },

    addProducts(productIds) {
      if (!Array.isArray(productIds)) return false;

      let success = true;

      productIds.forEach(productId => {
        if (!addProductToCart(productId, 1)) {
          success = false;
        }
      });

      return success;
    },

    updateItem(productId, qty, price) {
      return updateCartItem(productId, qty, price);
    },

    removeProduct(productId) {
      return removeCartProduct(productId);
    },

    getTotals() {
      return { ...getCartTotals() };
    },

    refresh,

    getStore() {
      return MAIN_STORE;
    }
  };

  function init() {
    bindEvents();
    refresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }

})();
