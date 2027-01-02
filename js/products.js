
/* =========================================================
   CASH MANAGER - PRODUCT MANAGEMENT
   Version: 3.2.0

   Compatible with CMStockCore 1.4.1

   Main Store + Reserved Store
   Core Controlled Stock Operations
   FIFO Stock Reduction
   Verified Batch Addition
   Verified Stock Adjustment
   Batch History
   Product Details
   Product Editing
   Product Deactivation / Reactivation

   IMPORTANT:
   - No automatic legacy migration.
   - No direct batch quantity mutation.
   - No permanent product deletion.
   - Best-effort rollback only.
   - LocalStorage is not a production database.
========================================================= */

(() => {
  "use strict";

  const CORE_VERSION = "1.4.1";
  const PRODUCT_KEY = "cm_products";
  // Separate persistent sales catalog membership.
  // This does not modify product or stock records.
  const SALES_CATALOG_KEY = "cm_sales_catalog_ids_v1";
  const STORES = {
    main: "প্রধান স্টোর",
    reserved: "সংরক্ষিত স্টোর"
  };

  let products = [];
  let searchText = "";
  let busy = false;

  const $ = id => document.getElementById(id);

  const money = value =>
    "৳" + Number(value || 0).toLocaleString("en-BD", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const qty = value =>
    Number(value || 0).toLocaleString("en-BD");

  function getCore() {
    const core = window.CMStockCore;

    if (!core) {
      throw new Error("Stock Core লোড হয়নি।");
    }

    if (String(core.version) !== CORE_VERSION) {
      throw new Error(
        "Stock Core version mismatch। প্রয়োজন: " +
        CORE_VERSION
      );
    }

    const methods = [
      "getProducts",
      "saveProducts",
      "getStock",
      "getAverageCost",
      "getStoreData",
      "addStock",
      "deductFIFO"
    ];

    methods.forEach(method => {
      if (typeof core[method] !== "function") {
        throw new Error(
          "Core API পাওয়া যায়নি: " + method
        );
      }
    });

    return core;
  }

  function showMessage(message, type = "info") {
    let el = $("productsMessage");

    if (!el) {
      el = document.createElement("div");
      el.id = "productsMessage";

      el.style.cssText =
        "padding:10px;margin:10px 0;" +
        "border-radius:7px;";

      $("productList")?.parentElement?.prepend(el);
    }

    if (!el) return;

    el.textContent = message;

    el.style.background =
      type === "error" ? "#ffe5e5" :
      type === "success" ? "#e5f7e9" :
      "#e8f1ff";

    el.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" :
      "#17457a";
  }

  function getProductId(product) {
    return String(
      product?.productId ||
      product?.id ||
      ""
    );
  }

  function findProduct(list, productId) {
    return list.find(
      product =>
        getProductId(product) === String(productId)
    );
  }

  function readProducts() {
    const data = getCore().getProducts();

    if (!Array.isArray(data)) {
      throw new Error(
        "Core থেকে পণ্যের তথ্য সঠিকভাবে পাওয়া যায়নি।"
      );
    }

    const ids = new Set();

    for (const product of data) {
      const id = getProductId(product);

      if (!id) {
        throw new Error(
          "Product ID ছাড়া পণ্য পাওয়া গেছে।"
        );
      }

      if (ids.has(id)) {
        throw new Error(
          "একই Product ID একাধিকবার পাওয়া গেছে: " + id
        );
      }

      ids.add(id);
    }

    return data;
  }

  function saveProducts(list) {
    if (!Array.isArray(list)) {
      throw new Error("পণ্যের তালিকা সঠিক নয়।");
    }

    const expectedIds = list.map(getProductId);

    if (
      expectedIds.some(id => !id) ||
      new Set(expectedIds).size !== expectedIds.length
    ) {
      throw new Error(
        "পণ্যের Product ID অনুপস্থিত অথবা ডুপ্লিকেট।"
      );
    }

    getCore().saveProducts(list);

    const saved = readProducts();

    if (saved.length !== list.length) {
      throw new Error(
        "পণ্যের সংখ্যা সংরক্ষণ যাচাই ব্যর্থ।"
      );
    }

    const savedIds = new Set(
      saved.map(getProductId)
    );

    if (
      expectedIds.some(id => !savedIds.has(id))
    ) {
      throw new Error(
        "সংরক্ষিত Product ID যাচাই ব্যর্থ।"
      );
    }

    products = saved;
    return saved;
  }

  function getLatestProduct(productId) {
    const latest = readProducts();

    const product = findProduct(
      latest,
      productId
    );

    if (!product) {
      throw new Error(
        "সর্বশেষ সংরক্ষিত পণ্যের তথ্য পাওয়া যায়নি।"
      );
    }

    return {
      list: latest,
      product
    };
  }

  function isActive(product) {
    return product.isActive !== false;
  }
     /* =====================================================
     SALES CATALOG MEMBERSHIP
     Independent from registered products and stock.
  ===================================================== */

  function readSalesCatalogIds() {
    const raw = localStorage.getItem(SALES_CATALOG_KEY);

    if (raw === null) return [];

    let data;

    try {
      data = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        "বিক্রয় ক্যাটালগের সংরক্ষিত তথ্য পড়া যাচ্ছে না।"
      );
    }

    if (
      !Array.isArray(data) ||
      data.some(id =>
        typeof id !== "string" || !id.trim()
      )
    ) {
      throw new Error(
        "বিক্রয় ক্যাটালগের তথ্য সঠিক নয়।"
      );
    }

    return [...new Set(
      data.map(id => id.trim())
    )];
  }

  function saveSalesCatalogIds(ids) {
    if (
      !Array.isArray(ids) ||
      ids.some(id =>
        typeof id !== "string" || !id.trim()
      )
    ) {
      throw new Error(
        "বিক্রয় ক্যাটালগে Product ID সঠিক নয়।"
      );
    }

    const uniqueIds = [...new Set(
      ids.map(id => id.trim())
    )];

    localStorage.setItem(
      SALES_CATALOG_KEY,
      JSON.stringify(uniqueIds)
    );

    // Verify persisted catalog membership.
    const saved = readSalesCatalogIds();

    if (
      saved.length !== uniqueIds.length ||
      uniqueIds.some(id => !saved.includes(id))
    ) {
      throw new Error(
        "বিক্রয় ক্যাটালগ সংরক্ষণ যাচাই ব্যর্থ হয়েছে।"
      );
    }

    return saved;
  }

  function isInSalesCatalog(productId) {
    return readSalesCatalogIds().includes(
      String(productId)
    );
  }

  function toggleSalesCatalog(product) {
    if (busy) return;

    if (!isActive(product)) {
      showMessage(
        "নিষ্ক্রিয় পণ্য বিক্রয় ক্যাটালগে যোগ করা যাবে না।",
        "error"
      );
      return;
    }

    const productId = getProductId(product);

    if (!productId) {
      showMessage(
        "পণ্যের Product ID পাওয়া যায়নি।",
        "error"
      );
      return;
    }

    try {
      // Confirm that the product still exists.
      const latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error(
          "পণ্যটি বর্তমানে নিষ্ক্রিয়।"
        );
      }

      const ids = readSalesCatalogIds();

      if (ids.includes(productId)) {
        saveSalesCatalogIds(
          ids.filter(id => id !== productId)
        );

        showMessage(
          "পণ্যটি বিক্রয় ক্যাটালগ থেকে বাদ দেওয়া হয়েছে।",
          "success"
        );

      } else {
        saveSalesCatalogIds([
          ...ids,
          productId
        ]);

        showMessage(
          "পণ্যটি বিক্রয় ক্যাটালগে যুক্ত হয়েছে।",
          "success"
        );
      }

      renderProducts();

    } catch (error) {
      showMessage(error.message, "error");
    }
  }

  /*
   * Best-effort rollback.
   * This is not an atomic database transaction.
   */
  function restoreRaw(oldRaw) {
    if (oldRaw === null) {
      localStorage.removeItem(PRODUCT_KEY);
    } else {
      localStorage.setItem(PRODUCT_KEY, oldRaw);
    }
  }

  function rollbackAndRefresh(oldRaw) {
    try {
      restoreRaw(oldRaw);
    } catch (error) {
      console.error(
        "Product rollback failed:",
        error
      );
    }

    try {
      products = readProducts();
      renderProducts();
    } catch (error) {
      console.error(
        "Product refresh after rollback failed:",
        error
      );
    }
  }

  function getStoreData(product, store) {
    if (!STORES[store]) {
      throw new Error("স্টোর নির্বাচন সঠিক নয়।");
    }

    const data = getCore().getStoreData(
      product,
      store
    );

    const hasHistory =
      Array.isArray(data?.stockHistory) ||
      Array.isArray(data?.history);

    if (
      !data ||
      !Array.isArray(data.batches) ||
      !hasHistory
    ) {
      throw new Error(
        "এই পণ্যের স্টক কাঠামো প্রস্তুত নয়। " +
        "স্বয়ংক্রিয় মাইগ্রেশন করা হবে না।"
      );
    }

    return data;
  }

  function getHistory(data) {
    if (Array.isArray(data.stockHistory)) {
      return data.stockHistory;
    }

    if (Array.isArray(data.history)) {
      return data.history;
    }

    return [];
  }

  function getStock(product, store) {
    const value = Number(
      getCore().getStock(product, store)
    );

    if (!Number.isFinite(value) || value < 0) {
      throw new Error("স্টকের পরিমাণ সঠিক নয়।");
    }

    return value;
  }

  function getStoreSummary(product) {
    return [
      STORES.main + ": " +
        qty(getStock(product, "main")),

      STORES.reserved + ": " +
        qty(getStock(product, "reserved"))
    ].join(" | ");
  }

  function getTotalStock(product) {
    return (
      getStock(product, "main") +
      getStock(product, "reserved")
    );
  }

  function filteredProducts() {
    const query = searchText.toLowerCase();

    return products.filter(product => {
      if (!query) return true;

      const fields = [
        product.name,
        product.productId,
        product.category,
        product.company,
        product.brand,
        product.barcode,
        product.shopSerial,
        product.companyCode
      ];

      return fields.some(value =>
        String(value || "")
          .toLowerCase()
          .includes(query)
      );
    });
  }

  function createButton(label, handler, danger = false) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;

    button.style.cssText =
      "padding:7px 10px;margin:3px;" +
      "border-radius:6px;border:1px solid #aaa;" +
      "cursor:pointer;" +
      (
        danger
          ? "background:#ffe5e5;color:#9a0000;"
          : "background:#f3f5f8;color:#222;"
      );

    button.addEventListener("click", handler);

    return button;
  }

  function createProductCard(product) {
    const card = document.createElement("article");

    card.style.cssText =
      "border:1px solid #ddd;border-radius:9px;" +
      "padding:10px;margin:9px 0;background:#fff;";

    const top = document.createElement("div");

    top.style.cssText =
      "display:flex;gap:10px;align-items:center;";

    if (product.photo) {
      const image = document.createElement("img");

      image.src = product.photo;
      image.alt = product.name || "পণ্যের ছবি";

      image.style.cssText =
        "width:65px;height:65px;" +
        "object-fit:contain;border-radius:6px;";

      top.appendChild(image);
    }

    const info = document.createElement("div");
    info.style.flex = "1";

    const name = document.createElement("strong");
    name.textContent = product.name || "নাম নেই";

    const id = document.createElement("div");
    id.textContent =
      "Product ID: " + getProductId(product);

    const category = document.createElement("div");
    category.textContent =
      "ক্যাটাগরি: " +
      (product.category || "নির্ধারিত নয়");

    const status = document.createElement("div");
    status.textContent = isActive(product)
      ? "অবস্থা: সক্রিয়"
      : "অবস্থা: নিষ্ক্রিয়";

    info.append(name, id, category, status);

    top.appendChild(info);
    card.appendChild(top);

    const stockInfo = document.createElement("p");

    try {
      stockInfo.textContent = getStoreSummary(product);
    } catch (error) {
      stockInfo.textContent = error.message;
      stockInfo.style.color = "#a00000";
    }

    card.appendChild(stockInfo);

    const priceInfo = document.createElement("p");

    priceInfo.textContent =
      "ক্রয় মূল্য: " +
      money(product.purchasePrice) +
      " | বিক্রয় মূল্য: " +
      money(product.salePrice);

    card.appendChild(priceInfo);

    const actions = document.createElement("div");

    actions.append(
      createButton(
        "বিস্তারিত",
        () => showDetails(product)
      ),
      createButton(
        "সম্পাদনা",
        () => editProduct(product)
      )
    );

    if (isActive(product)) {

      // Sales catalog membership button.
      let salesCatalogButton;

      try {
        const added = isInSalesCatalog(
          getProductId(product)
        );

        salesCatalogButton = createButton(
          added
            ? "বিক্রয় ক্যাটালগ থেকে বাদ দিন"
            : "বিক্রয় ক্যাটালগে যোগ করুন",

          () => toggleSalesCatalog(product),

          added
        );

      } catch (error) {
        salesCatalogButton = createButton(
          "ক্যাটালগ তথ্য যাচাই হয়নি",
          () => showMessage(error.message, "error")
        );

        salesCatalogButton.disabled = true;
        salesCatalogButton.style.cursor = "not-allowed";
      }

      actions.append(
        salesCatalogButton,

        createButton(
          "স্টক যোগ",
          () => addStock(product)
        ),

        createButton(
          "স্টক সমন্বয়",
          () => adjustStock(product)
        ),

        createButton(
          "ব্যাচ ইতিহাস",
          () => showBatchHistory(product)
        ),

        createButton(
          "নিষ্ক্রিয় করুন",
          () => deactivateProduct(product),
          true
        )
      );

    } else {

      actions.append(
        createButton(
          "পুনরায় সক্রিয় করুন",
          () => reactivateProduct(product)
        )
      );

    }
    card.appendChild(actions);

    return card;
  }

  function renderProducts() {
    const list = $("productList");

    if (!list) return;

    list.innerHTML = "";

    const visible = filteredProducts();

    if ($("totalProducts")) {
      $("totalProducts").textContent =
        String(products.length);
    }

    if ($("emptyMessage")) {
      $("emptyMessage").style.display =
        visible.length ? "none" : "block";

      $("emptyMessage").textContent =
        products.length
          ? "আপনার অনুসন্ধানের সঙ্গে মেলে এমন পণ্য নেই।"
          : "এখনো কোনো পণ্য নিবন্ধন করা হয়নি।";
    }

    visible.forEach(product => {
      list.appendChild(createProductCard(product));
    });
  }

  function showDetails(product) {
    const lines = [
      "পণ্যের নাম: " + (product.name || ""),
      "Product ID: " + getProductId(product),
      "ক্যাটাগরি: " + (product.category || ""),
      "ইউনিট: " + (product.unit || ""),
      "কোম্পানি: " + (product.company || ""),
      "ব্র্যান্ড: " + (product.brand || ""),
      "ওজন/প্যাক: " + (product.weight || ""),
      "দোকানের সিরিয়াল: " + (product.shopSerial || ""),
      "কোম্পানি কোড: " + (product.companyCode || ""),
      "Barcode: " + (product.barcode || ""),
      "ক্রয় মূল্য: " + money(product.purchasePrice),
      "বিক্রয় মূল্য: " + money(product.salePrice),
      "বর্ণনা: " + (product.description || ""),
      "অবস্থা: " +
        (isActive(product) ? "সক্রিয়" : "নিষ্ক্রিয়")
    ];

    try {
      lines.push(
        "প্রধান স্টক: " + qty(getStock(product, "main")),
        "সংরক্ষিত স্টক: " + qty(getStock(product, "reserved")),
        "মোট স্টক: " + qty(getTotalStock(product)),
        "প্রধান স্টোরের গড় ক্রয়মূল্য: " +
          money(getCore().getAverageCost(product, "main")),
        "সংরক্ষিত স্টোরের গড় ক্রয়মূল্য: " +
          money(getCore().getAverageCost(product, "reserved"))
      );
    } catch (error) {
      lines.push("স্টক তথ্য: " + error.message);
    }

    alert(lines.join("\n"));
  }

  function editProduct(product) {
    if (busy) return;

    const productId = getProductId(product);

    let latest;

    try {
      latest = getLatestProduct(productId);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    if (!isActive(latest.product)) {
      showMessage(
        "নিষ্ক্রিয় পণ্য সম্পাদনা করার আগে পুনরায় সক্রিয় করুন।",
        "error"
      );
      return;
    }

    const current = latest.product;

    const fields = [
      ["name", "পণ্যের নাম"],
      ["category", "ক্যাটাগরি"],
      ["unit", "ইউনিট"],
      ["company", "কোম্পানি"],
      ["brand", "ব্র্যান্ড"],
      ["weight", "ওজন/প্যাক"],
      ["shopSerial", "দোকানের সিরিয়াল"],
      ["companyCode", "কোম্পানি কোড"],
      ["barcode", "Barcode"],
      ["purchasePrice", "ক্রয় মূল্য"],
      ["salePrice", "বিক্রয় মূল্য"],
      ["description", "বর্ণনা"]
    ];

    const updated = { ...current };

    for (const [key, label] of fields) {
      const value = prompt(
        label + ":",
        String(current[key] ?? "")
      );

      if (value === null) return;

      if (key === "purchasePrice" || key === "salePrice") {
        const parsed = Number(value);

        if (!Number.isFinite(parsed) || parsed < 0) {
          showMessage(label + " সঠিক নয়।", "error");
          return;
        }

        updated[key] = parsed;
      } else {
        updated[key] = value.trim();
      }
    }

    if (!updated.name || !updated.category || !updated.unit) {
      showMessage(
        "পণ্যের নাম, ক্যাটাগরি ও ইউনিট আবশ্যক।",
        "error"
      );
      return;
    }

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      const latestAgain = getLatestProduct(productId);

      if (!isActive(latestAgain.product)) {
        throw new Error("পণ্যটি ইতোমধ্যে নিষ্ক্রিয় হয়েছে।");
      }

      const index = latestAgain.list.findIndex(
        item => getProductId(item) === productId
      );

      if (index < 0) {
        throw new Error("পণ্য পাওয়া যায়নি।");
      }

      /*
       * Preserve the latest stock structures.
       * Only the editable product fields are updated.
       */
      const latestProduct = latestAgain.list[index];

      const finalProduct = {
        ...latestProduct,
        name: updated.name,
        category: updated.category,
        unit: updated.unit,
        company: updated.company,
        brand: updated.brand,
        weight: updated.weight,
        shopSerial: updated.shopSerial,
        companyCode: updated.companyCode,
        barcode: updated.barcode,
        purchasePrice: updated.purchasePrice,
        salePrice: updated.salePrice,
        description: updated.description
      };

      latestAgain.list[index] = finalProduct;

      saveProducts(latestAgain.list);
      renderProducts();

      showMessage("পণ্যের তথ্য আপডেট হয়েছে।", "success");

    } catch (error) {
      rollbackAndRefresh(oldRaw);
      showMessage(error.message, "error");
    }
  }

  function getBatchId(batch) {
    return String(
      batch?.batchId ||
      batch?.id ||
      ""
    );
  }

  function getBatchCost(batch) {
    const value = Number(
      batch?.cost ??
      batch?.purchasePrice ??
      batch?.unitCost
    );

    return Number.isFinite(value) ? value : NaN;
  }

  function verifyAddedBatch(
    product,
    store,
    result,
    previousBatchIds,
    quantity,
    cost
  ) {
    const data = getStoreData(product, store);

    const resultId = getBatchId(result);

    let batch = null;

    if (resultId) {
      batch = data.batches.find(
        item => getBatchId(item) === resultId
      );

      if (!batch) {
        throw new Error(
          "Core-এর ফেরত দেওয়া Batch ID সংরক্ষিত ডেটায় পাওয়া যায়নি।"
        );
      }
    } else {
      const newBatches = data.batches.filter(
        item =>
          getBatchId(item) &&
          !previousBatchIds.has(getBatchId(item))
      );

      if (newBatches.length !== 1) {
        throw new Error(
          "নতুন Batch ID নির্ভরযোগ্যভাবে যাচাই করা যায়নি।"
        );
      }

      batch = newBatches[0];
    }

    if (Number(batch.qty) !== quantity) {
      throw new Error(
        "নতুন ব্যাচের পরিমাণ যাচাই ব্যর্থ।"
      );
    }

    if (getBatchCost(batch) !== cost) {
      throw new Error(
        "নতুন ব্যাচের ক্রয়মূল্য যাচাই ব্যর্থ।"
      );
    }

    return getBatchId(batch);
  }

  function addStock(product) {
    if (busy) return;

    const productId = getProductId(product);

    let store = prompt(
      "কোন স্টোরে স্টক যোগ করবেন?\n" +
      "main = প্রধান স্টোর\n" +
      "reserved = সংরক্ষিত স্টোর",
      "main"
    );

    if (store === null) return;

    store = store.trim().toLowerCase();

    if (!STORES[store]) {
      showMessage("স্টোর নির্বাচন সঠিক নয়।", "error");
      return;
    }

    const quantity = Number(
      prompt("কত পরিমাণ স্টক যোগ করবেন?", "1")
    );

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      showMessage("সঠিক পূর্ণসংখ্যা পরিমাণ দিন।", "error");
      return;
    }

    let latest;

    try {
      latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error("নিষ্ক্রিয় পণ্যে স্টক যোগ করা যাবে না।");
      }

      getStoreData(latest.product, store);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    const cost = Number(
      prompt(
        "প্রতি ইউনিট ক্রয় মূল্য লিখুন:",
        String(latest.product.purchasePrice || 0)
      )
    );

    if (!Number.isFinite(cost) || cost < 0) {
      showMessage("ক্রয় মূল্য সঠিক নয়।", "error");
      return;
    }

    const supplier = prompt("সরবরাহকারীর নাম:", "");

    if (supplier === null) return;

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    busy = true;

    try {
      /*
       * Reload latest product immediately before mutation.
       */
      latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error("পণ্যটি নিষ্ক্রিয় হয়েছে।");
      }

      const oldStock = getStock(latest.product, store);
      const beforeData = getStoreData(latest.product, store);

      const previousBatchIds = new Set(
        beforeData.batches.map(getBatchId).filter(Boolean)
      );

      const result = getCore().addStock(
        latest.product,
        quantity,
        cost,
        new Date().toISOString().slice(0, 10),
        supplier.trim(),
        store,
        "STOCK-ADD-" + Date.now()
      );

      if (!result) {
        throw new Error("Core স্টক যোগের ফলাফল দেয়নি।");
      }

      const newBatchId = getBatchId(result);

      if (
        newBatchId &&
        previousBatchIds.has(newBatchId)
      ) {
        throw new Error(
          "নতুন Batch ID আগের ব্যাচের সঙ্গে মিলে গেছে।"
        );
      }

      saveProducts(latest.list);

      const persisted = findProduct(
        readProducts(),
        productId
      );

      if (!persisted) {
        throw new Error("সংরক্ষিত পণ্য পাওয়া যায়নি।");
      }

      const actualStock = getStock(persisted, store);
      const expectedStock = oldStock + quantity;

      if (actualStock !== expectedStock) {
        throw new Error(
          "স্টক যোগের পরিমাণ যাচাই ব্যর্থ। " +
          "প্রত্যাশিত: " + expectedStock +
          ", পাওয়া গেছে: " + actualStock
        );
      }

      const verifiedBatchId = verifyAddedBatch(
        persisted,
        store,
        result,
        previousBatchIds,
        quantity,
        cost
      );

      products = readProducts();
      renderProducts();

      showMessage(
        quantity + " ইউনিট " +
        STORES[store] +
        " এ যোগ হয়েছে। Batch ID: " +
        verifiedBatchId,
        "success"
      );

    } catch (error) {
      rollbackAndRefresh(oldRaw);
      showMessage(
        error.message +
        " আগের ডেটা ফিরিয়ে আনার চেষ্টা করা হয়েছে।",
        "error"
      );

    } finally {
      busy = false;
    }
  }

  function adjustStock(product) {
    if (busy) return;

    const productId = getProductId(product);

    let store = prompt(
      "কোন স্টোরের স্টক সমন্বয় করবেন?\n" +
      "main = প্রধান স্টোর\n" +
      "reserved = সংরক্ষিত স্টোর",
      "main"
    );

    if (store === null) return;

    store = store.trim().toLowerCase();

    if (!STORES[store]) {
      showMessage("স্টোর নির্বাচন সঠিক নয়।", "error");
      return;
    }

    let latest;

    try {
      latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error("নিষ্ক্রিয় পণ্যের স্টক সমন্বয় করা যাবে না।");
      }

      getStoreData(latest.product, store);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    const current = getStock(latest.product, store);

    const target = Number(
      prompt(
        "বর্তমান স্টক: " + current +
        "\nসমন্বয়ের পর মোট কত স্টক থাকবে?",
        String(current)
      )
    );

    if (!Number.isSafeInteger(target) || target < 0) {
      showMessage("সঠিক পূর্ণসংখ্যা স্টক লিখুন।", "error");
      return;
    }

    if (target === current) {
      showMessage("স্টকের কোনো পরিবর্তন নেই।");
      return;
    }

    const reason = prompt(
      "স্টক সমন্বয়ের কারণ লিখুন:",
      ""
    );

    if (reason === null || !reason.trim()) {
      showMessage("সমন্বয়ের কারণ আবশ্যক।", "error");
      return;
    }

    const difference = target - current;

    let cost = 0;

    if (difference > 0) {
      cost = Number(
        prompt(
          "অতিরিক্ত স্টকের প্রতি ইউনিট ক্রয় মূল্য:",
          String(latest.product.purchasePrice || 0)
        )
      );

      if (!Number.isFinite(cost) || cost < 0) {
        showMessage("ক্রয় মূল্য সঠিক নয়।", "error");
        return;
      }
    }

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    busy = true;

    try {
      latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error("পণ্যটি নিষ্ক্রিয় হয়েছে।");
      }

      const actualBefore = getStock(
        latest.product,
        store
      );

      if (actualBefore !== current) {
        throw new Error(
          "স্টক ইতোমধ্যে পরিবর্তিত হয়েছে। আবার চেষ্টা করুন।"
        );
      }

      let operationResult = null;
      let previousBatchIds = new Set();

      if (difference > 0) {
        const beforeData = getStoreData(
          latest.product,
          store
        );

        previousBatchIds = new Set(
          beforeData.batches.map(getBatchId).filter(Boolean)
        );

        operationResult = getCore().addStock(
          latest.product,
          difference,
          cost,
          new Date().toISOString().slice(0, 10),
          "স্টক সমন্বয়: " + reason.trim(),
          store,
          "ADJUST-" + Date.now()
        );

        if (!operationResult) {
          throw new Error("স্টক বৃদ্ধি করা যায়নি।");
        }

      } else {
        operationResult = getCore().deductFIFO(
          latest.product,
          store,
          Math.abs(difference),
          "STOCK-ADJUSTMENT: " + reason.trim()
        );

        if (!Array.isArray(operationResult)) {
          throw new Error("FIFO স্টক কমানো যায়নি।");
        }

        const removed = operationResult.reduce(
          (sum, item) => {
            const itemQty = Number(item?.qty);

            if (!Number.isFinite(itemQty) || itemQty <= 0) {
              throw new Error(
                "FIFO Allocation-এর পরিমাণ সঠিক নয়।"
              );
            }

            return sum + itemQty;
          },
          0
        );

        if (removed !== Math.abs(difference)) {
          throw new Error(
            "স্টক সমন্বয়ের Allocation পরিমাণ মিলছে না।"
          );
        }
      }

      saveProducts(latest.list);

      const persisted = findProduct(
        readProducts(),
        productId
      );

      if (!persisted) {
        throw new Error("সংরক্ষিত পণ্য পাওয়া যায়নি।");
      }

      const actual = getStock(persisted, store);

      if (actual !== target) {
        throw new Error(
          "স্টক সমন্বয়ের যাচাই ব্যর্থ। " +
          "প্রত্যাশিত: " + target +
          ", পাওয়া গেছে: " + actual
        );
      }

      if (difference > 0) {
        verifyAddedBatch(
          persisted,
          store,
          operationResult,
          previousBatchIds,
          difference,
          cost
        );
      }

      products = readProducts();
      renderProducts();

      showMessage(
        "স্টক সমন্বয় সম্পন্ন। নতুন স্টক: " + target,
        "success"
      );

    } catch (error) {
      rollbackAndRefresh(oldRaw);

      showMessage(
        error.message +
        " আগের ডেটা ফিরিয়ে আনার চেষ্টা করা হয়েছে।",
        "error"
      );

    } finally {
      busy = false;
    }
  }

  function showBatchHistory(product) {
    const productId = getProductId(product);

    let latest;

    try {
      latest = getLatestProduct(productId);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    product = latest.product;

    const lines = [
      "পণ্য: " + (product.name || ""),
      "Product ID: " + productId,
      ""
    ];

    for (const store of ["main", "reserved"]) {
      lines.push("=== " + STORES[store] + " ===");

      try {
        const data = getStoreData(product, store);

        if (!data.batches.length) {
          lines.push("কোনো ব্যাচ নেই।");
        }

        data.batches.forEach(batch => {
          lines.push(
            "Batch ID: " + (batch.batchId || "নেই"),
            "Original Batch ID: " +
              (batch.originalBatchId || "নেই"),
            "পরিমাণ: " + qty(batch.qty),
            "ক্রয় মূল্য: " + money(batch.cost),
            "তারিখ: " + (batch.date || ""),
            "সরবরাহকারী: " + (batch.supplier || ""),
            "Purchase ID: " + (batch.purchaseId || ""),
            ""
          );
        });

        lines.push("--- Stock History ---");

        getHistory(data).forEach(history => {
          lines.push(
            (history.type || "") +
            " | " +
            (history.reason || "") +
            " | " +
            (history.qty ?? "") +
            " | " +
            (history.date || history.createdAt || "")
          );
        });

      } catch (error) {
        lines.push(
          "ইতিহাস পাওয়া যায়নি: " + error.message
        );
      }

      lines.push("");
    }

    alert(lines.join("\n"));
  }

  function deactivateProduct(product) {
    if (busy || !isActive(product)) return;

    const productId = getProductId(product);

    const ok = confirm(
      "এই পণ্য নিষ্ক্রিয় করবেন?\n" +
      "পণ্যের রেকর্ড, স্টক ও পুরোনো বিক্রয় " +
      "ইতিহাস মুছে যাবে না। " +
      "নতুন বিক্রয়ে পণ্যটি দেখানো হবে না।"
    );

    if (!ok) return;

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      const latest = getLatestProduct(productId);

      if (!isActive(latest.product)) {
        throw new Error("পণ্যটি ইতোমধ্যে নিষ্ক্রিয় হয়েছে।");
      }

      latest.product.isActive = false;
      latest.product.deactivatedAt =
        new Date().toISOString();

      saveProducts(latest.list);
      renderProducts();

      showMessage(
        "পণ্য নিষ্ক্রিয় হয়েছে। পুরোনো রেকর্ড সংরক্ষিত আছে।",
        "success"
      );

    } catch (error) {
      rollbackAndRefresh(oldRaw);
      showMessage(error.message, "error");
    }
  }

  function reactivateProduct(product) {
    if (busy) return;

    const productId = getProductId(product);

    const ok = confirm(
      "পণ্যটি পুনরায় সক্রিয় করবেন?"
    );

    if (!ok) return;

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      const latest = getLatestProduct(productId);

      if (isActive(latest.product)) {
        throw new Error("পণ্যটি ইতোমধ্যে সক্রিয় আছে।");
      }

      latest.product.isActive = true;
      latest.product.reactivatedAt =
        new Date().toISOString();

      saveProducts(latest.list);
      renderProducts();

      showMessage(
        "পণ্য পুনরায় সক্রিয় হয়েছে।",
        "success"
      );

    } catch (error) {
      rollbackAndRefresh(oldRaw);
      showMessage(error.message, "error");
    }
  }

  function bindEvents() {
    $("searchProduct")?.addEventListener(
      "input",
      event => {
        searchText = event.target.value.trim();
        renderProducts();
      }
    );
  }

  function init() {
    try {
      getCore();

      products = readProducts();

      bindEvents();
      renderProducts();

    } catch (error) {
      showMessage(error.message, "error");
    }
  }

  window.CMProducts = {
    refresh() {
      try {
        products = readProducts();
        renderProducts();
        return true;
      } catch (error) {
        showMessage(error.message, "error");
        return false;
      }
    },

    getProducts() {
      return products.map(product => ({
        ...product
      }));
    },

    addStock,
    adjustStock,
    showBatchHistory,
    showDetails,
    editProduct,
    deactivateProduct,
    reactivateProduct
  };

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      init,
      { once: true }
    );
  } else {
    init();
  }

})();
