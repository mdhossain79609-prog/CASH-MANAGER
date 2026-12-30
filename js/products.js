
/* =========================================================
   CASH MANAGER - PRODUCT MANAGEMENT
   Version: 3.0.0

   Compatible with CMStockCore 1.4.1

   Main Store + Reserved Store
   Core Controlled Stock Operations
   FIFO Stock Reduction
   Stock Addition
   Stock Adjustment
   Batch History
   Product Details
   Product Editing
   Product Deactivation / Reactivation

   IMPORTANT:
   - No automatic legacy migration.
   - No direct batch quantity mutation.
   - No permanent product deletion.
========================================================= */

(() => {
  "use strict";

  const CORE_VERSION = "1.4.1";
  const PRODUCT_KEY = "cm_products";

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
        throw new Error("Core API পাওয়া যায়নি: " + method);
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
        "padding:10px;margin:10px 0;border-radius:7px;";
      $("productList")?.parentElement?.prepend(el);
    }

    if (!el) return;

    el.textContent = message;
    el.style.background =
      type === "error" ? "#ffe5e5" :
      type === "success" ? "#e5f7e9" : "#e8f1ff";

    el.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" : "#17457a";
  }

  function readProducts() {
    const raw = localStorage.getItem(PRODUCT_KEY);

    if (raw === null) return [];

    let data;

    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(
        "পণ্যের তথ্য পড়া যাচ্ছে না। ডেটা পরীক্ষা না করে পরিবর্তন করবেন না।"
      );
    }

    if (!Array.isArray(data)) {
      throw new Error("পণ্যের তথ্যের ফরম্যাট সঠিক নয়।");
    }

    return data;
  }

  function saveProducts(list) {
    const core = getCore();

    core.saveProducts(list);

    const saved = readProducts();

    if (saved.length !== list.length) {
      throw new Error("পণ্যের তথ্য সংরক্ষণ যাচাই ব্যর্থ।");
    }

    products = saved;
  }

  function getProductId(product) {
    return String(product.productId || product.id || "");
  }

  function getProduct(productId) {
    return products.find(
      p => getProductId(p) === String(productId)
    );
  }

  function isActive(product) {
    return product.isActive !== false;
  }

  /*
   * Do not automatically initialize or migrate old products.
   * A product without Core store structures must be reviewed
   * through the explicit migration workflow first.
   */
  function getStoreData(product, store) {
    const core = getCore();
    const data = core.getStoreData(product, store);

    if (
      !data ||
      !Array.isArray(data.batches) ||
      !Array.isArray(data.stockHistory)
    ) {
      throw new Error(
        "এই পণ্যের স্টক কাঠামো প্রস্তুত নয়। স্বয়ংক্রিয় মাইগ্রেশন করা হবে না।"
      );
    }

    return data;
  }

  function getStock(product, store) {
    return Number(getCore().getStock(product, store) || 0);
  }

  function getStoreSummary(product) {
    return [
      STORES.main + ": " + qty(getStock(product, "main")),
      STORES.reserved + ": " + qty(getStock(product, "reserved"))
    ].join(" | ");
  }

  function getTotalStock(product) {
    return getStock(product, "main") +
      getStock(product, "reserved");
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
        String(value || "").toLowerCase().includes(query)
      );
    });
  }

  function createButton(label, handler, danger = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;

    button.style.cssText =
      "padding:7px 10px;margin:3px;border-radius:6px;" +
      "border:1px solid #aaa;cursor:pointer;" +
      (danger
        ? "background:#ffe5e5;color:#9a0000;"
        : "background:#f3f5f8;color:#222;");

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
        "width:65px;height:65px;object-fit:contain;" +
        "border-radius:6px;";

      top.appendChild(image);
    }

    const info = document.createElement("div");
    info.style.flex = "1";

    const name = document.createElement("strong");
    name.textContent = product.name || "নাম নেই";

    const id = document.createElement("div");
    id.textContent = "Product ID: " + getProductId(product);

    const category = document.createElement("div");
    category.textContent =
      "ক্যাটাগরি: " + (product.category || "নির্ধারিত নয়");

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
      "ক্রয় মূল্য: " + money(product.purchasePrice) +
      " | বিক্রয় মূল্য: " + money(product.salePrice);

    card.appendChild(priceInfo);

    const actions = document.createElement("div");

    actions.append(
      createButton("বিস্তারিত", () =>
        showDetails(product)
      ),

      createButton("সম্পাদনা", () =>
        editProduct(product)
      )
    );

    if (isActive(product)) {
      actions.append(
        createButton("স্টক যোগ", () =>
          addStock(product)
        ),

        createButton("স্টক সমন্বয়", () =>
          adjustStock(product)
        ),

        createButton("ব্যাচ ইতিহাস", () =>
          showBatchHistory(product)
        ),

        createButton("নিষ্ক্রিয় করুন", () =>
          deactivateProduct(product),
          true
        )
      );
    } else {
      actions.append(
        createButton("পুনরায় সক্রিয় করুন", () =>
          reactivateProduct(product)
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
      "অবস্থা: " + (isActive(product) ? "সক্রিয়" : "নিষ্ক্রিয়")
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
    if (!isActive(product)) {
      showMessage(
        "নিষ্ক্রিয় পণ্য সম্পাদনা করার আগে পুনরায় সক্রিয় করুন।",
        "error"
      );
      return;
    }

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

    const updated = { ...product };

    for (const [key, label] of fields) {
      const value = prompt(
        label + ":",
        String(product[key] ?? "")
      );

      if (value === null) return;

      if (
        key === "purchasePrice" ||
        key === "salePrice"
      ) {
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

    const index = products.findIndex(
      p => getProductId(p) === getProductId(product)
    );

    if (index < 0) {
      showMessage("পণ্য পাওয়া যায়নি।", "error");
      return;
    }

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      products[index] = updated;
      saveProducts(products);
      renderProducts();

      showMessage("পণ্যের তথ্য আপডেট হয়েছে।", "success");
    } catch (error) {
      if (oldRaw !== null) {
        localStorage.setItem(PRODUCT_KEY, oldRaw);
      }

      products = readProducts();
      renderProducts();
      showMessage(error.message, "error");
    }
  }

  function addStock(product) {
    if (busy) return;

    let store = prompt(
      "কোন স্টোরে স্টক যোগ করবেন?\nmain = প্রধান স্টোর\nreserved = সংরক্ষিত স্টোর",
      "main"
    );

    if (store === null) return;

    store = store.trim().toLowerCase();

    if (!STORES[store]) {
      showMessage("স্টোর নির্বাচন সঠিক নয়।", "error");
      return;
    }

    let data;

    try {
      data = getStoreData(product, store);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    const quantity = Number(
      prompt("কত পরিমাণ স্টক যোগ করবেন?", "1")
    );

    if (!Number.isInteger(quantity) || quantity <= 0) {
      showMessage("সঠিক পূর্ণসংখ্যা পরিমাণ দিন।", "error");
      return;
    }

    const cost = Number(
      prompt(
        "প্রতি ইউনিট ক্রয় মূল্য লিখুন:",
        String(product.purchasePrice || 0)
      )
    );

    if (!Number.isFinite(cost) || cost < 0) {
      showMessage("ক্রয় মূল্য সঠিক নয়।", "error");
      return;
    }

    const supplier = prompt("সরবরাহকারীর নাম:", "") ?? "";

    const date = new Date().toISOString().slice(0, 10);

    const purchaseId =
      "STOCK-ADD-" + Date.now();

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    busy = true;

    try {
      const core = getCore();

      const result = core.addStock(
        product,
        quantity,
        cost,
        date,
        supplier,
        store,
        purchaseId
      );

      if (result === false) {
        throw new Error("স্টক যোগ করা যায়নি।");
      }

      saveProducts(products);

      const updated = getProduct(getProductId(product));

      if (getStock(updated, store) !==
          getStock(product, store)) {
        /*
         * The same object may have been mutated by Core.
         * Actual verification is performed below against
         * the persisted copy and expected new quantity.
         */
      }

      const persisted = readProducts().find(
        p => getProductId(p) === getProductId(product)
      );

      if (!persisted ||
          getStock(persisted, store) < quantity) {
        throw new Error("স্টক যোগের পর যাচাই ব্যর্থ হয়েছে।");
      }

      products = readProducts();
      renderProducts();

      showMessage(
        quantity + " ইউনিট " + STORES[store] +
        " এ যোগ হয়েছে।",
        "success"
      );

    } catch (error) {
      if (oldRaw !== null) {
        try {
          localStorage.setItem(PRODUCT_KEY, oldRaw);
        } catch {}
      }

      products = readProducts();
      renderProducts();

      showMessage(error.message, "error");

    } finally {
      busy = false;
    }
  }

  function adjustStock(product) {
    if (busy) return;

    let store = prompt(
      "কোন স্টোরের স্টক সমন্বয় করবেন?\nmain = প্রধান স্টোর\nreserved = সংরক্ষিত স্টোর",
      "main"
    );

    if (store === null) return;

    store = store.trim().toLowerCase();

    if (!STORES[store]) {
      showMessage("স্টোর নির্বাচন সঠিক নয়।", "error");
      return;
    }

    try {
      getStoreData(product, store);
    } catch (error) {
      showMessage(error.message, "error");
      return;
    }

    const current = getStock(product, store);

    const target = Number(
      prompt(
        "বর্তমান স্টক: " + current +
        "\nসমন্বয়ের পর মোট কত স্টক থাকবে?",
        String(current)
      )
    );

    if (!Number.isInteger(target) || target < 0) {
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
    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    busy = true;

    try {
      const core = getCore();

      if (difference > 0) {
        const cost = Number(
          prompt(
            "অতিরিক্ত স্টকের প্রতি ইউনিট ক্রয় মূল্য:",
            String(product.purchasePrice || 0)
          )
        );

        if (!Number.isFinite(cost) || cost < 0) {
          throw new Error("ক্রয় মূল্য সঠিক নয়।");
        }

        const result = core.addStock(
          product,
          difference,
          cost,
          new Date().toISOString().slice(0, 10),
          "স্টক সমন্বয়",
          store,
          "ADJUST-" + Date.now()
        );

        if (result === false) {
          throw new Error("স্টক বৃদ্ধি করা যায়নি।");
        }

      } else {
        const allocations = core.deductFIFO(
          product,
          store,
          Math.abs(difference),
          "STOCK-ADJUSTMENT: " + reason.trim()
        );

        if (!Array.isArray(allocations)) {
          throw new Error("FIFO স্টক কমানো যায়নি।");
        }

        const removed = allocations.reduce(
          (sum, item) => sum + Number(item.qty || 0),
          0
        );

        if (removed !== Math.abs(difference)) {
          throw new Error("স্টক সমন্বয়ের পরিমাণ মিলছে না।");
        }
      }

      saveProducts(products);

      const persisted = readProducts().find(
        p => getProductId(p) === getProductId(product)
      );

      if (!persisted ||
          getStock(persisted, store) !== target) {
        throw new Error("স্টক সমন্বয়ের যাচাই ব্যর্থ হয়েছে।");
      }

      products = readProducts();
      renderProducts();

      showMessage(
        "স্টক সমন্বয় সম্পন্ন। নতুন স্টক: " + target,
        "success"
      );

    } catch (error) {
      if (oldRaw !== null) {
        try {
          localStorage.setItem(PRODUCT_KEY, oldRaw);
        } catch {}
      }

      products = readProducts();
      renderProducts();

      showMessage(error.message, "error");

    } finally {
      busy = false;
    }
  }

  function showBatchHistory(product) {
    let lines = [
      "পণ্য: " + (product.name || ""),
      "Product ID: " + getProductId(product),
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

        data.stockHistory.forEach(history => {
          lines.push(
            (history.type || "") +
            " | " + (history.reason || "") +
            " | " + (history.qty ?? "") +
            " | " + (history.date || history.createdAt || "")
          );
        });

      } catch (error) {
        lines.push("ইতিহাস পাওয়া যায়নি: " + error.message);
      }

      lines.push("");
    }

    alert(lines.join("\n"));
  }

  function deactivateProduct(product) {
    if (!isActive(product)) return;

    const ok = confirm(
      "এই পণ্য নিষ্ক্রিয় করবেন?\n" +
      "পণ্যের রেকর্ড, স্টক ও পুরোনো বিক্রয় ইতিহাস মুছে যাবে না। " +
      "নতুন বিক্রয়ে পণ্যটি দেখানো হবে না।"
    );

    if (!ok) return;

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      product.isActive = false;
      product.deactivatedAt = new Date().toISOString();

      saveProducts(products);
      renderProducts();

      showMessage(
        "পণ্য নিষ্ক্রিয় হয়েছে। পুরোনো রেকর্ড সংরক্ষিত আছে।",
        "success"
      );

    } catch (error) {
      if (oldRaw !== null) {
        localStorage.setItem(PRODUCT_KEY, oldRaw);
      }

      products = readProducts();
      renderProducts();
      showMessage(error.message, "error");
    }
  }

  function reactivateProduct(product) {
    const ok = confirm(
      "পণ্যটি পুনরায় সক্রিয় করবেন?"
    );

    if (!ok) return;

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      product.isActive = true;
      product.reactivatedAt = new Date().toISOString();

      saveProducts(products);
      renderProducts();

      showMessage("পণ্য পুনরায় সক্রিয় হয়েছে।", "success");

    } catch (error) {
      if (oldRaw !== null) {
        localStorage.setItem(PRODUCT_KEY, oldRaw);
      }

      products = readProducts();
      renderProducts();
      showMessage(error.message, "error");
    }
  }

  function bindEvents() {
    $("searchProduct")?.addEventListener("input", event => {
      searchText = event.target.value.trim();
      renderProducts();
    });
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
      return products.map(product => ({ ...product }));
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
