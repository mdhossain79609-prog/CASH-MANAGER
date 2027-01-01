/* =========================================================
   CASH MANAGER - STORAGE MANAGEMENT
   Version: 2.3.0

   Compatible target: CMStockCore 1.4.1

   Main Store + Reserved Store
   Category-wise Summary + Detailed Tables
   Independent Store Preferences
   Column Visibility / Custom Columns
   Column Resize / Reorder
   Compact Table Layout
   Summary Footer in Both Tables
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

  const VERSION = "2.3.0";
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
    serial: 45,
    photo: 48,
    name: 115,
    company: 85,
    category: 78,
    subcategory: 85,
    brand: 70,
    pack: 65,
    unit: 48,
    productId: 100,
    shopSerial: 70,
    companyCode: 80,
    barcode: 95,
    qrCode: 85,
    status: 70,
    productStatus: 75,
    stock: 65,
    mainStock: 70,
    reservedStock: 70,
    purchasePrice: 75,
    averageCost: 80,
    latestCost: 80,
    salePrice: 75,
    wholesalePrice: 80,
    retailPrice: 75,
    stockValue: 95,
    salesValue: 95,
    profit: 75,
    margin: 65,
    supplier: 85,
    purchaseDate: 80,
    purchaseId: 95,
    minimumStock: 70,
    expiryDate: 80,
    location: 75,
    notification: 85,
    description: 110,
    comment: 90,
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
   
/* =========================================
   STORAGE TRANSFER SAFETY LOCK
========================================= */

const CM_TRANSFER_LOCK_KEY = "cm_storage_transfer_safety_lock";

function CMIsTransferLocked() {
  return localStorage.getItem(CM_TRANSFER_LOCK_KEY) === "1";
}

function CMLockStorageTransfer(reason) {
  try {
    localStorage.setItem(CM_TRANSFER_LOCK_KEY, "1");

    if (localStorage.getItem(CM_TRANSFER_LOCK_KEY) !== "1") {
      throw new Error("Transfer Lock সংরক্ষণ ব্যর্থ।");
    }

    console.error("STORAGE TRANSFER LOCKED:", reason);
    return true;

  } catch (error) {
    console.error("জরুরি Transfer Lock ব্যর্থ:", error);
    return false;
  }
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
  "saveTransfers",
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

  function formatNumber(value) {
    return number(value).toLocaleString("en-IN", {
      maximumFractionDigits: 3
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
        rowHeight: 34
      },

      detail: {
        hidden: [],
        order: DETAIL_COLUMNS.map(function (c) {
          return c[0];
        }),
        widths: {},
        custom: [],
        rowHeight: 34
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
  let productCount = 0;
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

      productCount++;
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
    products: productCount,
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
function getVerifiedStockValue(product, store) {
  try {
    const result = getStockForView(product, store);

    if (!result || !result.valid) {
      return null;
    }

    return result.value;
  } catch (error) {
    console.warn(
      "স্টক যাচাই ব্যর্থ:",
      getProductId(product),
      store,
      error
    );

    return null;
  }
}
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
        return product.totalPurchase != null
          ? product.totalPurchase
          : (
              product.totalPurchased != null
                ? product.totalPurchased
                : ""
            );

      case "totalSold":
        return product.totalSold != null
          ? product.totalSold
          : (
              product.soldQty != null
                ? product.soldQty
                : ""
            );

      case "mainStock":
  return getVerifiedStockValue(product, "main") ?? "যাচাই হয়নি";

case "reservedStock":
  return getVerifiedStockValue(product, "reserved") ?? "যাচাই হয়নি";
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
  return getVerifiedStockValue(product, store) ?? "যাচাই হয়নি";

      case "purchasePrice":
        return getPurchasePrice(product, store);

      case "averageCost":
        return getAverageCost(product, store);

      case "latestCost":
        return getLatestCost(product, store);

      case "stockValue":
        return getStockValue(product, store);

      case "salesValue": {
  const stock = getVerifiedStockValue(product, store);

  if (stock === null) return "যাচাই হয়নি";

  return stock * getSalePrice(product);
}

case "profit": {
  const stock = getVerifiedStockValue(product, store);

  if (stock === null) return "যাচাই হয়নি";

  const average = getAverageCost(product, store);
  const sale = getSalePrice(product);

  return stock * (sale - average);
}

      case "margin": {
  const stock = getVerifiedStockValue(product, store);

  if (stock === null) return "যাচাই হয়নি";

  const sale = getSalePrice(product);

  if (sale <= 0) return 0;

  const average = getAverageCost(product, store);

  return ((sale - average) / sale) * 100;
}

      default:
        return "";
    }
  }

  /* =======================================================
     TABLE SUMMARY CALCULATION
     ======================================================= */

  function getTableSummary(products, store) {
    const summary = {
      count: 0,
      stock: 0,
      mainStock: 0,
      reservedStock: 0,
      stockValue: 0,
      salesValue: 0,
      profit: 0,
      totalPurchase: 0,
      totalSold: 0,
      hasTotalPurchase: false,
      hasTotalSold: false
    };

    products.forEach(function (product) {
      const stockResult = getStockForView(product, store);

      if (!stockResult.valid) {
        return;
      }

      const stock = stockResult.value;
       summary.count++;
      const costValue = getStockValue(product, store);
      const saleValue = stock * getSalePrice(product);

      summary.stock += stock;
      summary.stockValue += costValue;
      summary.salesValue += saleValue;
      summary.profit += saleValue - costValue;

      const mainResult = getStockForView(product, "main");
const reservedResult = getStockForView(product, "reserved");

if (mainResult.valid) {
  summary.mainStock += mainResult.value;
}

if (reservedResult.valid) {
  summary.reservedStock += reservedResult.value;
}

      const purchaseValue =
        product.totalPurchase != null
          ? Number(product.totalPurchase)
          : (
              product.totalPurchased != null
                ? Number(product.totalPurchased)
                : null
            );

      if (
        purchaseValue !== null &&
        Number.isFinite(purchaseValue)
      ) {
        summary.totalPurchase += purchaseValue;
        summary.hasTotalPurchase = true;
      }

      const soldValue =
        product.totalSold != null
          ? Number(product.totalSold)
          : (
              product.soldQty != null
                ? Number(product.soldQty)
                : null
            );

      if (
        soldValue !== null &&
        Number.isFinite(soldValue)
      ) {
        summary.totalSold += soldValue;
        summary.hasTotalSold = true;
      }
    });

    summary.averageCost = summary.stock > 0
      ? summary.stockValue / summary.stock
      : 0;

    summary.averageSalePrice = summary.stock > 0
      ? summary.salesValue / summary.stock
      : 0;

    summary.margin = summary.salesValue > 0
      ? (summary.profit / summary.salesValue) * 100
      : 0;

    return summary;
  }

  function getSummaryCellValue(key, summary) {
    switch (key) {
      case "serial":
        return "সামারি";

      case "name":
        return "মোট হিসাব";

      case "stock":
        return formatNumber(summary.stock);

      case "mainStock":
        return formatNumber(summary.mainStock);

      case "reservedStock":
        return formatNumber(summary.reservedStock);

      case "purchasePrice":
      case "averageCost":
        return money(summary.averageCost);

      case "salePrice":
        return money(summary.averageSalePrice);

      case "stockValue":
        return money(summary.stockValue);

      case "salesValue":
        return money(summary.salesValue);

      case "profit":
        return money(summary.profit);

      case "margin":
        return summary.margin.toFixed(2) + "%";

      case "totalPurchase":
        return summary.hasTotalPurchase
          ? formatNumber(summary.totalPurchase)
          : "—";

      case "totalSold":
        return summary.hasTotalSold
          ? formatNumber(summary.totalSold)
          : "—";

      case "photo":
      case "company":
      case "category":
      case "subcategory":
      case "brand":
      case "pack":
      case "unit":
      case "productId":
      case "shopSerial":
      case "companyCode":
      case "barcode":
      case "qrCode":
      case "status":
      case "productStatus":
      case "latestCost":
      case "wholesalePrice":
      case "retailPrice":
      case "supplier":
      case "purchaseDate":
      case "purchaseId":
      case "minimumStock":
      case "expiryDate":
      case "location":
      case "notification":
      case "description":
      case "comment":
      case "actions":
        return "";

      default:
        return "";
    }
  }

  function renderSummaryCell(key, summary) {
    return escapeHTML(
      getSummaryCellValue(key, summary)
    );
  }

  /* =======================================================
     NORMAL TABLE CELL
     ======================================================= */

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

    if (
      [
        "stock",
        "mainStock",
        "reservedStock",
        "totalPurchase",
        "totalSold",
        "minimumStock"
      ].includes(key)
    ) {
      return escapeHTML(formatNumber(value));
    }

    return escapeHTML(value);
  }

  /* =======================================================
     TABLE RENDERING
     ======================================================= */

  function renderTable(products, store, type, tableIndex) {
    const columns = getColumns(store, type);
    const pref = getPreference(store, type);

    const tableId =
  "cm-" + store + "-" + type + "-" + tableIndex;

    const rowHeight = Math.max(
      28,
      Math.min(120, number(pref.rowHeight || 34))
    );

    const summary = getTableSummary(products, store);

    let html = "";

    html += '<section class="cm-table-section">';

    html += '<div class="cm-table-heading">';

    html += type === "summary"
      ? "সামারি টেবিল"
      : "বিস্তারিত টেবিল";

html +=
  ' <button type="button" ' +
  'class="cm-settings-button" ' +
  'style="position:relative;z-index:9999;pointer-events:auto" ' +
  'onclick="alert(\'বাটনের ক্লিক কাজ করছে\')">' +
  'টেবিল সেটিংস</button>';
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

    html += "</tr></thead>";

    html += "<tbody>";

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
        const key = column[0];

        html +=
          '<td data-column="' +
          escapeHTML(key) + '" ' +
          'style="height:' + rowHeight + 'px">' +
          renderCell(product, key, store, index) +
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

    html += "</tbody>";

    /* =====================================================
       SUMMARY FOOTER
       দুই ধরনের টেবিলেই থাকবে
       ===================================================== */

    html += '<tfoot>';

    html +=
      '<tr class="cm-table-summary-row" ' +
      'style="height:' + rowHeight + 'px">';

    html +=
      '<td class="cm-select-column">' +
      '<strong>মোট</strong>' +
      "</td>";

    columns.forEach(function (column) {
      const key = column[0];

      html +=
        '<td data-column="' +
        escapeHTML(key) + '">' +
        '<strong>' +
        renderSummaryCell(key, summary) +
        "</strong>" +
        "</td>";
    });

    html += "</tr>";

    html += "</tfoot>";

    html += "</table>";

    html += "</div>";

    html +=
      '<div class="cm-table-horizontal-track" ' +
      'data-scroll-target="' + tableId + '">' +
      '<div class="cm-table-horizontal-thumb"></div>' +
      "</div>";

    html += "</div>";

    html += "</section>";

    return html;
  }


    /* =======================================================
     STORE RENDERING
     ======================================================= */

  function renderStore(store) {
    if (!STORES.includes(store)) return;

    state.activeStore = store;

    const panelId = store === "main"
      ? "mainStorePanel"
      : "reservedStorePanel";

    const productsId = store === "main"
      ? "mainStoreProducts"
      : "reservedStoreProducts";

    const searchId = store === "main"
      ? "mainStoreSearch"
      : "reservedStoreSearch";

    const panel = byId(panelId);
    const container = byId(productsId);

    if (!panel || !container) {
      console.warn("স্টোর প্যানেল পাওয়া যায়নি:", store);
      return;
    }

    panel.style.display = "block";

    let products;

    try {
      products = getStoreProducts(store);
    } catch (error) {
      container.innerHTML =
        '<div class="cm-storage-error">' +
        escapeHTML(error.message || "স্টোর ডেটা পড়া যায়নি।") +
        "</div>";
      return;
    }

    const searchInput = byId(searchId);
    const search = searchInput
      ? String(searchInput.value || "").trim().toLowerCase()
      : "";

    const filtered = products.filter(function (product) {
      if (!search) return true;

      const searchable = [
        getProductName(product),
        product.company,
        product.brand,
        product.category,
        product.subcategory,
        getProductId(product),
        product.barcode,
        product.shopSerial,
        product.companyCode
      ].join(" ").toLowerCase();

      return searchable.includes(search);
    });

    let html = "";

    const totals = getStoreTotals(filtered, store);

    html += '<div class="cm-store-overview">';

    html +=
      '<span>মোট পণ্য: <strong>' +
      formatNumber(totals.products) +
      "টি</strong></span>";

    html +=
      '<span>মোট স্টক: <strong>' +
      formatNumber(totals.quantity) +
      "</strong></span>";

    html +=
      '<span>বর্তমান স্টকের ক্রয়মূল্য: <strong>' +
      money(totals.value) +
      "</strong></span>";

    if (totals.skipped > 0) {
      html +=
        '<span class="cm-storage-warning">' +
        "যাচাই হয়নি: " +
        formatNumber(totals.skipped) +
        "টি পণ্য" +
        "</span>";
    }

    html += "</div>";

    html += renderToolbar(store);

    if (!filtered.length) {
      html +=
        '<div class="cm-storage-empty">' +
        (
          search
            ? "অনুসন্ধানের সঙ্গে মিলে যাওয়া পণ্য নেই।"
            : "এই স্টোরে কোনো পণ্য নেই।"
        ) +
        "</div>";

      container.innerHTML = html;
      installTableStyles();
      return;
    }

    const groups = new Map();

    filtered.forEach(function (product) {
      const category = getCategory(product);

      if (!groups.has(category)) {
        groups.set(category, []);
      }

      groups.get(category).push(product);
    });

    let tableIndex = 0;

groups.forEach(function (categoryProducts, category) {
  const currentTableIndex = tableIndex++;
      const categoryTotals = getStoreTotals(
        categoryProducts,
        store
      );

      html += '<section class="cm-category-section">';

      html +=
        '<div class="cm-category-heading">' +
        escapeHTML(category) +
        "</div>";

      html += '<div class="cm-category-meta">';

      html +=
        "মোট পণ্য: " +
        formatNumber(categoryTotals.products) +
        "টি";

      html +=
        " | মোট স্টক: " +
        formatNumber(categoryTotals.quantity);

      html +=
        " | ক্রয়মূল্য: " +
        money(categoryTotals.value);

      html += "</div>";

      html += renderTable(
  categoryProducts,
  store,
  "summary",
  currentTableIndex
);

html += renderTable(
  categoryProducts,
  store,
  "detail",
  currentTableIndex
);

      html += "</section>";
    });

    container.innerHTML = html;

    installTableStyles();
    bindTableInteractions(container);
    updateAllScrollTracks(container);
  }

  
function renderAll() {
  const panelVisibility = {};

  STORES.forEach(function (store) {
    const panelId = store === "main"
      ? "mainStorePanel"
      : "reservedStorePanel";

    const panel = byId(panelId);

    panelVisibility[store] = panel
      ? panel.style.display
      : "";
  });

  STORES.forEach(function (store) {
    renderStore(store);
  });

  STORES.forEach(function (store) {
    const panelId = store === "main"
      ? "mainStorePanel"
      : "reservedStorePanel";

    const panel = byId(panelId);

    if (panel) {
      panel.style.display = panelVisibility[store];
    }
  });
}
  function CMRenderStore(store) {
    try {
      renderStore(store);
    } catch (error) {
      console.error(error);
      alert(error.message || "স্টোর প্রদর্শনে সমস্যা হয়েছে।");
    }
  }

  /* =======================================================
     TOOLBAR
     ======================================================= */

  function renderToolbar(store) {
    const selected =
      state.selectedProductId &&
      state.selectedProductStore === store
        ? findProduct(state.selectedProductId)
        : null;

    let html = '<div class="cm-storage-toolbar">';

    html +=
      '<span class="cm-toolbar-store-label">' +
      escapeHTML(STORE_LABELS[store]) +
      "</span>";

    html +=
      '<a class="cm-toolbar-button" href="products.html">' +
      "পণ্য ব্যবস্থাপনা" +
      "</a>";

    if (selected) {
      const destination = store === "main"
        ? "reserved"
        : "main";

      html +=
        '<span class="cm-selected-product-label">' +
        "নির্বাচিত: " +
        escapeHTML(getProductName(selected)) +
        "</span>";

      html +=
        '<label class="cm-transfer-qty-label">' +
        "পরিমাণ" +
        '<input type="number" min="0.001" step="any" ' +
        'id="cmTransferQty" placeholder="পরিমাণ">' +
        "</label>";

      html +=
        '<button type="button" class="cm-transfer-button" ' +
        'onclick="CMPreviewStorageTransfer(\'' +
        escapeHTML(destination) +
        '\')">' +
        "অন্য স্টোরে পাঠান" +
        "</button>";

      html +=
        '<button type="button" class="cm-clear-selection" ' +
        'onclick="CMClearStorageSelection()">' +
        "নির্বাচন বাতিল" +
        "</button>";
    } else {
      html +=
        '<span class="cm-toolbar-hint">' +
        "টেবিল থেকে পণ্য নির্বাচন করলে ট্রান্সফার নিয়ন্ত্রণ দেখা যাবে।" +
        "</span>";
    }

    html += "</div>";

    return html;
  }

  function findProduct(productId) {
    return getProducts().find(function (product) {
      return getProductId(product) === String(productId);
    }) || null;
  }

  function selectProduct(productId, store) {
    if (!STORES.includes(store)) return;

    const product = findProduct(productId);

    if (!product) {
      alert("নির্বাচিত পণ্য পাওয়া যায়নি।");
      return;
    }

    state.selectedProductId = String(productId);
    state.selectedProductStore = store;
    state.transferPreview = null;

    renderStore(store);
  }

  function CMSelectStorageProduct(input) {
    if (!input) return;

    const productId = input.getAttribute("data-product-id");
    const store = input.getAttribute("data-product-store");

    if (!productId || !STORES.includes(store)) return;

    if (input.checked) {
      selectProduct(productId, store);
    } else {
      if (
        state.selectedProductId === productId &&
        state.selectedProductStore === store
      ) {
        CMClearStorageSelection();
      }
    }
  }

  function CMClearStorageSelection() {
    state.selectedProductId = null;
    state.selectedProductStore = null;
    state.transferPreview = null;

    renderStore("main");
    renderStore("reserved");
  }

  /* =======================================================
     TABLE SCROLL TRACKS
     ======================================================= */

  function updateScrollTrack(track) {
    if (!track) return;

    const targetId = track.getAttribute("data-scroll-target");
    const target = byId(targetId);

    if (!target) return;

    const vertical = track.classList.contains(
      "cm-table-vertical-track"
    );

    const thumb = track.querySelector(
      vertical
        ? ".cm-table-vertical-thumb"
        : ".cm-table-horizontal-thumb"
    );

    if (!thumb) return;

    const clientSize = vertical
      ? target.clientHeight
      : target.clientWidth;

    const scrollSize = vertical
      ? target.scrollHeight
      : target.scrollWidth;

    const scrollPosition = vertical
      ? target.scrollTop
      : target.scrollLeft;

    const trackSize = vertical
      ? track.clientHeight
      : track.clientWidth;

    if (
      scrollSize <= clientSize ||
      clientSize <= 0 ||
      trackSize <= 0
    ) {
      thumb.style.display = "none";
      return;
    }

    thumb.style.display = "block";

    const thumbSize = Math.max(
      28,
      trackSize * clientSize / scrollSize
    );

    const maximumPosition = Math.max(
      0,
      trackSize - thumbSize
    );

    const maximumScroll = scrollSize - clientSize;

    const position = maximumScroll > 0
      ? (scrollPosition / maximumScroll) * maximumPosition
      : 0;

    if (vertical) {
      thumb.style.height = thumbSize + "px";
      thumb.style.transform =
        "translateY(" + position + "px)";
    } else {
      thumb.style.width = thumbSize + "px";
      thumb.style.transform =
        "translateX(" + position + "px)";
    }
  }

  function updateAllScrollTracks(root) {
    if (!root) return;

    root.querySelectorAll(
      ".cm-table-vertical-track, .cm-table-horizontal-track"
    ).forEach(updateScrollTrack);
  }

  function bindScrollTrack(track) {
    if (track.dataset.cmBound === "1") return;

    track.dataset.cmBound = "1";

    const targetId = track.getAttribute("data-scroll-target");
    const target = byId(targetId);

    if (!target) return;

    const vertical = track.classList.contains(
      "cm-table-vertical-track"
    );

    let dragging = false;
    let startPointer = 0;
    let startScroll = 0;

    function pointerPosition(event) {
      return vertical
        ? event.clientY
        : event.clientX;
    }

    function onPointerDown(event) {
      if (event.button !== undefined && event.button !== 0) {
        return;
      }

      dragging = true;
      startPointer = pointerPosition(event);

      startScroll = vertical
        ? target.scrollTop
        : target.scrollLeft;

      if (track.setPointerCapture && event.pointerId != null) {
        try {
          track.setPointerCapture(event.pointerId);
        } catch (error) {}
      }

      event.preventDefault();
    }

    function onPointerMove(event) {
      if (!dragging) return;

      const current = pointerPosition(event);
      const difference = current - startPointer;

      const clientSize = vertical
        ? target.clientHeight
        : target.clientWidth;

      const scrollSize = vertical
        ? target.scrollHeight
        : target.scrollWidth;

      const trackSize = vertical
        ? track.clientHeight
        : track.clientWidth;

      const thumbSize = Math.max(
        28,
        trackSize * clientSize / Math.max(scrollSize, 1)
      );

      const usableTrack = Math.max(
        1,
        trackSize - thumbSize
      );

      const maximumScroll = Math.max(
        0,
        scrollSize - clientSize
      );

      const nextScroll = startScroll +
        difference * maximumScroll / usableTrack;

      if (vertical) {
        target.scrollTop = nextScroll;
      } else {
        target.scrollLeft = nextScroll;
      }

      updateScrollTrack(track);
    }

    function onPointerUp() {
      dragging = false;
    }

    track.addEventListener("pointerdown", onPointerDown);
    track.addEventListener("pointermove", onPointerMove);
    track.addEventListener("pointerup", onPointerUp);
    track.addEventListener("pointercancel", onPointerUp);

    target.addEventListener("scroll", function () {
      updateScrollTrack(track);
    }, { passive: true });
  }

  /* =======================================================
     TABLE COLUMN RESIZE AND REORDER
     ======================================================= */

  function bindTableInteractions(container) {
  if (!container) return;

  container.querySelectorAll(
    ".cm-table-vertical-track, .cm-table-horizontal-track"
  ).forEach(bindScrollTrack);

  container.querySelectorAll(
    ".cm-resize-handle"
  ).forEach(function (handle) {
    bindColumnResize(handle);
  });

  container.querySelectorAll(
    "th[draggable='true']"
  ).forEach(function (header) {
    bindColumnReorder(header);
  });

  container.querySelectorAll(
    ".cm-table-scroll"
  ).forEach(function (scrollArea) {
    if (scrollArea.dataset.cmScrollBound === "1") return;

    scrollArea.dataset.cmScrollBound = "1";

    scrollArea.addEventListener("scroll", function () {
      const section = scrollArea.closest(".cm-table-layout");

      if (section) {
        updateAllScrollTracks(section);
      }
    }, { passive: true });
  });

  // বিস্তারিত বাটনের ক্লিক নিয়ন্ত্রণ
  if (container.dataset.cmDetailsBound !== "1") {
    container.dataset.cmDetailsBound = "1";

    container.addEventListener("click", function (event) {
      const button = event.target.closest(
        '[data-cm-action="details"]'
      );

      if (!button || !container.contains(button)) return;

      const row = button.closest("tr");
      const tableScroll = button.closest(".cm-table-scroll");

      if (!row || !tableScroll) return;

      const parts = tableScroll.id.split("-");
      const store = parts[1];

      const productId = row.getAttribute("data-product-id");

      if (!productId || !STORES.includes(store)) return;

      CMShowStorageDetails(productId, store);
    });
  }
}

  function bindColumnResize(handle) {
    if (handle.dataset.cmBound === "1") return;

    handle.dataset.cmBound = "1";

    let startX = 0;
    let startWidth = 0;
    let header = null;
    let table = null;
    let store = null;
    let type = null;
    let key = null;

    handle.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      event.stopPropagation();

      header = handle.closest("th");
      table = handle.closest("table");

      if (!header || !table) return;

      const scroll = table.closest(".cm-table-scroll");
      if (!scroll) return;

      const id = scroll.id;
      const parts = id.split("-");

      store = parts[1];
      type = parts[2];
      key = handle.getAttribute("data-resize-column");

      if (!STORES.includes(store) || !key) return;

      startX = event.clientX;
      startWidth = header.getBoundingClientRect().width;

      try {
        handle.setPointerCapture(event.pointerId);
      } catch (error) {}

      function move(moveEvent) {
        const width = Math.max(
          45,
          Math.min(
            300,
            startWidth + moveEvent.clientX - startX
          )
        );

        header.style.width = width + "px";
        header.style.minWidth = width + "px";

        table.querySelectorAll(
          'td[data-column="' + CSS.escape(key) + '"]'
        ).forEach(function (cell) {
          cell.style.width = width + "px";
          cell.style.minWidth = width + "px";
        });
      }

      function end() {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);

        const pref = getPreference(store, type);

        pref.widths = pref.widths || {};
        pref.widths[key] = Math.round(
          header.getBoundingClientRect().width
        );

        savePreference(store, type, pref);
      }

      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }

  function bindColumnReorder(header) {
  if (header.dataset.cmDragBound === "1") return;

  header.dataset.cmDragBound = "1";

  header.addEventListener("dragstart", function (event) {
    const key = header.getAttribute("data-column");

    if (!key) return;

    const scroll = header.closest(".cm-table-scroll");
    if (!scroll) return;

    const parts = scroll.id.split("-");
    const store = parts[1];
    const type = parts[2];

    if (
      !STORES.includes(store) ||
      !["summary", "detail"].includes(type)
    ) return;

    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify({
        key: key,
        store: store,
        type: type
      })
    );

    event.dataTransfer.effectAllowed = "move";
  });

  header.addEventListener("dragover", function (event) {
    event.preventDefault();
    header.classList.add("cm-column-drag-over");
  });

  header.addEventListener("dragleave", function () {
    header.classList.remove("cm-column-drag-over");
  });

  header.addEventListener("drop", function (event) {
    event.preventDefault();
    header.classList.remove("cm-column-drag-over");

    let data;

    try {
      data = JSON.parse(
        event.dataTransfer.getData("text/plain")
      );
    } catch (error) {
      return;
    }

    const targetKey = header.getAttribute("data-column");
    const targetScroll = header.closest(".cm-table-scroll");

    if (!targetScroll) return;

    const targetParts = targetScroll.id.split("-");
    const targetStore = targetParts[1];
    const targetType = targetParts[2];

    if (
      !data ||
      !STORES.includes(data.store) ||
      !["summary", "detail"].includes(data.type) ||
      !STORES.includes(targetStore) ||
      !["summary", "detail"].includes(targetType) ||
      !data.key ||
      !targetKey ||
      data.store !== targetStore ||
      data.type !== targetType ||
      data.store !== state.activeStore
    ) {
      return;
    }

    const pref = getPreference(data.store, data.type);
    const order = (pref.order || []).slice();

    const from = order.indexOf(data.key);
    const to = order.indexOf(targetKey);

    if (from < 0 || to < 0 || from === to) return;

    order.splice(from, 1);
    order.splice(to, 0, data.key);

    pref.order = order;

    if (savePreference(data.store, data.type, pref)) {
      renderStore(data.store);
    }
  });
}

  /* =======================================================
     TABLE SETTINGS
     ======================================================= */

  function CMOpenTableSettings(store, type) {
    if (
      !STORES.includes(store) ||
      !["summary", "detail"].includes(type)
    ) {
      return;
    }

    state.settingsStore = store;
    state.settingsType = type;

    const pref = getPreference(store, type);
    const base = type === "summary"
      ? SUMMARY_COLUMNS
      : DETAIL_COLUMNS;

    const allColumns = base.concat(
      (pref.custom || []).map(function (column) {
        return [column.key, column.label];
      })
    );

    let html = "";

    html +=
      '<div class="cm-settings-overlay" ' +
      'id="cmSettingsOverlay" ' +
      'onclick="if(event.target===this)CMCloseTableSettings()">' +
      '<div class="cm-settings-modal">';

    html +=
      '<div class="cm-settings-title">' +
      escapeHTML(STORE_LABELS[store]) +
      " — " +
      (type === "summary" ? "সামারি" : "বিস্তারিত") +
      " টেবিল সেটিংস" +
      "</div>";

    html += '<div class="cm-settings-columns">';

    allColumns.forEach(function (column) {
      const key = column[0];
      const hidden = (pref.hidden || []).includes(key);

      html +=
        '<label class="cm-settings-column">' +
        '<input type="checkbox" ' +
        'data-cm-setting-column="' + escapeHTML(key) + '" ' +
        (!hidden ? "checked " : "") +
        ">" +
        escapeHTML(column[1]) +
        "</label>";
    });

    html += "</div>";

    html +=
      '<label class="cm-row-height-label">' +
      "সারি উচ্চতা (পিক্সেল)" +
      '<input type="number" id="cmSettingsRowHeight" ' +
      'min="28" max="120" step="1" value="' +
      escapeHTML(pref.rowHeight || 34) +
      '">' +
      "</label>";

    html +=
      '<div class="cm-custom-column-form">' +
      "<strong>নিজস্ব কলাম যোগ করুন</strong>" +
      '<input type="text" id="cmCustomColumnLabel" ' +
      'maxlength="40" placeholder="কলামের নাম">' +
      '<input type="text" id="cmCustomColumnKey" ' +
      'maxlength="30" placeholder="ইংরেজি Key">' +
      '<button type="button" onclick="CMAddCustomStorageColumn()">' +
      "কলাম যোগ করুন" +
      "</button>" +
      "</div>";

    html += '<div class="cm-settings-actions">';

    html +=
      '<button type="button" onclick="CMSaveTableSettings()">' +
      "সংরক্ষণ" +
      "</button>";

    html +=
      '<button type="button" onclick="CMResetTableSettings()">' +
      "ডিফল্ট করুন" +
      "</button>";

    html +=
      '<button type="button" onclick="CMCloseTableSettings()">' +
      "বন্ধ" +
      "</button>";

    html += "</div>";

    html += "</div></div>";

    let overlay = byId("cmSettingsOverlay");

    if (overlay) overlay.remove();

document.body.insertAdjacentHTML("beforeend", html);
  }

  window.CMOpenTableSettings = CMOpenTableSettings;
  function CMCloseTableSettings() {
    const overlay = byId("cmSettingsOverlay");

    if (overlay) overlay.remove();

    state.settingsStore = null;
    state.settingsType = null;
  }

  function CMSaveTableSettings() {
    const store = state.settingsStore;
    const type = state.settingsType;

    if (
      !STORES.includes(store) ||
      !["summary", "detail"].includes(type)
    ) {
      return;
    }

    const pref = getPreference(store, type);
    const hidden = [];

    document.querySelectorAll(
      "[data-cm-setting-column]"
    ).forEach(function (input) {
      if (!input.checked) {
        hidden.push(
          input.getAttribute("data-cm-setting-column")
        );
      }
    });

    const heightInput = byId("cmSettingsRowHeight");

    const rowHeight = heightInput
      ? Math.max(
          28,
          Math.min(120, number(heightInput.value || 34))
        )
      : 34;

    pref.hidden = hidden;
    pref.rowHeight = rowHeight;

    if (savePreference(store, type, pref)) {
      CMCloseTableSettings();
      renderStore(store);
    }
  }

  function CMResetTableSettings() {
    const store = state.settingsStore;
    const type = state.settingsType;

    if (
      !STORES.includes(store) ||
      !["summary", "detail"].includes(type)
    ) {
      return;
    }

    const all = getPreferenceData();
    all[store] = all[store] || defaultPreference();
    all[store][type] = defaultPreference()[type];

    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(all));
      CMCloseTableSettings();
      renderStore(store);
    } catch (error) {
      alert("ডিফল্ট সেটিংস সংরক্ষণ করা যায়নি।");
    }
  }

  function CMAddCustomStorageColumn() {
    const store = state.settingsStore;
    const type = state.settingsType;

    if (
      !STORES.includes(store) ||
      !["summary", "detail"].includes(type)
    ) {
      return;
    }

    const labelInput = byId("cmCustomColumnLabel");
    const keyInput = byId("cmCustomColumnKey");

    const label = labelInput
      ? String(labelInput.value || "").trim()
      : "";

    const rawKey = keyInput
      ? String(keyInput.value || "").trim()
      : "";

    const key = rawKey
      .replace(/[^a-zA-Z0-9_-]/g, "");

    if (!label || !key) {
      alert("কলামের নাম ও ইংরেজি Key দিন।");
      return;
    }

    const reservedKeys = SUMMARY_COLUMNS.concat(DETAIL_COLUMNS)
      .map(function (column) {
        return column[0];
      });

    if (
      reservedKeys.includes(key) ||
      key.indexOf("custom:") === 0
    ) {
      alert("এই Key ব্যবহার করা যাবে না।");
      return;
    }

    const pref = getPreference(store, type);

    pref.custom = Array.isArray(pref.custom)
      ? pref.custom
      : [];

    if (
      pref.custom.some(function (column) {
        return column.key === "custom:" + key ||
          column.key === key;
      })
    ) {
      alert("এই Key-এর কলাম আগে থেকেই আছে।");
      return;
    }

    const customKey = "custom:" + key;

    pref.custom.push({
      key: customKey,
      label: label
    });

    pref.order = (pref.order || []).concat([customKey]);

    if (savePreference(store, type, pref)) {
      CMOpenTableSettings(store, type);
    }
  }

  /* =======================================================
     PRODUCT DETAILS
     ======================================================= */

  function CMShowStorageDetails(productId, store) {
    const product = findProduct(productId);

    if (!product || !STORES.includes(store)) {
      alert("পণ্যের তথ্য পাওয়া যায়নি।");
      return;
    }

    const stockResult = getStockForView(product, store);

    if (!stockResult.valid) {
      alert("এই পণ্যের স্টক ডেটা যাচাই করা যায়নি।");
      return;
    }

    const batches = getBatches(product, store);
    const stock = stockResult.value;
    const costValue = getStockValue(product, store);
    const salePrice = getSalePrice(product);
    const salesValue = stock * salePrice;

    let html = "";

    html +=
      '<div class="cm-details-overlay" id="cmDetailsOverlay" ' +
      'onclick="if(event.target===this)CMCloseStorageDetails()">' +
      '<div class="cm-details-modal">';

    html +=
      '<div class="cm-details-title">' +
      escapeHTML(getProductName(product)) +
      "</div>";

    const photo = getPhoto(product);

    if (photo) {
      html +=
        '<img class="cm-details-photo" src="' +
        escapeHTML(photo) +
        '" alt="">';
    }

    const rows = [
      ["Product ID", getProductId(product)],
      ["ক্যাটাগরি", getCategory(product)],
      ["কোম্পানি", product.company || ""],
      ["ব্র্যান্ড", product.brand || ""],
      ["প্যাক / ওজন", product.pack || product.weight || ""],
      ["একক", product.unit || ""],
      ["বারকোড", product.barcode || ""],
      ["দোকানের সিরিয়াল", product.shopSerial || ""],
      ["স্টোর", STORE_LABELS[store]],
      ["বর্তমান স্টক", formatNumber(stock)],
      ["প্রধান স্টক", formatNumber(getStock(product, "main"))],
      ["সংরক্ষিত স্টক", formatNumber(getStock(product, "reserved"))],
      ["গড় ক্রয়মূল্য", money(getAverageCost(product, store))],
      ["সর্বশেষ ক্রয়মূল্য", money(getLatestCost(product, store))],
      ["বর্তমান স্টকের ক্রয়মূল্য", money(costValue)],
      ["বিক্রয়মূল্য", money(salePrice)],
      ["সম্ভাব্য বিক্রয়মূল্য", money(salesValue)],
      ["সম্ভাব্য লাভ", money(salesValue - costValue)],
      ["সরবরাহকারী", product.supplier || product.supplierName || ""],
      ["মেয়াদ উত্তীর্ণ", product.expiryDate || ""],
      ["বিবরণ", product.description || ""],
      ["মন্তব্য", product.comment || product.notes || ""]
    ];

    html += '<div class="cm-details-grid">';

    rows.forEach(function (row) {
      html +=
        '<div class="cm-details-row">' +
        "<strong>" + escapeHTML(row[0]) + "</strong>" +
        "<span>" + escapeHTML(row[1]) + "</span>" +
        "</div>";
    });

    html += "</div>";

    html +=
      '<div class="cm-details-batch-heading">' +
      "এই স্টোরের ব্যাচ তথ্য" +
      "</div>";

    html +=
      '<div class="cm-details-batches">' +
      '<table><thead><tr>' +
      "<th>Batch ID</th>" +
      "<th>পরিমাণ</th>" +
      "<th>ক্রয়মূল্য</th>" +
      "<th>তারিখ</th>" +
      "</tr></thead><tbody>";

    batches.forEach(function (batch) {
      html +=
        "<tr>" +
        "<td>" + escapeHTML(batch.batchId || "—") + "</td>" +
        "<td>" + escapeHTML(formatNumber(batch.qty)) + "</td>" +
        "<td>" + escapeHTML(money(batch.cost)) + "</td>" +
        "<td>" + escapeHTML(
          batch.purchaseDate || batch.date || "—"
        ) + "</td>" +
        "</tr>";
    });

    if (!batches.length) {
      html +=
        '<tr><td colspan="4">কোনো ব্যাচ নেই।</td></tr>';
    }

    html += "</tbody></table></div>";

    html +=
      '<div class="cm-details-actions">' +
      '<button type="button" onclick="CMCloseStorageDetails()">' +
      "বন্ধ করুন" +
      "</button>" +
      "</div>";

    html += "</div></div>";

    const old = byId("cmDetailsOverlay");
    if (old) old.remove();

    document.body.insertAdjacentHTML("beforeend", html);
  }

  function CMCloseStorageDetails() {
    const overlay = byId("cmDetailsOverlay");

    if (overlay) overlay.remove();
  }

  /* =======================================================
     FIFO TRANSFER PREVIEW
     ======================================================= */

  function CMPreviewStorageTransfer(destination) {
     if (CMIsTransferLocked()) {
  alert(
    "নিরাপত্তার কারণে ট্রান্সফার বন্ধ আছে। " +
    "আগের ট্রান্সফারের ডেটা যাচাই না করা পর্যন্ত নতুন ট্রান্সফার করা যাবে না।"
  );
  return;
}
    if (state.transferBusy) {
      alert("একটি ট্রান্সফার প্রক্রিয়া চলছে।");
      return;
    }

    const source = state.selectedProductStore;
    const productId = state.selectedProductId;

    if (
      !productId ||
      !STORES.includes(source) ||
      !STORES.includes(destination) ||
      source === destination
    ) {
      alert("ট্রান্সফারের স্টোর নির্বাচন সঠিক নয়।");
      return;
    }

    const product = findProduct(productId);

    if (!product) {
      alert("পণ্য পাওয়া যায়নি।");
      return;
    }

    const qtyInput = byId("cmTransferQty");
    const qty = qtyInput
      ? Number(qtyInput.value)
      : 0;

    if (!Number.isFinite(qty) || qty <= 0) {
      alert("সঠিক ট্রান্সফার পরিমাণ লিখুন।");
      return;
    }

    try {
      const core = requireCore();

      const sourceIntegrity =
        core.validateStoreIntegrity(product);

      if (!sourceIntegrity || sourceIntegrity.valid !== true) {
        alert(
          "পণ্যের স্টোর ডেটায় সমস্যা রয়েছে। " +
          "আগে ডেটা যাচাই করুন।"
        );
        return;
      }

      const plan = core.planFIFO(
        product,
        source,
        qty
      );

      if (
        !plan ||
        plan.success === false ||
        !Array.isArray(plan.allocations) ||
        !plan.allocations.length
      ) {
        alert(
          plan && plan.message
            ? plan.message
            : "FIFO ট্রান্সফার পরিকল্পনা তৈরি করা যায়নি।"
        );
        return;
      }

      const plannedQty = plan.allocations.reduce(
        function (total, allocation) {
          return total + number(allocation.qty);
        },
        0
      );

      if (Math.abs(plannedQty - qty) > 0.000001) {
        alert("FIFO পরিকল্পনার পরিমাণ মিলছে না।");
        return;
      }

      const allocationRows = [];

      let allocationHTML = "";

      plan.allocations.forEach(function (allocation) {
        if (
          !allocation.batchId ||
          !allocation.originalBatchId ||
          number(allocation.qty) <= 0 ||
          number(allocation.cost) < 0
        ) {
          throw new Error(
            "একটি ব্যাচের পরিচয় বা পরিমাণ যাচাই করা যায়নি।"
          );
        }

        allocationRows.push({
          batchId: String(allocation.batchId),
          originalBatchId: String(allocation.originalBatchId),
          qty: number(allocation.qty),
          cost: number(allocation.cost)
        });

        allocationHTML +=
          "<tr>" +
          "<td>" + escapeHTML(allocation.batchId) + "</td>" +
          "<td>" + escapeHTML(allocation.originalBatchId) + "</td>" +
          "<td>" + escapeHTML(formatNumber(allocation.qty)) + "</td>" +
          "<td>" + escapeHTML(money(allocation.cost)) + "</td>" +
          "</tr>";
      });

      state.transferPreview = {
        productId: productId,
        source: source,
        destination: destination,
        qty: qty,
        allocations: allocationRows
      };

      showTransferConfirmation(
        product,
        state.transferPreview,
        allocationHTML
      );

    } catch (error) {
      console.error("Transfer preview error:", error);

      alert(
        error.message ||
        "ট্রান্সফার পরিকল্পনা তৈরি করা যায়নি।"
      );
    }
  }

  function showTransferConfirmation(product, preview, rowsHTML) {
    const old = byId("cmTransferConfirmation");
    if (old) old.remove();

    let html = "";

    html +=
      '<div class="cm-transfer-overlay" ' +
      'id="cmTransferConfirmation" ' +
      'onclick="if(event.target===this)CMCloseTransferConfirmation()">' +
      '<div class="cm-transfer-modal">';

    html += "<h3>স্টক ট্রান্সফার নিশ্চিত করুন</h3>";

    html +=
      "<p><strong>পণ্য:</strong> " +
      escapeHTML(getProductName(product)) +
      "</p>";

    html +=
      "<p><strong>যেখান থেকে:</strong> " +
      escapeHTML(STORE_LABELS[preview.source]) +
      "</p>";

    html +=
      "<p><strong>যেখানে যাবে:</strong> " +
      escapeHTML(STORE_LABELS[preview.destination]) +
      "</p>";

    html +=
      "<p><strong>পরিমাণ:</strong> " +
      escapeHTML(formatNumber(preview.qty)) +
      "</p>";

    html +=
      '<div class="cm-transfer-preview-table">' +
      "<table><thead><tr>" +
      "<th>বর্তমান Batch ID</th>" +
      "<th>Original Batch ID</th>" +
      "<th>পরিমাণ</th>" +
      "<th>ক্রয়মূল্য</th>" +
      "</tr></thead><tbody>" +
      rowsHTML +
      "</tbody></table></div>";

    html +=
      '<p class="cm-transfer-warning">' +
      "নিশ্চিত করার পর স্টক এক স্টোর থেকে অন্য স্টোরে স্থানান্তর হবে।" +
      "</p>";

    html +=
      '<div class="cm-transfer-actions">' +
      '<button type="button" onclick="CMConfirmStorageTransfer()">' +
      "নিশ্চিত করুন" +
      "</button>" +
      '<button type="button" onclick="CMCloseTransferConfirmation()">' +
      "বাতিল" +
      "</button>" +
      "</div>";

    html += "</div></div>";

    document.body.insertAdjacentHTML("beforeend", html);
  }

  function CMCloseTransferConfirmation() {
    const overlay = byId("cmTransferConfirmation");

    if (overlay) overlay.remove();

    state.transferPreview = null;
  }

  /* =======================================================
     TRANSFER PLAN RECHECK
     ======================================================= */

  function sameAllocations(first, second) {
    if (
      !Array.isArray(first) ||
      !Array.isArray(second) ||
      first.length !== second.length
    ) {
      return false;
    }

    const normalize = function (items) {
      return items.map(function (item) {
        return {
          batchId: String(item.batchId || ""),
          originalBatchId: String(item.originalBatchId || ""),
          qty: number(item.qty),
          cost: number(item.cost)
        };
      }).sort(function (a, b) {
        return a.batchId.localeCompare(b.batchId);
      });
    };

    const a = normalize(first);
    const b = normalize(second);

    return a.every(function (item, index) {
      return (
        item.batchId === b[index].batchId &&
        item.originalBatchId === b[index].originalBatchId &&
        Math.abs(item.qty - b[index].qty) < 0.000001 &&
        Math.abs(item.cost - b[index].cost) < 0.000001
      );
    });
  }

  
function CMConfirmStorageTransfer() {
   if (CMIsTransferLocked()) {
  alert(
    "নিরাপত্তার কারণে নতুন ট্রান্সফার বন্ধ আছে। " +
    "আগের ট্রান্সফারের ডেটা যাচাই প্রয়োজন।"
  );
  return;
}
  const preview = state.transferPreview;

  if (!preview || state.transferBusy) {
    alert("ট্রান্সফার প্রিভিউ পাওয়া যায়নি।");
    return;
  }

  state.transferBusy = true;

  const confirmButton = document.querySelector(
    "#cmTransferConfirmation button"
  );

  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.textContent = "প্রক্রিয়া চলছে...";
  }

  let core = null;
  let productsBackup = null;
  let transferBackup = null;
  let rollbackRequired = false;
  let rollbackVerified = false;
  let transactionFinalized = false;

  try {
    core = requireCore();

    const products = getProducts();

    const product = products.find(function (item) {
      return getProductId(item) === preview.productId;
    });

    if (!product) {
      throw new Error("পণ্যটি আর পাওয়া যাচ্ছে না।");
    }

    const integrity = core.validateStoreIntegrity(product);

    if (!integrity || integrity.valid !== true) {
      throw new Error(
        "পণ্যের স্টোর ডেটা সঠিক নয়। ট্রান্সফার বন্ধ করা হয়েছে।"
      );
    }

    const freshPlan = core.planFIFO(
      product,
      preview.source,
      preview.qty
    );

    if (
      !freshPlan ||
      freshPlan.success === false ||
      !Array.isArray(freshPlan.allocations)
    ) {
      throw new Error(
        "নতুন FIFO পরিকল্পনা তৈরি করা যায়নি।"
      );
    }

    if (
      !sameAllocations(
        preview.allocations,
        freshPlan.allocations
      )
    ) {
      throw new Error(
        "প্রিভিউ দেখানোর পর স্টকের ব্যাচ পরিবর্তিত হয়েছে। " +
        "নতুন করে প্রিভিউ দেখুন।"
      );
    }

    const beforeSource = getStock(
      product,
      preview.source
    );

    const beforeDestination = getStock(
      product,
      preview.destination
    );

    if (beforeSource < preview.qty) {
      throw new Error("উৎস স্টোরে পর্যাপ্ত স্টক নেই।");
    }

    const beforeTransfers = core.getTransfers();

    if (!Array.isArray(beforeTransfers)) {
      throw new Error("ট্রান্সফার রেকর্ড পড়া যায়নি।");
    }

    // সম্পূর্ণ দুই ধরনের ডেটার ব্যাকআপ
    productsBackup = JSON.parse(
      JSON.stringify(products)
    );

    transferBackup = JSON.parse(
      JSON.stringify(beforeTransfers)
    );

    // এই পর্যায় থেকে ব্যর্থ হলে পুনরুদ্ধারের চেষ্টা করতে হবে।
    rollbackRequired = true;

    const transferRecord = core.transferStock(
      product,
      preview.source,
      preview.destination,
      preview.qty
    );

    if (
      !transferRecord ||
      !transferRecord.transferId ||
      String(transferRecord.productId) !== preview.productId ||
      transferRecord.from !== preview.source ||
      transferRecord.to !== preview.destination ||
      Math.abs(
        number(transferRecord.qty) - preview.qty
      ) > 0.000001
    ) {
      throw new Error(
        "Core থেকে বৈধ ট্রান্সফার রেকর্ড পাওয়া যায়নি।"
      );
    }

    const afterSource = getStock(
      product,
      preview.source
    );

    const afterDestination = getStock(
      product,
      preview.destination
    );

    if (
      Math.abs(
        afterSource - (beforeSource - preview.qty)
      ) > 0.000001 ||
      Math.abs(
        afterDestination - (beforeDestination + preview.qty)
      ) > 0.000001
    ) {
      throw new Error(
        "ট্রান্সফারের পর স্টক হিসাব মিলছে না।"
      );
    }

    const nextTransfers = transferBackup.concat([
      transferRecord
    ]);

    const saveResult = core.saveTransferTransaction(
      products,
      nextTransfers
    );

    if (
      !saveResult ||
      saveResult.success !== true ||
      saveResult.verified !== true
    ) {
      throw new Error(
        "স্টক ও ট্রান্সফার রেকর্ড সংরক্ষণ যাচাই করা যায়নি।"
      );
    }

    // সংরক্ষিত Product ডেটা পুনরায় যাচাই
    const savedProducts = core.getProducts();

    if (!Array.isArray(savedProducts)) {
      throw new Error("সংরক্ষিত পণ্যের ডেটা পড়া যায়নি।");
    }

    const savedProduct = savedProducts.find(function (item) {
      return getProductId(item) === preview.productId;
    });

    if (!savedProduct) {
      throw new Error("সংরক্ষিত পণ্য পাওয়া যায়নি।");
    }

    const savedSource = getStock(
      savedProduct,
      preview.source
    );

    const savedDestination = getStock(
      savedProduct,
      preview.destination
    );

    if (
      Math.abs(
        savedSource - (beforeSource - preview.qty)
      ) > 0.000001 ||
      Math.abs(
        savedDestination - (beforeDestination + preview.qty)
      ) > 0.000001
    ) {
      throw new Error(
        "সংরক্ষণের পর স্টক যাচাই ব্যর্থ হয়েছে।"
      );
    }

    // সংরক্ষিত Transfer রেকর্ড যাচাই
    const savedTransfers = core.getTransfers();

    const verifiedRecord = Array.isArray(savedTransfers)
      ? savedTransfers.find(function (item) {
          return (
            String(item.transferId) ===
            String(transferRecord.transferId)
          );
        })
      : null;

    if (!verifiedRecord) {
      throw new Error(
        "ট্রান্সফার রেকর্ড সংরক্ষণ নিশ্চিত করা যায়নি।"
      );
    }

    // সব যাচাই সফল; এখন ট্রান্সফার সম্পন্ন।
    transactionFinalized = true;

    state.transferPreview = null;

    const overlay = byId("cmTransferConfirmation");

    if (overlay) {
      overlay.remove();
    }

    alert(
      "ট্রান্সফার সম্পন্ন হয়েছে।\n" +
      "পণ্য: " + getProductName(savedProduct) + "\n" +
      "পরিমাণ: " + formatNumber(preview.qty) + "\n" +
      "উৎস: " + STORE_LABELS[preview.source] + "\n" +
      "গন্তব্য: " + STORE_LABELS[preview.destination]
    );

    state.selectedProductId = null;
    state.selectedProductStore = null;

    renderAll();

  } catch (error) {
    console.error("Transfer failed:", error);

    let errorMessage =
      error.message ||
      "ট্রান্সফার সম্পন্ন করা যায়নি।";

    // সফলভাবে সম্পন্ন হওয়ার আগেই সমস্যা হলে
    // আগের Product ও Transfer ডেটা পুনরুদ্ধারের চেষ্টা।
    if (
      rollbackRequired &&
      !transactionFinalized &&
      core &&
      Array.isArray(productsBackup) &&
      Array.isArray(transferBackup)
    ) {
      try {
        const productSave = core.saveProducts(
          productsBackup
        );

        if (productSave === false) {
          throw new Error(
            "Product ডেটা পুনরুদ্ধার সংরক্ষণ ব্যর্থ।"
          );
        }

        const transferSave = core.saveTransfers(
          transferBackup
        );

        if (transferSave === false) {
          throw new Error(
            "Transfer ডেটা পুনরুদ্ধার সংরক্ষণ ব্যর্থ।"
          );
        }

        const restoredProducts = core.getProducts();
        const restoredTransfers = core.getTransfers();

        if (
          !Array.isArray(restoredProducts) ||
          !Array.isArray(restoredTransfers) ||
          JSON.stringify(restoredProducts) !==
            JSON.stringify(productsBackup) ||
          JSON.stringify(restoredTransfers) !==
            JSON.stringify(transferBackup)
        ) {
          throw new Error(
            "পুনরুদ্ধারের পর ডেটা মিলছে না।"
          );
        }

        rollbackVerified = true;

        errorMessage +=
          "\nআগের Product ও Transfer ডেটা পুনরুদ্ধার যাচাই হয়েছে।";

      } catch (rollbackError) {
  console.error(
    "Transfer rollback failed:",
    rollbackError
  );

  CMLockStorageTransfer(
    "Transfer transaction rollback verification failed"
  );

  rollbackVerified = false;

  errorMessage +=
    "\nসতর্কতা: আগের ডেটা পুনরুদ্ধার সম্পূর্ণ যাচাই করা যায়নি।" +
    "\nআর কোনো ট্রান্সফার করবেন না। আগে ডেটা পরীক্ষা করুন।";
}
    }

    alert(errorMessage);

  } finally {
    state.transferBusy = false;

    // পুনরুদ্ধার ব্যর্থ হলে পুনরায় একই ট্রান্সফার
    // নিশ্চিত করার সুযোগ দেওয়া হবে না।
    if (
      confirmButton &&
      !transactionFinalized
    ) {
      const canRetry =
        !rollbackRequired || rollbackVerified;

      confirmButton.disabled = !canRetry;

      confirmButton.textContent = canRetry
        ? "আবার চেষ্টা করুন"
        : "ডেটা যাচাই করুন";
    }
  }
}


  /* =======================================================
     CUSTOM FIELD EDITING
     ======================================================= */

  function CMEditCustomStorageField(productId, key, value) {
    if (
      !productId ||
      !key ||
      key.indexOf("custom:") !== 0
    ) {
      return;
    }

    const customKey = key.slice(7);

    const protectedKeys = [
      "productId",
      "id",
      "batches",
      "storeStocks",
      "stock",
      "purchasePrice",
      "salePrice"
    ];

    if (protectedKeys.includes(customKey)) {
      alert("এই গুরুত্বপূর্ণ তথ্য কাস্টম কলাম থেকে পরিবর্তন করা যাবে না।");
      return;
    }

    try {
      const core = requireCore();
      const products = getProducts();

      const product = products.find(function (item) {
        return getProductId(item) === String(productId);
      });

      if (!product) {
        throw new Error("পণ্য পাওয়া যায়নি।");
      }

      product.customFields = product.customFields || {};
      product.customFields[customKey] = String(value);

      const saved = core.saveProducts(products);

      if (saved === false) {
        throw new Error("কাস্টম তথ্য সংরক্ষণ করা যায়নি।");
      }

      renderAll();

    } catch (error) {
      alert(error.message || "তথ্য সংরক্ষণ করা যায়নি।");
    }
  }

  /* =======================================================
     STYLES
     ======================================================= */

  function installTableStyles() {
    if (byId("cmStorageV23Styles")) return;

    const style = document.createElement("style");
    style.id = "cmStorageV23Styles";

    style.textContent = `
      .cm-store-overview {
        display:flex;
        flex-wrap:wrap;
        gap:6px 14px;
        padding:7px 9px;
        margin:6px 0;
        border:1px solid #d5dbe3;
        border-radius:6px;
        font-size:12px;
        background:#f5f7fa;
      }

      .cm-store-overview strong {
        color:#123c63;
      }

      .cm-category-section {
        margin:10px 0 16px;
      }

      .cm-category-heading {
        font-size:14px;
        font-weight:700;
        padding:5px 7px;
        background:#e9eef5;
        border-radius:4px;
      }

      .cm-category-meta {
        font-size:11px;
        padding:4px 2px 7px;
        color:#344054;
      }

      .cm-table-section {
        margin:8px 0 12px;
        min-width:0;
      }

      .cm-table-heading {
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:6px;
        font-size:12px;
        font-weight:700;
        margin-bottom:4px;
      }

      .cm-table-layout {
        display:grid;
        grid-template-columns:10px minmax(0,1fr);
        grid-template-rows:minmax(120px,auto) 10px;
        gap:3px;
        width:100%;
        min-width:0;
      }

      .cm-table-scroll {
        grid-column:2;
        grid-row:1;
        width:100%;
        max-height:260px;
        min-height:110px;
        overflow:auto;
        border:1px solid #cbd5e1;
        background:#fff;
        overscroll-behavior:contain;
        scrollbar-width:thin;
      }

      .cm-storage-table {
        border-collapse:separate;
        border-spacing:0;
        width:max-content;
        min-width:100%;
        table-layout:fixed;
        font-size:10px;
      }

      .cm-storage-table th,
      .cm-storage-table td {
        position:relative;
        box-sizing:border-box;
        padding:3px 5px;
        border-right:1px solid #d8dee8;
        border-bottom:1px solid #d8dee8;
        text-align:center;
        vertical-align:middle;
        overflow-wrap:anywhere;
        background:#fff;
      }

      .cm-storage-table th {
        position:sticky;
        top:0;
        z-index:3;
        height:30px;
        min-height:30px;
        padding:4px 9px 4px 4px;
        background:#e8edf4;
        font-weight:700;
        user-select:none;
      }

      .cm-storage-table th:first-child {
        left:0;
        z-index:5;
      }

      .cm-storage-table .cm-select-column {
        position:sticky;
        left:0;
        z-index:2;
        width:45px;
        min-width:45px;
        background:#f5f7fa;
      }

      .cm-storage-table thead .cm-select-column {
        z-index:6;
        background:#e8edf4;
      }

      .cm-storage-table tfoot td {
        position:sticky;
        bottom:0;
        z-index:2;
        background:#e9f2fb;
        font-weight:700;
        border-top:2px solid #7b98b5;
      }

      .cm-storage-table tfoot .cm-select-column {
        z-index:4;
        background:#e9f2fb;
      }

      .cm-storage-table tbody tr:nth-child(even) td {
        background:#fafbfd;
      }

      .cm-storage-table tbody tr:hover td {
        background:#eef5fc;
      }

      .cm-storage-table .cm-resize-handle {
        position:absolute;
        top:0;
        right:0;
        width:7px;
        height:100%;
        cursor:col-resize;
        touch-action:none;
      }

      .cm-storage-table .cm-resize-handle:after {
        content:"";
        position:absolute;
        right:2px;
        top:20%;
        width:2px;
        height:60%;
        background:#8a9aab;
      }

      .cm-storage-table th.cm-column-drag-over {
        outline:2px dashed #2563eb;
        outline-offset:-3px;
      }

      .cm-storage-photo {
        width:30px;
        height:30px;
        object-fit:contain;
        border-radius:3px;
      }

      .cm-table-vertical-track {
        grid-column:1;
        grid-row:1;
        position:relative;
        width:10px;
        min-height:110px;
        border-radius:8px;
        background:#e3e8ef;
        touch-action:none;
      }

      .cm-table-vertical-thumb {
        position:absolute;
        left:1px;
        top:0;
        width:8px;
        min-height:28px;
        border-radius:8px;
        background:#8293a8;
      }

      .cm-table-horizontal-track {
        grid-column:2;
        grid-row:2;
        position:relative;
        height:10px;
        width:100%;
        border-radius:8px;
        background:#e3e8ef;
        touch-action:none;
      }

      .cm-table-horizontal-thumb {
        position:absolute;
        left:0;
        top:1px;
        height:8px;
        min-width:28px;
        border-radius:8px;
        background:#8293a8;
      }

      .cm-storage-toolbar {
        display:flex;
        flex-wrap:wrap;
        align-items:center;
        gap:6px;
        padding:7px;
        margin:6px 0;
        border:1px solid #d5dbe3;
        border-radius:6px;
        background:#f7f9fc;
        font-size:11px;
      }

      .cm-toolbar-button,
      .cm-storage-toolbar button,
      .cm-settings-button,
      .cm-detail-button {
      .cm-settings-button {
  position: relative !important;
  z-index: 10000 !important;
  pointer-events: auto !important;
  cursor: pointer !important;
  touch-action: manipulation !important;
}
        display:inline-block;
        padding:5px 8px;
        border:1px solid #aab7c6;
        border-radius:4px;
        background:#fff;
        color:#173b5e;
        font-size:11px;
        text-decoration:none;
        cursor:pointer;
      }

      .cm-transfer-qty-label {
        display:flex;
        align-items:center;
        gap:4px;
      }

      .cm-transfer-qty-label input {
        width:75px;
        min-width:60px;
        padding:5px;
        font-size:12px;
      }

      .cm-storage-empty,
      .cm-storage-error {
        padding:14px;
        margin:8px 0;
        text-align:center;
        border:1px solid #d5dbe3;
        border-radius:6px;
        font-size:12px;
      }

      .cm-storage-error,
      .cm-storage-warning {
        color:#a12b24;
      }

      .cm-settings-overlay,
      .cm-details-overlay,
      .cm-transfer-overlay {
        position:fixed;
        inset:0;
        z-index:9999;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:12px;
        background:rgba(0,0,0,.55);
      }

      .cm-settings-modal,
      .cm-details-modal,
      .cm-transfer-modal {
        width:min(620px,100%);
        max-height:90vh;
        overflow:auto;
        padding:14px;
        border-radius:8px;
        background:#fff;
        color:#17212d;
        font-size:12px;
      }

      .cm-settings-title,
      .cm-details-title,
      .cm-transfer-modal h3 {
        margin:0 0 12px;
        font-size:15px;
        font-weight:700;
      }

      .cm-settings-columns {
        display:grid;
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:6px;
        max-height:42vh;
        overflow:auto;
        padding:8px;
        border:1px solid #d5dbe3;
      }

      .cm-settings-column {
        display:flex;
        align-items:center;
        gap:5px;
        padding:3px;
      }

      .cm-row-height-label,
      .cm-custom-column-form {
        display:flex;
        flex-wrap:wrap;
        align-items:center;
        gap:7px;
        margin-top:12px;
      }

      .cm-row-height-label input,
      .cm-custom-column-form input {
        min-width:90px;
        max-width:150px;
        padding:6px;
      }

      .cm-settings-actions,
      .cm-details-actions,
      .cm-transfer-actions {
        display:flex;
        flex-wrap:wrap;
        gap:7px;
        margin-top:14px;
      }

      .cm-settings-actions button,
      .cm-details-actions button,
      .cm-transfer-actions button,
      .cm-custom-column-form button {
        padding:7px 10px;
        border:1px solid #aab7c6;
        border-radius:5px;
        background:#f5f7fa;
        cursor:pointer;
      }

      .cm-details-photo {
        display:block;
        width:90px;
        height:90px;
        object-fit:contain;
        margin:0 auto 10px;
      }

      .cm-details-grid {
        display:grid;
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:5px;
      }

      .cm-details-row {
        display:flex;
        flex-direction:column;
        gap:3px;
        padding:6px;
        border:1px solid #e1e6ed;
        border-radius:4px;
        overflow-wrap:anywhere;
      }

      .cm-details-row strong {
        color:#43566b;
      }

      .cm-details-batch-heading {
        margin:14px 0 6px;
        font-weight:700;
      }

      .cm-details-batches,
      .cm-transfer-preview-table {
        overflow:auto;
        max-width:100%;
      }

      .cm-details-batches table,
      .cm-transfer-preview-table table {
        width:100%;
        border-collapse:collapse;
        font-size:10px;
      }

      .cm-details-batches th,
      .cm-details-batches td,
      .cm-transfer-preview-table th,
      .cm-transfer-preview-table td {
        padding:5px;
        border:1px solid #d5dbe3;
        text-align:center;
      }

      .cm-details-batches th,
      .cm-transfer-preview-table th {
        background:#edf1f6;
      }

      .cm-transfer-warning {
        padding:8px;
        border-radius:5px;
        background:#fff6df;
      }

      @media (max-width:480px) {
        .cm-details-grid {
          grid-template-columns:1fr;
        }

        .cm-settings-columns {
          grid-template-columns:1fr;
        }

        .cm-table-scroll {
          max-height:230px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* =======================================================
     INITIALIZATION
     ======================================================= */

  function bindSearchInputs() {
    /*
      storage.html-এর search input-এ inline oninput
      handler আছে। তাই এখানে দ্বিতীয় listener যোগ করা হচ্ছে না।
    */
  }

  function initialize() {
    try {
      installTableStyles();
      requireCore();
      bindSearchInputs();

      renderAll();

      window.addEventListener("resize", function () {
        document.querySelectorAll(
          ".cm-table-layout"
        ).forEach(function (layout) {
          updateAllScrollTracks(layout);
        });
      });

      console.log(
        "CASH MANAGER Storage Management " +
        VERSION +
        " initialized."
      );

    } catch (error) {
      console.error("Storage initialization error:", error);

      alert(
        error.message ||
        "স্টোর ব্যবস্থাপনা চালু করা যায়নি।"
      );
    }
  }

  /* =======================================================
     PUBLIC API
     ======================================================= */
window.CMOpenStore = function (store) {
  if (!STORES.includes(store)) return;

  const mainPanel = byId("mainStorePanel");
  const reservedPanel = byId("reservedStorePanel");

  if (mainPanel) {
    mainPanel.hidden = store !== "main";
    mainPanel.style.display =
      store === "main" ? "block" : "none";
  }

  if (reservedPanel) {
    reservedPanel.hidden = store !== "reserved";
    reservedPanel.style.display =
      store === "reserved" ? "block" : "none";
  }

  try {
    renderStore(store);

    const activePanel = store === "main"
      ? mainPanel
      : reservedPanel;

    if (activePanel) {
      activePanel.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }

  } catch (error) {
    console.error("Store opening error:", error);
    alert(error.message || "স্টোর খোলা যায়নি।");
  }
};

window.CMClosePanels = function () {
  const mainPanel = byId("mainStorePanel");
  const reservedPanel = byId("reservedStorePanel");

  if (mainPanel) {
    mainPanel.hidden = true;
    mainPanel.style.display = "none";
  }

  if (reservedPanel) {
    reservedPanel.hidden = true;
    reservedPanel.style.display = "none";
  }

  state.activeStore = "main";
  state.transferPreview = null;
};

  window.CMRenderStore = CMRenderStore;
  window.CMSelectStorageProduct = CMSelectStorageProduct;
  window.CMClearStorageSelection = CMClearStorageSelection;

  window.CMOpenTableSettings = CMOpenTableSettings;
  window.CMCloseTableSettings = CMCloseTableSettings;
  window.CMSaveTableSettings = CMSaveTableSettings;
  window.CMResetTableSettings = CMResetTableSettings;
  window.CMAddCustomStorageColumn = CMAddCustomStorageColumn;

  window.CMShowStorageDetails = CMShowStorageDetails;
  window.CMCloseStorageDetails = CMCloseStorageDetails;

  window.CMPreviewStorageTransfer = CMPreviewStorageTransfer;
  window.CMConfirmStorageTransfer = CMConfirmStorageTransfer;
  window.CMCloseTransferConfirmation = CMCloseTransferConfirmation;

  window.CMEditCustomStorageField = CMEditCustomStorageField;

  window.CMStorage = {
    version: VERSION,
    requiredCoreVersion: REQUIRED_CORE_VERSION,
    render: renderAll,
    renderStore: renderStore,
    getStoreProducts: getStoreProducts,
    getStoreTotals: getStoreTotals
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }

})(window, document);
