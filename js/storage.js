
/* =========================================================
   CASH MANAGER - STORAGE MANAGEMENT
   Version: 2.2.0

   Compatible target: CMStockCore 1.4.1

   Main Store + Reserved Store
   Category-wise Summary + Detailed Tables
   Independent Store Preferences
   Column Visibility / Custom Columns
   Column Resize / Reorder
   Row Height Control
   Horizontal + Vertical Drag Handles
   Inline FIFO Transfer + Confirmation
   Original Batch ID + Transfer Lineage Preserved

   IMPORTANT:
   1. Core is the only stock mutation authority.
   2. No automatic migration.
   3. No guessed batch lineage.
   4. Original Batch ID is never changed.
   5. UI preferences never overwrite stock data.
   6. Transfer records are saved with stock data.
   7. LocalStorage is not an atomic database.
   ========================================================= */

(function (window, document) {
  "use strict";

  const VERSION = "2.2.0";
  const REQUIRED_CORE_VERSION = "1.4.1";
  const PREF_KEY = "cm_storage_view_preferences_v1";

  const STORES = ["main", "reserved"];

  const STORE_LABELS = {
    main: "প্রধান স্টোর",
    reserved: "সংরক্ষিত স্টোর"
  };

  const SUMMARY_COLUMNS = [
    ["serial", "ক্রমিক"],
    ["photo", "ছবি"],
    ["name", "পণ্যের নাম"],
    ["company", "কোম্পানি"],
    ["status", "অবস্থা"],
    ["stock", "বর্তমান স্টক"],
    ["purchasePrice", "ক্রয়মূল্য"],
    ["salePrice", "বিক্রয়মূল্য"],
    ["profit", "সম্ভাব্য লাভ"],
    ["notification", "নোটিফিকেশন"],
    ["comment", "মন্তব্য"],
    ["actions", "কার্যক্রম"]
  ];

  const DETAIL_COLUMNS = [
    ["serial", "ক্রমিক"],
    ["photo", "ছবি"],
    ["name", "পণ্যের নাম"],
    ["category", "ক্যাটাগরি"],
    ["subcategory", "সাব-ক্যাটাগরি"],
    ["company", "কোম্পানি"],
    ["brand", "ব্র্যান্ড"],
    ["pack", "প্যাক / ওজন"],
    ["unit", "একক"],
    ["productId", "Product ID"],
    ["shopSerial", "দোকানের সিরিয়াল"],
    ["companyCode", "কোম্পানি কোড"],
    ["barcode", "বারকোড"],
    ["qrCode", "QR কোড"],
    ["status", "পণ্যের অবস্থা"],
    ["productStatus", "পণ্যের স্ট্যাটাস"],
    ["totalPurchase", "মোট ক্রয়"],
    ["totalSold", "মোট বিক্রয়"],
    ["stock", "বর্তমান স্টক"],
    ["mainStock", "প্রধান স্টক"],
    ["reservedStock", "সংরক্ষিত স্টক"],
    ["purchasePrice", "ক্রয়মূল্য"],
    ["averageCost", "গড় ক্রয়মূল্য"],
    ["latestCost", "সর্বশেষ ক্রয়মূল্য"],
    ["salePrice", "বিক্রয়মূল্য"],
    ["wholesalePrice", "পাইকারি মূল্য"],
    ["retailPrice", "খুচরা মূল্য"],
    ["stockValue", "বর্তমান স্টকের ক্রয়মূল্য"],
    ["salesValue", "সম্ভাব্য বিক্রয়মূল্য"],
    ["profit", "সম্ভাব্য লাভ"],
    ["margin", "লাভের হার"],
    ["supplier", "সরবরাহকারী"],
    ["purchaseDate", "ক্রয়ের তারিখ"],
    ["purchaseId", "Purchase ID"],
    ["minimumStock", "সর্বনিম্ন স্টক"],
    ["expiryDate", "মেয়াদ উত্তীর্ণ"],
    ["location", "অবস্থান"],
    ["notification", "নোটিফিকেশন"],
    ["description", "বিবরণ"],
    ["comment", "মন্তব্য"],
    ["actions", "কার্যক্রম"]
  ];

  const DEFAULT_WIDTHS = {
    serial: 48,
    photo: 55,
    name: 125,
    company: 90,
    category: 85,
    subcategory: 90,
    brand: 75,
    pack: 70,
    unit: 55,
    productId: 105,
    shopSerial: 75,
    companyCode: 85,
    barcode: 100,
    qrCode: 90,
    status: 75,
    productStatus: 80,
    stock: 70,
    mainStock: 75,
    reservedStock: 75,
    purchasePrice: 80,
    averageCost: 85,
    latestCost: 85,
    salePrice: 80,
    wholesalePrice: 85,
    retailPrice: 80,
    stockValue: 100,
    salesValue: 100,
    profit: 80,
    margin: 70,
    supplier: 90,
    purchaseDate: 85,
    purchaseId: 100,
    minimumStock: 75,
    expiryDate: 85,
    location: 80,
    notification: 90,
    description: 120,
    comment: 100,
    actions: 75
  };

  const state = {
    activeStore: "main",

    selectedProductId: null,
    selectedProductStore: null,

    transferPreview: null,
    transferBusy: false,

    settingsStore: null,
    settingsType: null,

    page: {
      main: 1,
      reserved: 1
    },

    pageSize: 50
  };

  /* =======================================================
     CORE
     ======================================================= */

  function getCore() {
    return window.CMStockCore || null;
  }

  function requireCore() {
    const core = getCore();

    if (!core) {
      throw new Error("CMStockCore পাওয়া যায়নি।");
    }

    if (String(core.version) !== REQUIRED_CORE_VERSION) {
      throw new Error(
        "Stock Core সংস্করণ মিলছে না। প্রয়োজন: " +
        REQUIRED_CORE_VERSION +
        ", পাওয়া গেছে: " +
        String(core.version)
      );
    }

    const required = [
      "getProducts",
      "saveProducts",
      "ensureProduct", 
      "getStock",
      "getAverageCost",
      "getStoreData",
      "getBatches",
      "planFIFO",
      "transferStock",
      "getTransfers",
      "saveTransferTransaction",
      "validateStoreIntegrity",
      "validateBatchLineage",
      "getStores"
    ];

    required.forEach(function (method) {
      if (typeof core[method] !== "function") {
        throw new Error(
          "Stock Core API অনুপস্থিত: " + method
        );
      }
    });

    return core;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function money(value) {
    return "৳" + number(value).toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });
  }

  function getProductId(product) {
    return String(
      product &&
      (
        product.productId ||
        product.id ||
        product.ProductID ||
        product.productCode ||
        ""
      )
    );
  }

  function getProductName(product) {
    return product && (
      product.name ||
      product.productName ||
      product.title ||
      ""
    );
  }

  function getCategory(product) {
    return String(
      product &&
      (
        product.category ||
        product.productCategory ||
        "অন্যান্য"
      )
    );
  }

  function getProducts() {
    const products = requireCore().getProducts();

    if (!Array.isArray(products)) {
      throw new Error("পণ্যের ডেটা সঠিক অ্যারে নয়।");
    }

    return products;
  }

  function getStoreData(product, store) {
    return requireCore().getStoreData(product, store);
  }

  function getBatches(product, store) {
    const batches = requireCore().getBatches(product, store);

    return Array.isArray(batches) ? batches : [];
  }

  function getStock(product, store) {
    return number(requireCore().getStock(product, store));
  }

  function getStockForView(product, store) {
    try {
      if (!product || !STORES.includes(store)) {
        throw new Error("পণ্য বা স্টোর সঠিক নয়।");
      }

      const core = requireCore();
      const data = core.getStoreData(product, store);

      if (!data || !Array.isArray(data.batches)) {
        throw new Error("স্টোর ব্যাচ ডেটা পাওয়া যায়নি।");
      }

      const stock = Number(core.getStock(product, store));

      if (!Number.isFinite(stock) || stock < 0) {
        throw new Error("স্টকের পরিমাণ সঠিক নয়।");
      }

      return {
        valid: true,
        value: stock
      };

    } catch (error) {
      console.warn(
        "স্টক ডেটা যাচাই করা যায়নি:",
        getProductId(product),
        store,
        error
      );

      return {
        valid: false,
        value: 0
      };
    }
  }

  function getAverageCost(product, store) {
    return number(
      requireCore().getAverageCost(product, store)
    );
  }

  function getPositiveBatches(product, store) {
    return getBatches(product, store).filter(function (batch) {
      return number(batch.qty) > 0;
    });
  }

  function getStockValue(product, store) {
    return getPositiveBatches(product, store).reduce(
      function (total, batch) {
        return total +
          number(batch.qty) *
          number(batch.cost);
      },
      0
    );
  }

  function getLatestCost(product, store) {
    const batches = getPositiveBatches(product, store).slice();

    batches.sort(function (a, b) {
      const dateA = new Date(
        a.purchaseDate || a.date || a.createdAt || 0
      ).getTime();

      const dateB = new Date(
        b.purchaseDate || b.date || b.createdAt || 0
      ).getTime();

      return dateB - dateA;
    });

    return batches.length
      ? number(batches[0].cost)
      : 0;
  }

  function getSalePrice(product) {
    return number(
      product.salePrice ||
      product.retailPrice ||
      product.sellingPrice
    );
  }

  function getPurchasePrice(product, store) {
    const average = getAverageCost(product, store);

    return average ||
      number(
        product.purchasePrice ||
        product.buyPrice ||
        product.costPrice
      );
  }

  function getProductStatus(product) {
    if (product.productStatus != null) {
      return product.productStatus;
    }

    if (product.status != null) {
      return product.status;
    }

    if (product.isNew === true) return "নতুন";
    if (product.isNew === false) return "পুরাতন";

    return "উল্লেখ নেই";
  }

  /* =======================================================
     VIEW PREFERENCES
     ======================================================= */

  function getPreferenceData() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      const parsed = raw ? JSON.parse(raw) : {};

      return parsed && typeof parsed === "object"
        ? parsed
        : {};

    } catch (error) {
      return {};
    }
  }

  function defaultPreference() {
    return {
      summary: {
        hidden: [],
        order: SUMMARY_COLUMNS.map(function (c) {
          return c[0];
        }),
        widths: {},
        custom: [],
        rowHeight: 48
      },

      detail: {
        hidden: [],
        order: DETAIL_COLUMNS.map(function (c) {
          return c[0];
        }),
        widths: {},
        custom: [],
        rowHeight: 48
      }
    };
  }

  function getPreference(store, type) {
    const all = getPreferenceData();

    if (!all[store]) {
      all[store] = defaultPreference();
    }

    if (!all[store][type]) {
      all[store][type] = defaultPreference()[type];
    }

    return all[store][type];
  }

  function savePreference(store, type, value) {
    const all = getPreferenceData();

    if (!all[store]) {
      all[store] = defaultPreference();
    }

    all[store][type] = value;

    try {
      localStorage.setItem(
        PREF_KEY,
        JSON.stringify(all)
      );

      return true;

    } catch (error) {
      console.error("View preference save error:", error);

      alert(
        "টেবিলের সেটিংস সংরক্ষণ করা যায়নি। " +
        "ব্রাউজারের স্টোরেজ পরীক্ষা করুন।"
      );

      return false;
    }
  }

  function getColumns(store, type) {
    const base = type === "summary"
      ? SUMMARY_COLUMNS
      : DETAIL_COLUMNS;

    const pref = getPreference(store, type);

    const custom = Array.isArray(pref.custom)
      ? pref.custom
      : [];

    const combined = base.concat(
      custom.map(function (column) {
        return [column.key, column.label];
      })
    );

    const byKey = new Map(
      combined.map(function (column) {
        return [column[0], column];
      })
    );

    const ordered = [];

    (pref.order || []).forEach(function (key) {
      if (byKey.has(key)) {
        ordered.push(byKey.get(key));
        byKey.delete(key);
      }
    });

    byKey.forEach(function (column) {
      ordered.push(column);
    });

    return ordered.filter(function (column) {
      return !(pref.hidden || []).includes(column[0]);
    });
  }

  /* =======================================================
     PRODUCT LISTS AND TOTALS
     ======================================================= */

  
  function getStoreProducts(store) {
    if (!STORES.includes(store)) return [];

    const core = requireCore();
    const products = getProducts();

    let initialized = false;

    /*
      নিবন্ধিত পণ্যের Core Store Structure পরীক্ষা।
      শুধু নিবন্ধনের সময় নির্ধারিত স্টোরের পণ্য
      অসম্পূর্ণ হলে Core দিয়ে কাঠামো তৈরি হবে।
    */

    products.forEach(function (product) {
      const assignedStore = String(
        product.storeLocation || ""
      );

      if (!STORES.includes(assignedStore)) {
        return;
      }

      const stocks = product.storeStocks;

      const hasMain =
        stocks &&
        stocks.main &&
        Array.isArray(stocks.main.batches);

      const hasReserved =
        stocks &&
        stocks.reserved &&
        Array.isArray(stocks.reserved.batches);

      if (!hasMain || !hasReserved) {
        core.ensureProduct(product);
        initialized = true;
      }
    });

    /*
      Core দিয়ে তৈরি Store Structure সংরক্ষণ।
      স্টক বা ব্যাচের পরিমাণ এখানে পরিবর্তন করা হচ্ছে না।
    */

    if (initialized) {
      const saved = core.saveProducts(products);

      if (saved === false) {
        throw new Error(
          "নতুন পণ্যের স্টোর কাঠামো সংরক্ষণ করা যায়নি।"
        );
      }
    }

    const result = [];

    products.forEach(function (product) {
      try {
        const stockResult = getStockForView(
          product,
          store
        );

        if (!stockResult.valid) {
          return;
        }

        const assignedStore = String(
          product.storeLocation || ""
        );

        /*
          স্টক থাকলে পণ্য দেখাবে।
          অথবা পণ্যটি এই স্টোরে নিবন্ধিত হলেও দেখাবে,
          স্টক শূন্য হলেও।
        */

        if (
          stockResult.value > 0 ||
          assignedStore === store
        ) {
          result.push(product);
        }

      } catch (error) {
        console.warn(
          "স্টোর পণ্য পড়া যায়নি:",
          getProductId(product),
          error
        );
      }
    });

    return result;
  }


  function getStoreTotals(products, store) {
    let quantity = 0;
    let value = 0;
    let skipped = 0;

    products.forEach(function (product) {
      try {
        const stockResult = getStockForView(product, store);

        if (!stockResult.valid) {
          throw new Error("স্টক ডেটা যাচাই করা যায়নি।");
        }

        const batches = getBatches(product, store);

        let productValue = 0;

        batches.forEach(function (batch) {
          const qty = Number(batch.qty);
          const cost = Number(batch.cost);

          if (
            !Number.isFinite(qty) ||
            qty < 0 ||
            !Number.isFinite(cost) ||
            cost < 0
          ) {
            throw new Error(
              "ব্যাচের পরিমাণ বা ক্রয়মূল্য সঠিক নয়।"
            );
          }

          if (qty > 0) {
            productValue += qty * cost;
          }
        });

        quantity += stockResult.value;
        value += productValue;

      } catch (error) {
        skipped++;

        console.warn(
          "সামারিতে পণ্যের হিসাব বাদ:",
          getProductId(product),
          store,
          error
        );
      }
    });

    return {
      products: products.length,
      quantity: quantity,
      value: value,
      skipped: skipped
    };
  }

  /* =======================================================
     PRODUCT PHOTO
     ======================================================= */

  function safePhotoURL(value) {
    if (!value) return "";

    const url = String(value).trim();

    if (
      /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)
    ) {
      return url;
    }

    try {
      const parsed = new URL(url, window.location.href);

      if (
        parsed.protocol === "https:" ||
        (
          parsed.protocol === "http:" &&
          parsed.origin === window.location.origin
        )
      ) {
        return parsed.href;
      }

    } catch (error) {}

    return "";
  }

  function getPhoto(product) {
    return safePhotoURL(
      product.photo ||
      product.image ||
      product.imageUrl ||
      product.photoURL
    );
  }

  /* =======================================================
     TABLE FIELD VALUES
     ======================================================= */

  function getFieldValue(product, key, store, index) {
    if (key && key.indexOf("custom:") === 0) {
      const customKey = key.slice(7);

      return product.customFields &&
        product.customFields[customKey] != null
          ? product.customFields[customKey]
          : "";
    }

    switch (key) {
      case "serial":
        return index + 1;

      case "photo":
        return getPhoto(product);

      case "name":
        return getProductName(product);

      case "category":
        return product.category || "";

      case "subcategory":
        return product.subcategory || "";

      case "company":
        return product.company || product.manufacturer || "";

      case "brand":
        return product.brand || "";

      case "pack":
        return product.pack || product.weight || product.size || "";

      case "unit":
        return product.unit || "";

      case "productId":
        return getProductId(product);

      case "shopSerial":
        return product.shopSerial || "";

      case "companyCode":
        return product.companyCode || "";

      case "barcode":
        return product.barcode || "";

      case "qrCode":
        return product.qrCode || "";

      case "status":
        return getProductStatus(product);

      case "productStatus":
        return product.productStatus || product.status || "";

      case "totalPurchase":
        return product.totalPurchase ||
          product.totalPurchased || "";

      case "totalSold":
        return product.totalSold || product.soldQty || "";

      case "mainStock":
        return getStock(product, "main");

      case "reservedStock":
        return getStock(product, "reserved");

      case "salePrice":
        return getSalePrice(product);

      case "wholesalePrice":
        return number(product.wholesalePrice);

      case "retailPrice":
        return number(product.retailPrice);

      case "supplier":
        return product.supplier ||
          product.supplierName || "";

      case "purchaseDate":
        return product.purchaseDate || "";

      case "purchaseId":
        return product.purchaseId || "";

      case "minimumStock":
        return number(
          product.minimumStock ||
          product.minStock ||
          product.alertStock
        );

      case "expiryDate":
        return product.expiryDate || "";

      case "location":
        return product.location || "";

      case "notification":
        return product.notification || "";

      case "description":
        return product.description || "";

      case "comment":
        return product.comment || product.notes || "";

      case "actions":
        return "";

      case "stock":
        return getStock(product, store);

      case "purchasePrice":
        return getPurchasePrice(product, store);

      case "averageCost":
        return getAverageCost(product, store);

      case "latestCost":
        return getLatestCost(product, store);

      case "stockValue":
        return getStockValue(product, store);

      case "salesValue": {
        return getStock(product, store) *
          getSalePrice(product);
      }

      case "profit": {
        const stock = getStock(product, store);
        const average = getAverageCost(product, store);
        const sale = getSalePrice(product);

        return stock * (sale - average);
      }

      case "margin": {
        const sale = getSalePrice(product);

        if (sale <= 0) return 0;

        const average = getAverageCost(product, store);

        return ((sale - average) / sale) * 100;
      }

      default:
        return "";
    }
  }

  function renderCell(product, key, store, index) {
    const value = getFieldValue(product, key, store, index);

    if (key === "photo") {
      if (!value) return "—";

      return (
        '<img class="cm-storage-photo" ' +
        'src="' + escapeHTML(value) + '" ' +
        'alt="" loading="lazy">'
      );
    }

    if (key === "actions") {
      return (
        '<button type="button" class="cm-detail-button" ' +
        'data-cm-action="details">' +
        "বিস্তারিত" +
        "</button>"
      );
    }

    if (
      [
        "purchasePrice",
        "averageCost",
        "latestCost",
        "salePrice",
        "wholesalePrice",
        "retailPrice",
        "stockValue",
        "salesValue",
        "profit"
      ].includes(key)
    ) {
      return money(value);
    }

    if (key === "margin") {
      return number(value).toFixed(2) + "%";
    }

    return escapeHTML(value);
  }

  /* =======================================================
     TABLE RENDERING
     ======================================================= */

  function renderTable(products, store, type) {
    const columns = getColumns(store, type);
    const pref = getPreference(store, type);

    const tableId = "cm-" + store + "-" + type;
    const rowHeight = Math.max(
      32,
      Math.min(120, number(pref.rowHeight || 48))
    );

    let html = "";

    html += '<section class="cm-table-section">';
    html += '<div class="cm-table-heading">';

    html += type === "summary"
      ? "সামারি টেবিল"
      : "বিস্তারিত টেবিল";

    html +=
      ' <button type="button" class="cm-settings-button" ' +
      'onclick="CMOpenTableSettings(\'' +
      store + "','" + type +
      '\')">টেবিল সেটিংস</button>';

    html += "</div>";

    html += '<div class="cm-table-layout">';

    html +=
      '<div class="cm-table-vertical-track" ' +
      'data-scroll-target="' + tableId + '">' +
      '<div class="cm-table-vertical-thumb"></div>' +
      "</div>";

    html +=
      '<div class="cm-table-scroll" id="' +
      tableId + '">';

    html += '<table class="cm-storage-table">';
    html += "<thead><tr>";

    html +=
      '<th class="cm-select-column" ' +
      'style="width:45px;min-width:45px">' +
      "নির্বাচন</th>";

    columns.forEach(function (column) {
      const key = column[0];

      const savedWidth = Number(
        pref.widths && pref.widths[key]
      );

      const width = savedWidth > 0
        ? Math.min(300, Math.max(45, savedWidth))
        : (DEFAULT_WIDTHS[key] || 85);

      html +=
        '<th draggable="true" ' +
        'data-column="' + escapeHTML(key) + '" ' +
        'style="width:' + width + 'px;min-width:' +
        width + 'px">' +
        '<span>' + escapeHTML(column[1]) + "</span>" +
        '<span class="cm-resize-handle" ' +
        'data-resize-column="' + escapeHTML(key) + '">' +
        "</span>" +
        "</th>";
    });

    html += "</tr></thead><tbody>";

    products.forEach(function (product, index) {
      const productId = getProductId(product);

      const isSelected =
        state.selectedProductId === productId &&
        state.selectedProductStore === store;

      html +=
        '<tr data-product-id="' +
        escapeHTML(productId) + '" ' +
        'style="height:' + rowHeight + 'px">';

      html +=
        '<td class="cm-select-column">' +
        '<input type="checkbox" ' +
        'class="cm-product-select" ' +
        'data-product-id="' + escapeHTML(productId) + '" ' +
        'data-product-store="' + escapeHTML(store) + '" ' +
        (isSelected ? "checked " : "") +
        (!productId ? "disabled " : "") +
        'onchange="CMSelectStorageProduct(this)">' +
        "</td>";

      columns.forEach(function (column) {
        html +=
          '<td data-column="' +
          escapeHTML(column[0]) + '" ' +
          'style="height:' + rowHeight + 'px">' +
          renderCell(product, column[0], store, index) +
          "</td>";
      });

      html += "</tr>";
    });

    if (!products.length) {
      html +=
        '<tr><td colspan="' + (columns.length + 1) + '">' +
        "এই ক্যাটাগরিতে প্রদর্শনের মতো পণ্য নেই।" +
        "</td></tr>";
    }

    html += "</tbody></table></div>";

    html +=
      '<div class="cm-table-horizontal-track" ' +
      'data-scroll-target="' + tableId + '">' +
      '<div class="cm-table-horizontal-thumb"></div>' +
      "</div>";

    html += "</div></section>";

    return html;
  }

  /* =======================================================
     STORE RENDERING
     ======================================================= */

  function renderStore(store) {
    if (!STORES.includes(store)) return;

    const outputId = store === "main"
      ? "mainStoreProducts"
      : "reservedStoreProducts";

    const toolbarId = store === "main"
      ? "mainStoreToolbar"
      : "reservedStoreToolbar";

    const searchId = store === "main"
      ? "mainStoreSearch"
      : "reservedStoreSearch";

    const output = byId(outputId);
    const toolbar = byId(toolbarId);
    const searchInput = byId(searchId);

    if (!output) return;

    try {
      const allProducts = getStoreProducts(store);

      const searchText = searchInput
        ? String(searchInput.value || "")
            .trim()
            .toLowerCase()
        : "";

      let products = allProducts;

      if (searchText) {
        products = allProducts.filter(function (product) {
          const searchable = [
            getProductName(product),
            getCategory(product),
            product.company,
            product.manufacturer,
            product.brand,
            product.productId,
            product.id,
            product.productCode,
            product.barcode,
            product.shopSerial,
            product.companyCode
          ].join(" ").toLowerCase();

          return searchable.includes(searchText);
        });
      }

      const selectedProduct = allProducts.find(function (product) {
        return (
          getProductId(product) === state.selectedProductId &&
          state.selectedProductStore === store
        );
      });

      const destination = store === "main"
        ? "reserved"
        : "main";

      const destinationLabel = store === "main"
        ? "সংরক্ষিত স্টোরে পাঠান"
        : "প্রধান স্টোরে পাঠান";

      if (toolbar) {
        const selectedName = selectedProduct
          ? getProductName(selectedProduct)
          : "কোনো পণ্য নির্বাচন করা হয়নি";

        const selectedStock = selectedProduct
          ? getStock(selectedProduct, store)
          : 0;

        toolbar.innerHTML =
          '<div class="cm-store-toolbar-inner">' +

            '<div class="cm-toolbar-selection">' +
              '<span>নির্বাচিত পণ্য:</span> ' +
              '<strong>' +
                escapeHTML(selectedName) +
              '</strong>' +
              (
                selectedProduct
                  ? '<span class="cm-toolbar-stock">' +
                      'বর্তমান স্টক: ' +
                      selectedStock +
                    '</span>'
                  : ''
              ) +
            '</div>' +

            '<div class="cm-toolbar-transfer">' +

              '<input type="number" ' +
                'id="cmInlineTransferQty" ' +
                'min="0.001" step="any" ' +
                'placeholder="পরিমাণ লিখুন">' +

              '<button type="button" ' +
                'id="cmInlineTransferButton" ' +
                (selectedProduct ? "" : "disabled") +
                '>' +
                escapeHTML(destinationLabel) +
              '</button>' +

            '</div>' +

            '<div id="cmInlineTransferPreview"></div>' +

          '</div>';

        const transferButton = byId(
          "cmInlineTransferButton"
        );

        if (transferButton) {
          transferButton.addEventListener(
            "click",
            function () {
              const qtyInput = byId("cmInlineTransferQty");
              const qty = Number(
                qtyInput && qtyInput.value
              );

              if (!selectedProduct) {
                alert(
                  "আগে টেবিল থেকে একটি পণ্য নির্বাচন করুন।"
                );
                return;
              }

              if (!Number.isFinite(qty) || qty <= 0) {
                alert("সঠিক পরিমাণ লিখুন।");
                return;
              }

              CMPrepareInlineTransfer(
                store,
                destination,
                state.selectedProductId,
                qty
              );
            }
          );
        }
      }

      const groups = new Map();

      products.forEach(function (product) {
        const category = getCategory(product);

        if (!groups.has(category)) {
          groups.set(category, []);
        }

        groups.get(category).push(product);
      });

      let html = "";

      groups.forEach(function (categoryProducts, category) {
        const totals = getStoreTotals(
          categoryProducts,
          store
        );

        html += '<div class="cm-category-block">';

        html +=
          '<div class="cm-category-heading">' +
          escapeHTML(category) +
          '</div>';

        html +=
          '<div class="cm-category-summary">' +
          'মোট পণ্য: ' + totals.products +
          'টি　 |　 মোট স্টক: ' + totals.quantity +
          '　 |　 বর্তমান স্টকের ক্রয়মূল্য: ' +
          money(totals.value) +
          '</div>';

        if (totals.skipped > 0) {
          html +=
            '<div class="cm-storage-error">' +
            totals.skipped +
            'টি পণ্যের স্টক বা ক্রয়মূল্যের ডেটা যাচাই করা যায়নি। ' +
            'এই পণ্যগুলোর হিসাব সামারিতে অন্তর্ভুক্ত করা হয়নি।' +
            '</div>';
        }

        html += renderTable(
          categoryProducts,
          store,
          "summary"
        );

        html += renderTable(
          categoryProducts,
          store,
          "detail"
        );

        html += "</div>";
      });

      if (!groups.size) {
        html =
          '<div class="cm-category-summary">' +
          (
            searchText
              ? "আপনার অনুসন্ধানের সঙ্গে মেলে এমন পণ্য পাওয়া যায়নি।"
              : "এই স্টোরে কোনো পণ্য নেই।"
          ) +
          '</div>';
      }

      output.innerHTML = html;

      bindTableInteractions(output, store);

    } catch (error) {
      console.error(error);

      output.innerHTML =
        '<div class="cm-storage-error">' +
        escapeHTML(
          error.message || "স্টোর প্রদর্শন করা যায়নি।"
        ) +
        '</div>';
    }
  }

  function renderAll() {
    renderStore("main");
    renderStore("reserved");
  }

  /* =======================================================
     TABLE INTERACTIONS
     ======================================================= */

  function bindTableInteractions(root, store) {
    root.querySelectorAll(
      ".cm-table-horizontal-track"
    ).forEach(bindHorizontalTrack);

    root.querySelectorAll(
      ".cm-table-vertical-track"
    ).forEach(bindVerticalTrack);

    root.querySelectorAll(
      ".cm-resize-handle"
    ).forEach(function (handle) {
      bindResize(handle, store);
    });

    root.querySelectorAll(
      "th[draggable='true']"
    ).forEach(function (header) {
      bindColumnReorder(header, store);
    });
  }

  function bindHorizontalTrack(track) {
    const target = byId(track.dataset.scrollTarget);

    const thumb = track.querySelector(
      ".cm-table-horizontal-thumb"
    );

    if (!target || !thumb) return;

    function update() {
      const max = target.scrollWidth - target.clientWidth;

      const ratio = target.scrollWidth > 0
        ? target.clientWidth / target.scrollWidth
        : 1;

      const width = Math.max(
        24,
        track.clientWidth * ratio
      );

      thumb.style.width = width + "px";

      const travel = Math.max(
        0,
        track.clientWidth - width
      );

      thumb.style.transform =
        "translateX(" +
        (
          max > 0
            ? travel * target.scrollLeft / max
            : 0
        ) +
        "px)";
    }

    target.addEventListener("scroll", update);

    let startX = 0;
    let startScroll = 0;

    thumb.addEventListener(
      "pointerdown",
      function (event) {
        event.preventDefault();

        startX = event.clientX;
        startScroll = target.scrollLeft;

        thumb.setPointerCapture(event.pointerId);
      }
    );

    thumb.addEventListener(
      "pointermove",
      function (event) {
        if (!thumb.hasPointerCapture(event.pointerId)) {
          return;
        }

        const max =
          target.scrollWidth - target.clientWidth;

        const travel =
          track.clientWidth - thumb.offsetWidth;

        if (travel <= 0) return;

        target.scrollLeft =
          startScroll +
          (
            (event.clientX - startX) / travel
          ) * max;
      }
    );

    thumb.addEventListener(
      "pointerup",
      function (event) {
        if (thumb.hasPointerCapture(event.pointerId)) {
          thumb.releasePointerCapture(event.pointerId);
        }
      }
    );

    thumb.addEventListener(
      "pointercancel",
      function (event) {
        if (thumb.hasPointerCapture(event.pointerId)) {
          thumb.releasePointerCapture(event.pointerId);
        }
      }
    );

    track.addEventListener(
      "pointerdown",
      function (event) {
        if (event.target === thumb) return;

        const rect = track.getBoundingClientRect();

        const ratio =
          (event.clientX - rect.left) /
          Math.max(1, rect.width);

        target.scrollLeft =
          ratio *
          (target.scrollWidth - target.clientWidth);
      }
    );

    update();
  }

  function bindVerticalTrack(track) {
    const target = byId(track.dataset.scrollTarget);

    const thumb = track.querySelector(
      ".cm-table-vertical-thumb"
    );

    if (!target || !thumb) return;

    function update() {
      const max =
        target.scrollHeight - target.clientHeight;

      const ratio = target.scrollHeight > 0
        ? target.clientHeight / target.scrollHeight
        : 1;

      const height = Math.max(
        24,
        track.clientHeight * ratio
      );

      thumb.style.height = height + "px";

      const travel = Math.max(
        0,
        track.clientHeight - height
      );

      thumb.style.transform =
        "translateY(" +
        (
          max > 0
            ? travel * target.scrollTop / max
            : 0
        ) +
        "px)";
    }

    target.addEventListener("scroll", update);

    let startY = 0;
    let startScroll = 0;

    thumb.addEventListener(
      "pointerdown",
      function (event) {
        event.preventDefault();

        startY = event.clientY;
        startScroll = target.scrollTop;

        thumb.setPointerCapture(event.pointerId);
      }
    );

    thumb.addEventListener(
      "pointermove",
      function (event) {
        if (!thumb.hasPointerCapture(event.pointerId)) {
          return;
        }

        const max =
          target.scrollHeight - target.clientHeight;

        const travel =
          track.clientHeight - thumb.offsetHeight;

        if (travel <= 0) return;

        target.scrollTop =
          startScroll +
          (
            (event.clientY - startY) / travel
          ) * max;
      }
    );

    thumb.addEventListener(
      "pointerup",
      function (event) {
        if (thumb.hasPointerCapture(event.pointerId)) {
          thumb.releasePointerCapture(event.pointerId);
        }
      }
    );

    thumb.addEventListener(
      "pointercancel",
      function (event) {
        if (thumb.hasPointerCapture(event.pointerId)) {
          thumb.releasePointerCapture(event.pointerId);
        }
      }
    );

    track.addEventListener(
      "pointerdown",
      function (event) {
        if (event.target === thumb) return;

        const rect = track.getBoundingClientRect();

        const ratio =
          (event.clientY - rect.top) /
          Math.max(1, rect.height);

        target.scrollTop =
          ratio *
          (target.scrollHeight - target.clientHeight);
      }
    );

    update();
  }

  /* =======================================================
     COLUMN RESIZE
     ======================================================= */

  function getTableType(table) {
    const section = table &&
      table.closest(".cm-table-section");

    const heading = section &&
      section.querySelector(".cm-table-heading");

    return heading &&
      heading.textContent.includes("সামারি")
        ? "summary"
        : "detail";
  }

  function bindResize(handle, store) {
    handle.addEventListener(
      "pointerdown",
      function (event) {
        event.preventDefault();
        event.stopPropagation();

        const th = handle.closest("th");
        const table = th && th.closest("table");

        if (!th || !table) return;

        const key = th.dataset.column;
        const startX = event.clientX;
        const startWidth =
          th.getBoundingClientRect().width;

        const type = getTableType(table);

        handle.setPointerCapture(event.pointerId);

        function move(moveEvent) {
          if (
            !handle.hasPointerCapture(moveEvent.pointerId)
          ) {
            return;
          }

          const width = Math.max(
            45,
            Math.min(
              600,
              startWidth +
              moveEvent.clientX -
              startX
            )
          );

          th.style.width = width + "px";
          th.style.minWidth = width + "px";

          const index = Array.prototype.indexOf.call(
            th.parentElement.children,
            th
          );

          table.querySelectorAll(
            "tbody tr"
          ).forEach(function (row) {
            const cell = row.children[index];

            if (cell) {
              cell.style.width = width + "px";
              cell.style.minWidth = width + "px";
            }
          });
        }

        function finish() {
          const pref = getPreference(store, type);

          pref.widths[key] = Math.round(
            th.getBoundingClientRect().width
          );

          savePreference(store, type, pref);

          handle.removeEventListener(
            "pointermove",
            move
          );

          handle.removeEventListener(
            "pointerup",
            finish
          );

          handle.removeEventListener(
            "pointercancel",
            finish
          );
        }

        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", finish);
        handle.addEventListener("pointercancel", finish);
      }
    );
  }

  /* =======================================================
     COLUMN REORDER
     ======================================================= */

  function bindColumnReorder(header, store) {
    header.addEventListener(
      "dragstart",
      function (event) {
        event.dataTransfer.setData(
          "text/plain",
          header.dataset.column
        );

        event.dataTransfer.effectAllowed = "move";
      }
    );

    header.addEventListener(
      "dragover",
      function (event) {
        event.preventDefault();

        event.dataTransfer.dropEffect = "move";
      }
    );

    header.addEventListener(
      "drop",
      function (event) {
        event.preventDefault();

        const from = event.dataTransfer.getData(
          "text/plain"
        );

        const to = header.dataset.column;

        if (!from || !to || from === to) return;

        const table = header.closest("table");
        const type = getTableType(table);

        const pref = getPreference(store, type);
        const order = (pref.order || []).slice();

        const fromIndex = order.indexOf(from);
        const toIndex = order.indexOf(to);

        if (fromIndex < 0 || toIndex < 0) return;

        order.splice(fromIndex, 1);
        order.splice(toIndex, 0, from);

        pref.order = order;

        if (savePreference(store, type, pref)) {
          renderStore(store);
        }
      }
    );
  }

  /* =======================================================
     TABLE SETTINGS
     ======================================================= */

  function CMOpenTableSettings(store, type) {
    if (!STORES.includes(store)) return;

    if (
      type !== "summary" &&
      type !== "detail"
    ) {
      return;
    }

    state.settingsStore = store;
    state.settingsType = type;

    const columns = type === "summary"
      ? SUMMARY_COLUMNS
      : DETAIL_COLUMNS;

    const pref = getPreference(store, type);

    const allColumns = columns.concat(
      (pref.custom || []).map(function (column) {
        return [column.key, column.label];
      })
    );

    let modal = byId("cmStorageSettingsModal");

    if (!modal) {
      modal = document.createElement("div");
      modal.id = "cmStorageSettingsModal";
      modal.className = "cm-storage-modal";

      document.body.appendChild(modal);
    }

    let html =
      '<div class="cm-storage-modal-content">' +

      '<button type="button" class="cm-modal-close" ' +
      'onclick="CMCloseTableSettings()">' +
      "বন্ধ করুন</button>" +

      "<h3>" +
      escapeHTML(STORE_LABELS[store]) +
      " — " +
      (
        type === "summary"
          ? "সামারি"
          : "বিস্তারিত"
      ) +
      " সেটিংস</h3>";

    html +=
      "<p>যে কলাম দেখাতে চান সেগুলো নির্বাচন করুন।</p>";

    allColumns.forEach(function (column) {
      const hidden = (
        pref.hidden || []
      ).includes(column[0]);

      html +=
        '<label class="cm-setting-row">' +
        '<input type="checkbox" ' +
        'data-cm-column-visible="' +
        escapeHTML(column[0]) + '"' +
        (hidden ? "" : " checked") +
        "> " +
        escapeHTML(column[1]) +
        "</label>";
    });

    html +=
      '<label class="cm-setting-row">' +
      "সারির উচ্চতা: " +
      '<input type="number" min="32" max="120" ' +
      'id="cmStorageRowHeight" value="' +
      number(pref.rowHeight || 48) +
      '">' +
      "</label>";

    html +=
      '<hr><h4>নিজস্ব কলাম যোগ করুন</h4>' +

      '<input id="cmCustomColumnLabel" ' +
      'placeholder="কলামের নাম">' +

      '<button type="button" ' +
      'onclick="CMAddCustomColumn()">' +
      "কলাম যোগ করুন</button>";

    html +=
      '<button type="button" ' +
      'onclick="CMSaveTableSettings()">' +
      "সেটিংস সংরক্ষণ করুন</button>" +

      "</div>";

    modal.innerHTML = html;
    modal.style.display = "flex";
  }

  function CMCloseTableSettings() {
    const modal = byId("cmStorageSettingsModal");

    if (modal) {
      modal.style.display = "none";
    }
  }

  function CMSaveTableSettings() {
    const store = state.settingsStore;
    const type = state.settingsType;

    if (
      !store ||
      !type ||
      !STORES.includes(store)
    ) {
      return;
    }

    const pref = getPreference(store, type);
    const hidden = [];

    document.querySelectorAll(
      "[data-cm-column-visible]"
    ).forEach(function (input) {
      if (!input.checked) {
        hidden.push(input.dataset.cmColumnVisible);
      }
    });

    pref.hidden = hidden;

    const heightInput = byId("cmStorageRowHeight");

    const height = heightInput
      ? number(heightInput.value)
      : 48;

    pref.rowHeight = Math.max(
      32,
      Math.min(120, height || 48)
    );

    if (savePreference(store, type, pref)) {
      CMCloseTableSettings();
      renderStore(store);
    }
  }

  function CMAddCustomColumn() {
    const store = state.settingsStore;
    const type = state.settingsType;

    if (
      !store ||
      !type ||
      !STORES.includes(store)
    ) {
      return;
    }

    const input = byId("cmCustomColumnLabel");

    const label = input
      ? input.value.trim()
      : "";

    if (!label) {
      alert("কলামের নাম লিখুন।");
      return;
    }

    const pref = getPreference(store, type);
    const custom = pref.custom || [];

    if (
      custom.some(function (column) {
        return String(column.label).toLowerCase() ===
          label.toLowerCase();
      })
    ) {
      alert("এই নামে একটি নিজস্ব কলাম আগে থেকেই আছে।");
      return;
    }

    const key =
      "custom:" +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 7);

    custom.push({
      key: key,
      label: label
    });

    pref.custom = custom;
    pref.order = (pref.order || []).concat(key);

    if (savePreference(store, type, pref)) {
      CMOpenTableSettings(store, type);
    }
  }

  /* =======================================================
     CUSTOM FIELD EDITOR
     ======================================================= */

  function openCustomValueEditor(productId, key) {
    const products = getProducts();

    const matches = products.filter(function (item) {
      return getProductId(item) === String(productId);
    });

    if (matches.length !== 1) {
      alert("পণ্যটি অনন্যভাবে শনাক্ত করা যায়নি।");
      return;
    }

    const product = matches[0];
    const customKey = key.slice(7);

    const value = product.customFields &&
      product.customFields[customKey] != null
        ? product.customFields[customKey]
        : "";

    const next = prompt(
      "নিজস্ব কলামের মান লিখুন:",
      value
    );

    if (next === null) return;

    const workingProducts = products.map(function (item) {
      return JSON.parse(JSON.stringify(item));
    });

    const workingProduct = workingProducts.find(
      function (item) {
        return getProductId(item) === String(productId);
      }
    );

    if (!workingProduct) return;

    if (!workingProduct.customFields) {
      workingProduct.customFields = {};
    }

    workingProduct.customFields[customKey] = next;

    const saved = requireCore().saveProducts(
      workingProducts
    );

    if (saved === false) {
      alert("তথ্য সংরক্ষণ করা যায়নি।");
      return;
    }

    renderAll();
  }

  /* =======================================================
     PRODUCT DETAILS
     ======================================================= */

  function CMShowProductDetails(productId) {
    const matches = getProducts().filter(function (item) {
      return getProductId(item) === String(productId);
    });

    if (matches.length !== 1) {
      alert("পণ্যটি অনন্যভাবে শনাক্ত করা যায়নি।");
      return;
    }

    const product = matches[0];

    let modal = byId("cmProductDetailsModal");

    if (!modal) {
      modal = document.createElement("div");
      modal.id = "cmProductDetailsModal";
      modal.className = "cm-storage-modal";

      document.body.appendChild(modal);
    }

    const mainResult = getStockForView(
      product,
      "main"
    );

    const reservedResult = getStockForView(
      product,
      "reserved"
    );

    const stockWarning =
      !mainResult.valid ||
      !reservedResult.valid;

    const totalStock = stockWarning
      ? "সম্পূর্ণ হিসাব করা যায়নি"
      : mainResult.value + reservedResult.value;

    const fields = [
      ["পণ্যের নাম", getProductName(product)],
      ["Product ID", getProductId(product)],
      ["ক্যাটাগরি", product.category],
      ["কোম্পানি", product.company],
      ["ব্র্যান্ড", product.brand],
      ["একক", product.unit],

      [
        "প্রধান স্টক",
        mainResult.valid
          ? mainResult.value
          : "ডেটা অনুপলব্ধ"
      ],

      [
        "সংরক্ষিত স্টক",
        reservedResult.valid
          ? reservedResult.value
          : "ডেটা অনুপলব্ধ"
      ],

      ["মোট স্টক", totalStock],
      ["অবস্থা", getProductStatus(product)]
    ];

    let html =
      '<div class="cm-storage-modal-content">' +

      '<button type="button" class="cm-modal-close" ' +
      'onclick="CMCloseProductDetails()">' +
      "বন্ধ করুন</button>" +

      "<h3>পণ্যের বিস্তারিত</h3>";

    if (stockWarning) {
      html +=
        '<div class="cm-storage-error">' +
        "সতর্কতা: একটি বা একাধিক স্টোরের ডেটা পড়া যায়নি। " +
        "মোট স্টক সম্পূর্ণভাবে হিসাব করা সম্ভব হয়নি।" +
        "</div>";
    }

    fields.forEach(function (field) {
      html +=
        '<div class="cm-detail-line">' +
        "<strong>" +
        escapeHTML(field[0]) +
        ":</strong> " +
        escapeHTML(
          field[1] == null ? "—" : field[1]
        ) +
        "</div>";
    });

    html += "</div>";

    modal.innerHTML = html;
    modal.style.display = "flex";
  }

  function CMCloseProductDetails() {
    const modal = byId("cmProductDetailsModal");

    if (modal) {
      modal.style.display = "none";
    }
  }

  /* =======================================================
     PRODUCT SELECTION
     ======================================================= */

  function CMSelectStorageProduct(input) {
    if (!input) return;

    const productId = String(
      input.dataset.productId || ""
    );

    const store = String(
      input.dataset.productStore || ""
    );

    if (!STORES.includes(store) || !productId) {
      alert("পণ্যের পরিচয় সঠিক নয়।");
      return;
    }

    if (input.checked) {
      const matches = getProducts().filter(
        function (product) {
          return getProductId(product) === productId;
        }
      );

      if (matches.length !== 1) {
        alert(
          "এই Product ID অনন্য নয়। পণ্য নির্বাচন করা যাচ্ছে না।"
        );

        state.selectedProductId = null;
        state.selectedProductStore = null;

        renderStore(store);
        return;
      }

      state.selectedProductId = productId;
      state.selectedProductStore = store;

    } else if (
      state.selectedProductId === productId &&
      state.selectedProductStore === store
    ) {
      state.selectedProductId = null;
      state.selectedProductStore = null;
      state.transferPreview = null;
    }

    renderStore(store);
  }

  /* =======================================================
     OPEN / CLOSE STORE
     ======================================================= */

  function CMOpenStore(store) {
    if (!STORES.includes(store)) {
      alert("স্টোর নির্বাচন সঠিক নয়।");
      return;
    }

    const mainPanel = byId("mainStorePanel");
    const reservedPanel = byId("reservedStorePanel");
    const oldTransferPanel = byId("transferPanel");

    if (!mainPanel || !reservedPanel) {
      console.error("স্টোর প্যানেল পাওয়া যায়নি।");
      return;
    }

    mainPanel.hidden = store !== "main";
    reservedPanel.hidden = store !== "reserved";

    if (oldTransferPanel) {
      oldTransferPanel.hidden = true;
    }

    state.activeStore = store;

    state.selectedProductId = null;
    state.selectedProductStore = null;
    state.transferPreview = null;

    CMRenderStore(store);
  }

  function CMClosePanels() {
    const mainPanel = byId("mainStorePanel");
    const reservedPanel = byId("reservedStorePanel");
    const oldTransferPanel = byId("transferPanel");

    if (mainPanel) mainPanel.hidden = true;
    if (reservedPanel) reservedPanel.hidden = true;

    if (oldTransferPanel) {
      oldTransferPanel.hidden = true;
    }

    state.selectedProductId = null;
    state.selectedProductStore = null;
    state.transferPreview = null;
  }

  /* =======================================================
     INLINE FIFO TRANSFER PREVIEW
     ======================================================= */

  function CMPrepareInlineTransfer(
    from,
    to,
    productId,
    qty
  ) {
    if (state.transferBusy) return;

    const previewBox = byId(
      "cmInlineTransferPreview"
    );

    try {
      const core = requireCore();

      if (
        !STORES.includes(from) ||
        !STORES.includes(to) ||
        from === to
      ) {
        throw new Error(
          "উৎস বা গন্তব্য স্টোর সঠিক নয়।"
        );
      }

      productId = String(productId || "");

      if (
        !productId ||
        state.selectedProductId !== productId ||
        state.selectedProductStore !== from
      ) {
        throw new Error(
          "নির্বাচিত পণ্যের পরিচয় পরিবর্তিত হয়েছে।"
        );
      }

      qty = Number(qty);

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("সঠিক পরিমাণ লিখুন।");
      }

      const matches = getProducts().filter(
        function (product) {
          return getProductId(product) === productId;
        }
      );

      if (matches.length !== 1) {
        throw new Error(
          "পণ্যের Product ID অনন্য নয়।"
        );
      }

      const product = matches[0];

      const integrity =
        core.validateStoreIntegrity(product);

      if (!integrity || integrity.valid !== true) {
        throw new Error(
          "পণ্যের স্টক ডেটায় সমস্যা আছে। " +
          "ট্রান্সফারের আগে স্টক ডেটা পরীক্ষা করুন।"
        );
      }

      const beforeSource = getStock(product, from);
      const beforeDestination = getStock(product, to);

      if (qty > beforeSource) {
        throw new Error(
          "উৎস স্টোরে পর্যাপ্ত স্টক নেই।"
        );
      }

      const plan = core.planFIFO(
        product,
        from,
        qty
      );

      if (
        !plan ||
        !Array.isArray(plan.allocations) ||
        plan.allocations.length === 0 ||
        String(plan.productId) !== productId ||
        plan.store !== from ||
        Math.abs(
          number(plan.requestedQty) - qty
        ) > 0.0000001
      ) {
        throw new Error(
          "সঠিক FIFO পরিকল্পনা পাওয়া যায়নি।"
        );
      }

      const plannedQty = plan.allocations.reduce(
        function (total, allocation) {
          return total + number(allocation.qty);
        },
        0
      );

      if (
        Math.abs(plannedQty - qty) > 0.0000001
      ) {
        throw new Error(
          "FIFO ব্যাচের মোট পরিমাণ মিলছে না।"
        );
      }

      plan.allocations.forEach(
        function (allocation) {
          if (
            !allocation.batchId ||
            !allocation.originalBatchId ||
            number(allocation.qty) <= 0 ||
            !Number.isFinite(Number(allocation.cost)) ||
            number(allocation.cost) < 0
          ) {
            throw new Error(
              "FIFO ব্যাচের পরিচয় বা ক্রয়মূল্য যাচাই করা যায়নি।"
            );
          }
        }
      );

      state.transferPreview = {
        productId: productId,
        from: from,
        to: to,
        qty: qty,
        beforeSource: beforeSource,
        beforeDestination: beforeDestination,
        plan: plan
      };

      const productName = escapeHTML(
        getProductName(product) || "নামহীন পণ্য"
      );

      const allocationRows = plan.allocations.map(
        function (item, index) {
          return (
            "<tr>" +
              "<td>" + (index + 1) + "</td>" +
              "<td>" +
                escapeHTML(item.batchId) +
              "</td>" +
              "<td>" +
                number(item.qty).toLocaleString("en-IN") +
              "</td>" +
              "<td>" +
                money(
                  number(item.qty) *
                  number(item.cost)
                ) +
              "</td>" +
            "</tr>"
          );
        }
      ).join("");

      if (!previewBox) {
        throw new Error(
          "ট্রান্সফার Preview প্রদর্শনের জায়গা পাওয়া যায়নি।"
        );
      }

      previewBox.innerHTML =
        '<div class="cm-transfer-preview-card">' +

          "<h3>ট্রান্সফার নিশ্চিতকরণ</h3>" +

          "<p><strong>পণ্য:</strong> " +
          productName + "</p>" +

          "<p><strong>Product ID:</strong> " +
          escapeHTML(productId) + "</p>" +

          "<p><strong>পরিমাণ:</strong> " +
          qty.toLocaleString("en-IN") + "</p>" +

          "<p><strong>যেখান থেকে:</strong> " +
          escapeHTML(STORE_LABELS[from]) +
          "</p>" +

          "<p><strong>যেখানে যাবে:</strong> " +
          escapeHTML(STORE_LABELS[to]) +
          "</p>" +

          "<hr>" +

          "<p><strong>ট্রান্সফারের আগে উৎস স্টক:</strong> " +
          beforeSource.toLocaleString("en-IN") +
          "</p>" +

          "<p><strong>ট্রান্সফারের আগে গন্তব্য স্টক:</strong> " +
          beforeDestination.toLocaleString("en-IN") +
          "</p>" +

          "<p><strong>FIFO অনুযায়ী ব্যাচের ক্রয়মূল্য:</strong> " +
          money(plan.totalCost) +
          "</p>" +

          "<h4>FIFO ব্যাচ বিবরণ</h4>" +

          '<div class="cm-transfer-table-wrap">' +
            '<table class="cm-transfer-table">' +
              "<thead><tr>" +
                "<th>ক্রম</th>" +
                "<th>Batch ID</th>" +
                "<th>পরিমাণ</th>" +
                "<th>ক্রয়মূল্য</th>" +
              "</tr></thead>" +
              "<tbody>" +
                allocationRows +
              "</tbody>" +
            "</table>" +
          "</div>" +

          "<p>পণ্য, পরিমাণ এবং গন্তব্য যাচাই করে নিশ্চিত করুন।</p>" +

          '<div class="cm-transfer-actions">' +

            '<button type="button" ' +
            'id="cmConfirmTransferButton">' +
            "ট্রান্সফার নিশ্চিত করুন" +
            "</button>" +

            '<button type="button" ' +
            'id="cmCancelTransferButton">' +
            "বাতিল করুন" +
            "</button>" +

          "</div>" +

        "</div>";

      previewBox.hidden = false;

      const confirmButton = byId(
        "cmConfirmTransferButton"
      );

      const cancelButton = byId(
        "cmCancelTransferButton"
      );

      if (confirmButton) {
        confirmButton.addEventListener(
          "click",
          CMConfirmTransfer
        );
      }

      if (cancelButton) {
        cancelButton.addEventListener(
          "click",
          CMCancelTransferPreview
        );
      }

    } catch (error) {
      state.transferPreview = null;

      if (previewBox) {
        previewBox.innerHTML = "";
        previewBox.hidden = true;
      }

      console.error(
        "Transfer preview error:",
        error
      );

      alert(
        "স্থানান্তরের পরিকল্পনা তৈরি করা যায়নি।\n" +
        (error.message || "অজানা সমস্যা")
      );
    }
  }

  /* =======================================================
     CANCEL TRANSFER PREVIEW
     ======================================================= */

  function CMCancelTransferPreview() {
    if (state.transferBusy) return;

    state.transferPreview = null;

    [
      "transferPreview",
      "cmInlineTransferPreview"
    ].forEach(function (id) {
      const box = byId(id);

      if (box) {
        box.innerHTML = "";
        box.hidden = true;
      }
    });

    const qtyInput = byId(
      "cmInlineTransferQty"
    );

    if (qtyInput) {
      qtyInput.value = "";
    }

    const oldQtyInput = byId("transferQty");

    if (oldQtyInput) {
      oldQtyInput.value = "";
    }
  }

  /* =======================================================
     CONFIRM TRANSFER
     ======================================================= */

  function CMConfirmTransfer() {
    if (state.transferBusy) return;

    const preview = state.transferPreview;

    if (!preview) {
      alert(
        "আগে স্থানান্তর পরিকল্পনা তৈরি করুন।"
      );
      return;
    }

    state.transferBusy = true;

    const confirmButton = byId(
      "cmConfirmTransferButton"
    );

    if (confirmButton) {
      confirmButton.disabled = true;
      confirmButton.textContent = "সংরক্ষণ হচ্ছে...";
    }

    try {
      const core = requireCore();

      const currentProducts = getProducts();

      const matches = currentProducts.filter(
        function (product) {
          return getProductId(product) ===
            preview.productId;
        }
      );

      if (matches.length !== 1) {
        throw new Error(
          "পণ্যের পরিচয় অনন্য নয়।"
        );
      }

      const sourceProduct = matches[0];

      const sourceNow = getStock(
        sourceProduct,
        preview.from
      );

      const destinationNow = getStock(
        sourceProduct,
        preview.to
      );

      if (
        sourceNow !== preview.beforeSource ||
        destinationNow !== preview.beforeDestination
      ) {
        throw new Error(
          "পরিকল্পনার পর স্টকের পরিমাণ বদলে গেছে। " +
          "নতুন করে পরিকল্পনা করুন।"
        );
      }

      const integrity =
        core.validateStoreIntegrity(sourceProduct);

      if (!integrity || integrity.valid !== true) {
        throw new Error(
          "স্টোর ডেটা যাচাই করা যায়নি।"
        );
      }

      // সম্পূর্ণ পণ্যের অ্যারে আলাদা working copy
      const workingProducts = currentProducts.map(
        function (product) {
          return JSON.parse(
            JSON.stringify(product)
          );
        }
      );

      const workingProduct = workingProducts.find(
        function (product) {
          return getProductId(product) ===
            preview.productId;
        }
      );

      if (!workingProduct) {
        throw new Error(
          "ট্রান্সফারের পণ্য working copy-তে পাওয়া যায়নি।"
        );
      }

      // Core-ই স্টক পরিবর্তন করবে
      const transferRecord = core.transferStock(
        workingProduct,
        preview.from,
        preview.to,
        preview.qty
      );

      if (
        !transferRecord ||
        !transferRecord.transferId ||
        String(transferRecord.productId) !==
          preview.productId ||
        transferRecord.from !== preview.from ||
        transferRecord.to !== preview.to ||
        number(transferRecord.qty) !== preview.qty
      ) {
        throw new Error(
          "Core থেকে সঠিক Transfer Record পাওয়া যায়নি।"
        );
      }

      const existingTransfers = core.getTransfers();

      if (!Array.isArray(existingTransfers)) {
        throw new Error(
          "Transfer Record তালিকা পড়া যায়নি।"
        );
      }

      const nextTransfers = existingTransfers.slice();

      if (
        nextTransfers.some(function (record) {
          return record.transferId ===
            transferRecord.transferId;
        })
      ) {
        throw new Error(
          "একই Transfer ID আগে থেকেই আছে।"
        );
      }

      nextTransfers.push(transferRecord);

      // স্টক এবং Transfer Record একসঙ্গে সংরক্ষণ
      const saveResult = core.saveTransferTransaction(
        workingProducts,
        nextTransfers
      );

      if (
        !saveResult ||
        saveResult.success !== true ||
        saveResult.verified !== true
      ) {
        throw new Error(
          "স্টক ও Transfer Record সংরক্ষণ নিশ্চিত করা যায়নি।"
        );
      }

      // Read-after-write verification
      const savedProducts = core.getProducts();

      const savedMatches = savedProducts.filter(
        function (product) {
          return getProductId(product) ===
            preview.productId;
        }
      );

      if (savedMatches.length !== 1) {
        throw new Error(
          "সংরক্ষণের পরে পণ্যের পরিচয় যাচাই করা যায়নি।"
        );
      }

      const savedProduct = savedMatches[0];

      const expectedSource =
        preview.beforeSource - preview.qty;

      const expectedDestination =
        preview.beforeDestination + preview.qty;

      const actualSource = getStock(
        savedProduct,
        preview.from
      );

      const actualDestination = getStock(
        savedProduct,
        preview.to
      );

      if (
        Math.abs(actualSource - expectedSource) >
          0.0000001 ||
        Math.abs(actualDestination - expectedDestination) >
          0.0000001
      ) {
        throw new Error(
          "সংরক্ষণের পরে স্টক মিলছে না। " +
          "ডেটা পুনরায় পরীক্ষা করা জরুরি।"
        );
      }

      const savedTransfers = core.getTransfers();

      const recordExists = Array.isArray(savedTransfers) &&
        savedTransfers.some(function (record) {
          return record.transferId ===
            transferRecord.transferId;
        });

      if (!recordExists) {
        throw new Error(
          "Transfer Record সংরক্ষণ যাচাই করা যায়নি।"
        );
      }

      state.transferPreview = null;

      state.selectedProductId = null;
      state.selectedProductStore = null;

      renderAll();

      alert(
        "স্থানান্তর সফল হয়েছে।\n\n" +
        "উৎস স্টক: " + actualSource + "\n" +
        "গন্তব্য স্টক: " + actualDestination + "\n" +
        "Transfer ID: " + transferRecord.transferId
      );

    } catch (error) {
      console.error(
        "Storage transfer error:",
        error
      );

      alert(
        "স্থানান্তর সম্পন্ন হয়েছে বলে নিশ্চিত করা যাচ্ছে না।\n\n" +
        (error.message || "অজানা সমস্যা") +
        "\n\nবর্তমান স্টক ও Transfer Record পরীক্ষা না করে " +
        "একই স্থানান্তর আবার করবেন না।"
      );

    } finally {
      state.transferBusy = false;

      const button = byId(
        "cmConfirmTransferButton"
      );

      if (button) {
        button.disabled = false;
        button.textContent = "ট্রান্সফার নিশ্চিত করুন";
      }
    }
  }

  /* =======================================================
     PUBLIC STORE FUNCTIONS
     ======================================================= */

  function CMRenderStore(store) {
    if (STORES.includes(store)) {
      renderStore(store);
      return;
    }

    renderAll();
  }

  function CMChangePage(store, page) {
    if (!STORES.includes(store)) return;

    state.page[store] = Math.max(
      1,
      number(page) || 1
    );

    renderStore(store);
  }

  /* =======================================================
     MIGRATION
     ======================================================= */

  function CMPreviewMigration() {
    try {
      const report = requireCore().previewMigration();

      const output = byId("migrationReport");

      if (output) {
        output.textContent = JSON.stringify(
          report,
          null,
          2
        );
      }

      return report;

    } catch (error) {
      alert(
        "Migration রিপোর্ট তৈরি করা যায়নি: " +
        error.message
      );

      return null;
    }
  }

  function CMRunApprovedMigration() {
    alert(
      "এই Storage সংস্করণে Migration স্বয়ংক্রিয়ভাবে চালানো হয় না। " +
      "আগে Core Migration Report ও Backup যাচাই করতে হবে।"
    );
  }

  /* =======================================================
     EVENT DELEGATION
     ======================================================= */

  // Custom field editor
  document.addEventListener(
    "click",
    function (event) {
      const cell = event.target.closest(
        "td[data-column]"
      );

      if (!cell) return;

      const key = cell.dataset.column;

      if (
        !key ||
        key.indexOf("custom:") !== 0
      ) {
        return;
      }

      const row = cell.closest("tr");

      if (!row) return;

      const productId = row.dataset.productId;

      if (!productId) {
        alert("পণ্যের পরিচয় পাওয়া যায়নি।");
        return;
      }

      openCustomValueEditor(productId, key);
    }
  );

  // Details button
  document.addEventListener(
    "click",
    function (event) {
      const button = event.target.closest(
        '[data-cm-action="details"]'
      );

      if (!button) return;

      const row = button.closest("tr");

      if (!row) return;

      CMShowProductDetails(
        row.dataset.productId
      );
    }
  );

  /* =======================================================
     SEARCH EVENTS
     ======================================================= */

  function bindSearchInputs() {
    [
      {
        id: "mainStoreSearch",
        store: "main"
      },
      {
        id: "reservedStoreSearch",
        store: "reserved"
      }
    ].forEach(function (item) {
      const input = byId(item.id);

      if (!input || input.dataset.cmSearchBound === "1") {
        return;
      }

      input.dataset.cmSearchBound = "1";

      input.addEventListener(
        "input",
        function () {
          renderStore(item.store);
        }
      );
    });
  }

  /* =======================================================
     STYLES
     ======================================================= */

  function installStyles() {
    if (byId("cmStorageV220Styles")) return;

    const style = document.createElement("style");

    style.id = "cmStorageV220Styles";

    style.textContent = `
      .cm-category-block {
        width: 100%;
        margin: 10px 0 22px;
      }

      .cm-category-heading {
        font-weight: 700;
        margin: 8px 0;
      }

      .cm-category-summary {
        font-size: 13px;
        margin: 6px 0 12px;
        overflow-wrap: anywhere;
      }

      .cm-store-toolbar-inner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        width: 100%;
        margin: 8px 0 12px;
        padding: 8px;
        box-sizing: border-box;
        background: #f1f5f9;
        color: #172033;
        border: 1px solid #dbe3ec;
        border-radius: 8px;
      }

      .cm-toolbar-selection {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        width: 100%;
        font-size: 13px;
      }

      .cm-toolbar-stock {
        opacity: .8;
      }

      .cm-toolbar-transfer {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        width: 100%;
      }

      .cm-toolbar-transfer input {
        flex: 1 1 120px;
        min-width: 0;
        height: 36px;
        padding: 6px 9px;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        box-sizing: border-box;
        font-size: 13px;
      }

      .cm-toolbar-transfer button {
        flex: 1 1 150px;
        min-height: 36px;
        padding: 7px 12px;
        border: 0;
        border-radius: 6px;
        background: #2563eb;
        color: #fff;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .cm-toolbar-transfer button:disabled {
        opacity: .5;
        cursor: not-allowed;
      }

      .cm-table-section {
        width: 100%;
        margin: 14px 0 22px;
      }

      .cm-table-heading {
        font-weight: 700;
        margin-bottom: 8px;
      }

      .cm-table-layout {
        display: grid;
        grid-template-columns: 12px minmax(0, 1fr);
        grid-template-rows: minmax(180px, 280px) 12px;
        gap: 5px;
        width: 100%;
      }

      .cm-table-scroll {
        min-width: 0;
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        border: 1px solid #8885;
        touch-action: pan-x pan-y;
      }

      .cm-storage-table {
        border-collapse: collapse;
        table-layout: fixed;
        width: max-content;
        min-width: 100%;
        font-size: 10px;
      }

      .cm-storage-table th,
      .cm-storage-table td {
        border: 1px solid #8885;
        padding: 4px 5px;
        line-height: 1.3;
        text-align: left;
        vertical-align: middle;
        overflow-wrap: anywhere;
        box-sizing: border-box;
      }

      .cm-storage-table th {
        position: relative;
        white-space: nowrap;
        background: #8882;
        user-select: none;
        font-size: 10px;
      }

      .cm-storage-photo {
        width: 32px;
        height: 32px;
        object-fit: contain;
      }

      .cm-select-column {
        text-align: center !important;
        width: 45px;
        min-width: 45px;
      }

      .cm-product-select {
        width: 17px;
        height: 17px;
        cursor: pointer;
      }

      .cm-resize-handle {
        position: absolute;
        top: 0;
        right: 0;
        width: 9px;
        height: 100%;
        cursor: col-resize;
        touch-action: none;
      }

      .cm-table-horizontal-track {
        grid-column: 2;
        height: 10px;
        background: #8883;
        border-radius: 8px;
        position: relative;
        touch-action: none;
      }

      .cm-table-horizontal-thumb {
        position: absolute;
        left: 0;
        top: 0;
        height: 10px;
        min-width: 24px;
        border-radius: 8px;
        background: #888;
        touch-action: none;
      }

      .cm-table-vertical-track {
        grid-row: 1;
        grid-column: 1;
        width: 10px;
        position: relative;
        background: #8883;
        border-radius: 8px;
        touch-action: none;
      }

      .cm-table-vertical-thumb {
        position: absolute;
        left: 0;
        top: 0;
        width: 10px;
        min-height: 24px;
        border-radius: 8px;
        background: #888;
        touch-action: none;
      }

      .cm-settings-button,
      .cm-detail-button {
        padding: 5px 9px;
        cursor: pointer;
      }

      .cm-storage-modal {
        display: none;
        position: fixed;
        inset: 0;
        z-index: 99999;
        background: #0009;
        align-items: center;
        justify-content: center;
        padding: 12px;
      }

      .cm-storage-modal-content {
        width: min(560px, 100%);
        max-height: 85vh;
        overflow: auto;
        background: Canvas;
        color: CanvasText;
        padding: 16px;
        border-radius: 10px;
      }

      .cm-storage-modal-content input:not([type="checkbox"]) {
        max-width: 100%;
        padding: 8px;
        margin: 5px;
      }

      .cm-storage-modal-content button {
        margin: 5px;
        padding: 8px 12px;
      }

      .cm-modal-close {
        float: right;
      }

      .cm-setting-row,
      .cm-detail-line {
        display: block;
        padding: 7px 3px;
        border-bottom: 1px solid #8884;
      }

      .cm-storage-error {
        padding: 12px;
        border: 1px solid #b44;
        color: #b44;
      }

      .cm-transfer-preview-card {
        margin: 10px 0;
        padding: 12px;
        border: 1px solid #8886;
        border-radius: 8px;
        line-height: 1.8;
        overflow-wrap: anywhere;
      }

      .cm-transfer-table-wrap {
        width: 100%;
        overflow-x: auto;
      }

      .cm-transfer-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }

      .cm-transfer-table th,
      .cm-transfer-table td {
        padding: 6px;
        border: 1px solid #8885;
        text-align: left;
      }

      .cm-transfer-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }

      .cm-transfer-actions button {
        flex: 1 1 130px;
        min-height: 38px;
        padding: 8px 12px;
        border: 0;
        border-radius: 6px;
        cursor: pointer;
      }

      #cmConfirmTransferButton {
        background: #166534;
        color: #fff;
      }

      #cmCancelTransferButton {
        background: #64748b;
        color: #fff;
      }

      @media (max-width: 480px) {
        .cm-store-toolbar-inner {
          gap: 6px;
          padding: 6px;
        }

        .cm-toolbar-transfer input,
        .cm-toolbar-transfer button {
          flex: 1 1 100%;
        }

        .cm-table-layout {
          grid-template-rows: minmax(160px, 260px) 12px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* =======================================================
     PUBLIC API
     ======================================================= */

  window.CMStorage = {
    version: VERSION,
    requiredCoreVersion: REQUIRED_CORE_VERSION,

    render: renderAll,
    renderStore: renderStore,

    getStoreProducts: getStoreProducts,
    getStoreTotals: getStoreTotals
  };

  window.CMOpenStore = CMOpenStore;
  window.CMClosePanels = CMClosePanels;

  window.CMRenderStore = CMRenderStore;
  window.CMChangePage = CMChangePage;

  window.CMPrepareInlineTransfer =
    CMPrepareInlineTransfer;

  window.CMConfirmTransfer =
    CMConfirmTransfer;

  window.CMCancelTransferPreview =
    CMCancelTransferPreview;

  window.CMSelectStorageProduct =
    CMSelectStorageProduct;

  window.CMShowProductDetails =
    CMShowProductDetails;

  window.CMCloseProductDetails =
    CMCloseProductDetails;

  window.CMOpenTableSettings =
    CMOpenTableSettings;

  window.CMCloseTableSettings =
    CMCloseTableSettings;

  window.CMSaveTableSettings =
    CMSaveTableSettings;

  window.CMAddCustomColumn =
    CMAddCustomColumn;

  window.CMPreviewMigration =
    CMPreviewMigration;

  window.CMRunApprovedMigration =
    CMRunApprovedMigration;

  /* =======================================================
     INITIALIZATION
     ======================================================= */

  installStyles();

  function initialize() {
    try {
      requireCore();

      bindSearchInputs();

      renderAll();

    } catch (error) {
      console.error(
        "CM Storage initialization:",
        error
      );

      const main = byId("mainStoreProducts");
      const reserved = byId("reservedStoreProducts");

      const message =
        '<div class="cm-storage-error">' +
        escapeHTML(error.message) +
        "</div>";

      if (main) {
        main.innerHTML = message;
      }

      if (reserved) {
        reserved.innerHTML = message;
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize
    );
  } else {
    initialize();
  }

})(window, document);
