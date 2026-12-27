
/*
 CASH MANAGER
 STOCK CORE
 Version: 1.1.0

 Main Store + Reserved Store
 Safe Migration + FIFO + Batch History

 IMPORTANT:
 1. No automatic migration.
 2. All stock changes are in-memory until saveProducts().
 3. Migration requires a successful backup.
*/

(function (window) {
  "use strict";

  const PRODUCT_KEY = "cm_products";
  const BACKUP_KEY = "cm_products_backup_before_store_core";
  const TRANSFER_KEY = "cm_transfers";

  const STORES = ["main", "reserved"];
  const VERSION = "1.1.0";

  /* =====================================
     BASIC HELPERS
  ===================================== */

  function makeId(prefix = "CM") {
    return prefix + "-" + Date.now() + "-" +
      Math.random().toString(36).slice(2, 9);
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function deepCopy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function readArray(key) {
    let raw;

    try {
      raw = localStorage.getItem(key);

      if (raw === null || raw === "") return [];

      const data = JSON.parse(raw);

      if (!Array.isArray(data)) {
        throw new Error("ডেটা Array নয়।");
      }

      return data;

    } catch (error) {
      console.error("Read Error:", key, error);
      throw new Error("সংরক্ষিত তথ্য পড়া যাচ্ছে না: " + key);
    }
  }

  function saveArray(key, data) {
    if (!Array.isArray(data)) {
      throw new Error("ভুল ডেটা ফরম্যাট।");
    }

    const raw = JSON.stringify(data);

    try {
      localStorage.setItem(key, raw);

      if (localStorage.getItem(key) !== raw) {
        throw new Error("সংরক্ষিত তথ্য যাচাই করা যায়নি।");
      }

      return true;

    } catch (error) {
      console.error("Save Error:", key, error);
      throw new Error("তথ্য সংরক্ষণ করা যায়নি: " + key);
    }
  }

  function getProducts() {
    return readArray(PRODUCT_KEY);
  }

  function saveProducts(products) {
    return saveArray(PRODUCT_KEY, products);
  }

  function validStore(store) {
    return STORES.includes(store);
  }

  function emptyStore() {
    return {
      batches: [],
      stockHistory: []
    };
  }

  function validProduct(product) {
    return product &&
      typeof product === "object" &&
      !Array.isArray(product);
  }

  /* =====================================
     STORE STRUCTURE
  ===================================== */

  function hasCompleteStoreStructure(product) {
    return validProduct(product) &&
      product.storeStocks &&
      typeof product.storeStocks === "object" &&
      product.storeStocks.main &&
      product.storeStocks.reserved &&
      Array.isArray(product.storeStocks.main.batches) &&
      Array.isArray(product.storeStocks.main.stockHistory) &&
      Array.isArray(product.storeStocks.reserved.batches) &&
      Array.isArray(product.storeStocks.reserved.stockHistory);
  }

  function ensureProduct(product) {
    if (!validProduct(product)) {
      throw new Error("সঠিক পণ্য নির্বাচন করুন।");
    }

    if (!product.storeStocks ||
        typeof product.storeStocks !== "object") {
      product.storeStocks = {};
    }

    STORES.forEach(store => {
      if (!product.storeStocks[store] ||
          typeof product.storeStocks[store] !== "object") {
        product.storeStocks[store] = emptyStore();
      }

      const data = product.storeStocks[store];

      if (!Array.isArray(data.batches)) {
        data.batches = [];
      }

      if (!Array.isArray(data.stockHistory)) {
        data.stockHistory = [];
      }
    });

    return product;
  }

  function getStoreData(product, store) {
    if (!validStore(store)) {
      throw new Error("স্টোর নির্বাচন সঠিক নয়।");
    }

    ensureProduct(product);

    return product.storeStocks[store];
  }

  function getBatches(product, store) {
    return getStoreData(product, store).batches;
  }

  /* =====================================
     STOCK CALCULATIONS
  ===================================== */

  function getStock(product, store) {
    return getBatches(product, store).reduce(
      (sum, batch) =>
        sum + Math.max(0, number(batch.qty)),
      0
    );
  }

  function getAverageCost(product, store) {
    const batches = getBatches(product, store);

    let totalQty = 0;
    let totalCost = 0;

    batches.forEach(batch => {
      const qty = Math.max(0, number(batch.qty));
      const cost = Math.max(0, number(batch.cost));

      totalQty += qty;
      totalCost += qty * cost;
    });

    return totalQty > 0 ? totalCost / totalQty : 0;
  }

  /* =====================================
     STOCK HISTORY
  ===================================== */

  function addHistory(product, store, entry) {
    const data = getStoreData(product, store);

    data.stockHistory.push({
      historyId: makeId("HIST"),
      date: new Date().toISOString(),
      ...entry
    });
  }

  /* =====================================
     ADD STOCK
  ===================================== */

  function addStock(product, store, details) {
    if (!details || typeof details !== "object") {
      throw new Error("স্টকের তথ্য পাওয়া যায়নি।");
    }

    const qty = number(details.qty);
    const cost = number(details.cost);

    if (!Number.isFinite(qty) || qty <= 0 ||
        !Number.isFinite(cost) || cost < 0) {
      throw new Error("পরিমাণ বা ক্রয়মূল্য সঠিক নয়।");
    }

    const data = getStoreData(product, store);

    const batch = {
      batchId: makeId("BATCH"),
      qty,
      cost,
      date: details.date ||
        new Date().toISOString().slice(0, 10),
      supplier: details.supplier || "",
      purchaseId: details.purchaseId || "",
      createdAt: new Date().toISOString(),
      source: details.source || "purchase"
    };

    data.batches.push(batch);

    addHistory(product, store, {
      type: "stock_in",
      qty,
      cost,
      batchId: batch.batchId,
      purchaseId: batch.purchaseId,
      note: details.note || "নতুন স্টক যোগ"
    });

    return batch;
  }

  /* =====================================
     FIFO DEDUCTION
  ===================================== */

  function deductFIFO(product, store, requestedQty) {
    const qty = number(requestedQty);

    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error("স্টকের পরিমাণ সঠিক নয়।");
    }

    const data = getStoreData(product, store);
    const available = getStock(product, store);

    if (available < qty) {
      throw new Error(
        "পর্যাপ্ত স্টক নেই। বর্তমান স্টক: " + available
      );
    }

    const batches = [...data.batches].sort((a, b) => {
      const dateCompare =
        String(a.date || "").localeCompare(String(b.date || ""));

      if (dateCompare !== 0) return dateCompare;

      return String(a.createdAt || "").localeCompare(
        String(b.createdAt || "")
      );
    });

    let remaining = qty;
    const allocations = [];

    for (const batch of batches) {
      if (remaining <= 0) break;

      const availableQty = Math.max(0, number(batch.qty));

      if (availableQty <= 0) continue;

      const take = Math.min(availableQty, remaining);

      batch.qty = availableQty - take;
      remaining -= take;

      allocations.push({
        batchId: batch.batchId,
        qty: take,
        cost: number(batch.cost),
        date: batch.date || "",
        supplier: batch.supplier || "",
        purchaseId: batch.purchaseId || ""
      });
    }

    if (remaining > 0) {
      throw new Error("স্টক কমানোর হিসাব সম্পূর্ণ হয়নি।");
    }

    // শূন্য ব্যাচ মুছে ফেলা হবে না।
    // বিক্রয় বাতিল হলে মূল ব্যাচে স্টক ফেরত লাগতে পারে।

    addHistory(product, store, {
      type: "stock_out",
      qty,
      allocations: deepCopy(allocations),
      note: "স্টক থেকে পণ্য বের হয়েছে"
    });

    return allocations;
  }

  /* =====================================
     RESTORE STOCK
  ===================================== */

  function restoreAllocations(product, store, allocations) {
    if (!Array.isArray(allocations) ||
        allocations.length === 0) {
      throw new Error("ফেরত দেওয়ার ব্যাচের তথ্য নেই।");
    }

    const data = getStoreData(product, store);

    // পরিবর্তনের আগে সব তথ্য যাচাই।
    for (const allocation of allocations) {
      const qty = number(allocation.qty);

      if (!allocation.batchId || !Number.isFinite(qty) || qty <= 0) {
        throw new Error("ফেরত স্টকের তথ্য সঠিক নয়।");
      }

      const batch = data.batches.find(
        item => String(item.batchId) === String(allocation.batchId)
      );

      if (!batch) {
        throw new Error(
          "মূল ব্যাচ পাওয়া যায়নি: " + allocation.batchId
        );
      }
    }

    let restoredQty = 0;

    allocations.forEach(allocation => {
      const batch = data.batches.find(
        item => String(item.batchId) === String(allocation.batchId)
      );

      const qty = number(allocation.qty);

      batch.qty = number(batch.qty) + qty;
      restoredQty += qty;
    });

    addHistory(product, store, {
      type: "stock_return",
      qty: restoredQty,
      allocations: deepCopy(allocations),
      note: "বিক্রয় বাতিল করে স্টক ফেরত"
    });

    return restoredQty;
  }

  /* =====================================
     TRANSFER STOCK
     Caller must save products and transfer
     record after this function succeeds.
  ===================================== */

  function transferStock(product, from, to, requestedQty) {
    if (!validStore(from) ||
        !validStore(to) ||
        from === to) {
      throw new Error("ট্রান্সফারের স্টোর সঠিক নয়।");
    }

    const qty = number(requestedQty);

    if (!Number.isFinite(qty) ||
        qty <= 0 ||
        getStock(product, from) < qty) {
      throw new Error("ট্রান্সফারের জন্য পর্যাপ্ত স্টক নেই।");
    }

    const source = getStoreData(product, from);
    const destination = getStoreData(product, to);

    // পরিবর্তনের আগে পণ্যের অবস্থা সংরক্ষণ।
    const originalProduct = deepCopy(product);

    try {
      const allocations = deductFIFO(product, from, qty);
      const transferId = makeId("TRF");
      const transferDate = new Date().toISOString();

      allocations.forEach(item => {
        destination.batches.push({
          batchId: makeId("BATCH"),
          sourceBatchId: item.batchId,
          qty: item.qty,
          cost: item.cost,
          date: item.date,
          supplier: item.supplier,
          purchaseId: item.purchaseId,
          transferId,
          createdAt: transferDate,
          source: "transfer"
        });
      });

      addHistory(product, from, {
        type: "transfer_out",
        qty,
        transferId,
        to,
        note: "অন্য স্টোরে পাঠানো হয়েছে"
      });

      addHistory(product, to, {
        type: "transfer_in",
        qty,
        transferId,
        from,
        note: "অন্য স্টোর থেকে গ্রহণ করা হয়েছে"
      });

      return {
        transferId,
        productId: product.productId || "",
        from,
        to,
        qty,
        allocations: deepCopy(allocations),
        date: transferDate,
        status: "completed"
      };

    } catch (error) {
      // কোনো ধাপে সমস্যা হলে পণ্যের আগের অবস্থা ফেরত।
      Object.keys(product).forEach(key => {
        delete product[key];
      });

      Object.assign(product, originalProduct);

      throw error;
    }
  }

  /* =====================================
     MIGRATION HELPERS
  ===================================== */

  function getLegacyBatchQty(batch) {
    const hasQty = batch.qty !== undefined;
    const hasRemaining = batch.remaining !== undefined;
    const hasQuantity = batch.quantity !== undefined;

    if (hasQty && hasRemaining &&
        number(batch.qty) !== number(batch.remaining)) {
      return {
        valid: false,
        qty: 0,
        message: "qty ও remaining ভিন্ন।"
      };
    }

    if (hasQty && hasQuantity &&
        number(batch.qty) !== number(batch.quantity)) {
      return {
        valid: false,
        qty: 0,
        message: "qty ও quantity ভিন্ন।"
      };
    }

    if (hasRemaining && hasQuantity &&
        number(batch.remaining) !== number(batch.quantity)) {
      return {
        valid: false,
        qty: 0,
        message: "remaining ও quantity ভিন্ন।"
      };
    }

    const value = hasRemaining
      ? batch.remaining
      : hasQty
        ? batch.qty
        : hasQuantity
          ? batch.quantity
          : 0;

    const qty = Number(value);

    if (!Number.isFinite(qty) || qty < 0) {
      return {
        valid: false,
        qty: 0,
        message: "ব্যাচের পরিমাণ সঠিক নয়।"
      };
    }

    return {
      valid: true,
      qty,
      message: ""
    };
  }

  function getLegacyStock(product) {
    const fields = [
      "currentStock",
      "openingStock",
      "stockQty",
      "stock",
      "quantity"
    ];

    for (const key of fields) {
      const value = product[key];

      if (value !== undefined &&
          value !== null &&
          value !== "") {
        const qty = Number(value);

        if (!Number.isFinite(qty) || qty < 0) {
          return {
            valid: false,
            qty: 0,
            field: key
          };
        }

        if (qty > 0) {
          return {
            valid: true,
            qty,
            field: key
          };
        }
      }
    }

    return {
      valid: true,
      qty: 0,
      field: ""
    };
  }

  /* =====================================
     MIGRATION PREVIEW
     No data changes here.
  ===================================== */

  function previewMigration() {
    const products = getProducts();

    const report = {
      version: VERSION,
      totalProducts: products.length,
      alreadyMigrated: 0,
      needsMigration: 0,
      oldBatchCount: 0,
      oldStockQty: 0,
      openingStockQty: 0,
      issues: []
    };

    products.forEach((product, index) => {
      if (!validProduct(product)) {
        report.issues.push({
          index,
          productId: "",
          message: "পণ্যের তথ্য সঠিক নয়।"
        });
        return;
      }

      if (hasCompleteStoreStructure(product)) {
        report.alreadyMigrated++;
        return;
      }

      if (product.storeStocks) {
        report.issues.push({
          index,
          productId: product.productId || "",
          message: "আংশিক Store Structure পাওয়া গেছে।"
        });
        return;
      }

      report.needsMigration++;

      const batches = Array.isArray(product.batches)
        ? product.batches
        : [];

      report.oldBatchCount += batches.length;

      let batchQty = 0;

      batches.forEach((batch, batchIndex) => {
        if (!validProduct(batch)) {
          report.issues.push({
            index,
            productId: product.productId || "",
            message: "ব্যাচ " + (batchIndex + 1) + " সঠিক নয়।"
          });
          return;
        }

        const result = getLegacyBatchQty(batch);

        if (!result.valid) {
          report.issues.push({
            index,
            productId: product.productId || "",
            message: result.message
          });
          return;
        }

        const costValue =
          batch.cost !== undefined
            ? Number(batch.cost)
            : Number(batch.purchasePrice || 0);

        if (!Number.isFinite(costValue) || costValue < 0) {
          report.issues.push({
            index,
            productId: product.productId || "",
            message: "ব্যাচের ক্রয়মূল্য সঠিক নয়।"
          });
          return;
        }

        batchQty += result.qty;
      });

      report.oldStockQty += batchQty;

      if (batches.length === 0) {
        const opening = getLegacyStock(product);

        if (!opening.valid) {
          report.issues.push({
            index,
            productId: product.productId || "",
            message: "পুরোনো স্টক ফিল্ড সঠিক নয়: " +
              opening.field
          });
        } else {
          report.openingStockQty += opening.qty;
        }
      }
    });

    return report;
  }

  /* =====================================
     BACKUP
  ===================================== */

  function createBackup() {
    const existing = localStorage.getItem(BACKUP_KEY);

    if (existing !== null) {
      try {
        const parsed = JSON.parse(existing);

        if (!Array.isArray(parsed)) {
          throw new Error("ব্যাকআপ ফরম্যাট সঠিক নয়।");
        }

        return {
          success: true,
          existed: true,
          key: BACKUP_KEY
        };

      } catch (error) {
        throw new Error(
          "আগের ব্যাকআপ যাচাই করা যাচ্ছে না। নতুন মাইগ্রেশন বন্ধ।"
        );
      }
    }

    const raw = localStorage.getItem(PRODUCT_KEY);

    if (raw === null) {
      throw new Error("পণ্যের ডেটা পাওয়া যায়নি।");
    }

    // মূল ডেটা অক্ষত রেখে আলাদা ব্যাকআপ।
    JSON.parse(raw);

    try {
      localStorage.setItem(BACKUP_KEY, raw);

      if (localStorage.getItem(BACKUP_KEY) !== raw) {
        throw new Error("ব্যাকআপ যাচাই ব্যর্থ।");
      }

    } catch (error) {
      throw new Error("ব্যাকআপ তৈরি করা যায়নি।");
    }

    return {
      success: true,
      existed: false,
      key: BACKUP_KEY
    };
  }

  /* =====================================
     APPROVED MIGRATION
     Call only after reviewing preview.
  ===================================== */

  function migrateWithBackup() {
    const report = previewMigration();

    if (report.issues.length > 0) {
      throw new Error(
        "মাইগ্রেশন বন্ধ: পুরোনো ডেটায় " +
        report.issues.length +
        "টি সমস্যা পাওয়া গেছে। আগে যাচাই করুন।"
      );
    }

    const backup = createBackup();

    if (!backup.success) {
      throw new Error("ব্যাকআপ নিশ্চিত করা যায়নি।");
    }

    const originalRaw = localStorage.getItem(PRODUCT_KEY);

    if (originalRaw === null) {
      throw new Error("পণ্যের ডেটা পাওয়া যায়নি।");
    }

    const products = JSON.parse(originalRaw);
    const migrated = [];

    products.forEach(original => {
      const product = deepCopy(original);

      // আগে থেকেই সম্পূর্ণ নতুন কাঠামো থাকলে অপরিবর্তিত।
      if (hasCompleteStoreStructure(product)) {
        migrated.push(product);
        return;
      }

      const store = product.storeLocation === "reserved"
        ? "reserved"
        : "main";

      const oldBatches = Array.isArray(product.batches)
        ? product.batches
        : [];

      const converted = oldBatches.map(batch => {
        const result = getLegacyBatchQty(batch);

        return {
          ...batch,
          batchId: batch.batchId || makeId("BATCH"),
          qty: result.qty,
          cost: Math.max(
            0,
            number(
              batch.cost !== undefined
                ? batch.cost
                : batch.purchasePrice
            )
          ),
          date: batch.date || "",
          supplier: batch.supplier || "",
          purchaseId: batch.purchaseId || "",
          createdAt: batch.createdAt || ""
        };
      });

      // পুরোনো ব্যাচ না থাকলেই শুধু opening stock।
      if (oldBatches.length === 0) {
        const opening = getLegacyStock(product);

        if (opening.qty > 0) {
          converted.push({
            batchId: makeId("OPENING"),
            qty: opening.qty,
            cost: Math.max(0, number(product.purchasePrice)),
            date: new Date().toISOString().slice(0, 10),
            supplier: "আগের স্টক",
            purchaseId: "",
            createdAt: new Date().toISOString(),
            source: "opening"
          });
        }
      }

      const oldHistory = Array.isArray(product.stockHistory)
        ? deepCopy(product.stockHistory)
        : [];

      product.storeStocks = {
        main: emptyStore(),
        reserved: emptyStore()
      };

      product.storeStocks[store].batches = converted;
      product.storeStocks[store].stockHistory = oldHistory;

      // পুরোনো তথ্য আলাদা করে রাখা হবে।
      product.legacyBatches = deepCopy(oldBatches);
      product.legacyStockHistory = oldHistory;

      product.storeMigrationVersion = 1;
      product.storeMigrationDate = new Date().toISOString();

      migrated.push(product);
    });

    try {
      saveProducts(migrated);

      return {
        success: true,
        backupKey: BACKUP_KEY,
        migratedProducts: report.needsMigration,
        totalProducts: migrated.length
      };

    } catch (error) {
      // সংরক্ষণ ব্যর্থ হলে আগের মূল ডেটা ফেরত।
      try {
        localStorage.setItem(PRODUCT_KEY, originalRaw);
      } catch (restoreError) {
        console.error("Migration Rollback Error:", restoreError);
      }

      throw new Error(
        "মাইগ্রেশন সংরক্ষণ ব্যর্থ হয়েছে। " +
        "মূল ডেটা ফেরত দেওয়ার চেষ্টা করা হয়েছে।"
      );
    }
  }

  /* =====================================
     TRANSFER RECORDS
  ===================================== */

  function getTransfers() {
    return readArray(TRANSFER_KEY);
  }

  function saveTransfers(transfers) {
    return saveArray(TRANSFER_KEY, transfers);
  }

  /* =====================================
     PUBLIC API
  ===================================== */

  window.CMStockCore = Object.freeze({
    version: VERSION,

    getProducts,
    saveProducts,

    ensureProduct,
    getStoreData,
    getBatches,

    getStock,
    getAverageCost,

    addStock,
    deductFIFO,
    restoreAllocations,

    transferStock,

    getTransfers,
    saveTransfers,

    previewMigration,
    createBackup,
    migrateWithBackup,

    getStores: function () {
      return [...STORES];
    }
  });

})(window);
