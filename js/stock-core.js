
/*
 CASH MANAGER
 STOCK CORE
 Version: 1.0.0

 Main Store + Reserved Store
 পুরোনো ডেটা স্বয়ংক্রিয়ভাবে পরিবর্তন করে না।
*/

(function (window) {
  "use strict";

  const PRODUCT_KEY = "cm_products";
  const BACKUP_KEY = "cm_products_backup_before_store_core";
  const TRANSFER_KEY = "cm_transfers";

  const STORES = ["main", "reserved"];

  function makeId(prefix = "CM") {
    return prefix + "-" + Date.now() + "-" +
      Math.random().toString(36).slice(2, 9);
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function readArray(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error("ডেটা পড়তে সমস্যা:", key, error);
      throw new Error("সংরক্ষিত ডেটা পড়া যাচ্ছে না।");
    }
  }

  function saveArray(key, data) {
    if (!Array.isArray(data)) {
      throw new Error("ভুল ডেটা ফরম্যাট।");
    }

    localStorage.setItem(key, JSON.stringify(data));
  }

  function getProducts() {
    return readArray(PRODUCT_KEY);
  }

  function saveProducts(products) {
    saveArray(PRODUCT_KEY, products);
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

  function ensureProduct(product) {
    if (!product || typeof product !== "object") {
      throw new Error("সঠিক পণ্য নির্বাচন করুন।");
    }

    if (!product.storeStocks ||
        typeof product.storeStocks !== "object") {
      product.storeStocks = {
        main: emptyStore(),
        reserved: emptyStore()
      };
    }

    STORES.forEach(store => {
      const data = product.storeStocks[store];

      if (!data || typeof data !== "object") {
        product.storeStocks[store] = emptyStore();
      }

      if (!Array.isArray(product.storeStocks[store].batches)) {
        product.storeStocks[store].batches = [];
      }

      if (!Array.isArray(product.storeStocks[store].stockHistory)) {
        product.storeStocks[store].stockHistory = [];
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

  function getStock(product, store) {
    return getBatches(product, store).reduce(
      (sum, batch) => sum + Math.max(0, number(batch.qty)),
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

  function addHistory(product, store, entry) {
    const data = getStoreData(product, store);

    data.stockHistory.push({
      historyId: makeId("HIST"),
      date: new Date().toISOString(),
      ...entry
    });
  }

  function addStock(product, store, details) {
    const qty = number(details.qty);
    const cost = number(details.cost);

    if (qty <= 0 || cost < 0) {
      throw new Error("পরিমাণ বা ক্রয়মূল্য সঠিক নয়।");
    }

    const data = getStoreData(product, store);

    const batch = {
      batchId: makeId("BATCH"),
      qty,
      cost,
      date: details.date || new Date().toISOString().slice(0, 10),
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

  // FIFO পদ্ধতিতে স্টক কমানো
  function deductFIFO(product, store, requestedQty) {
    const qty = number(requestedQty);

    if (qty <= 0) {
      throw new Error("বিক্রয়ের পরিমাণ সঠিক নয়।");
    }

    const data = getStoreData(product, store);
    const available = getStock(product, store);

    if (available < qty) {
      throw new Error("এই স্টোরে পর্যাপ্ত স্টক নেই।");
    }

    const batches = [...data.batches].sort((a, b) =>
      String(a.date || "").localeCompare(String(b.date || ""))
    );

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

    addHistory(product, store, {
      type: "stock_out",
      qty,
      allocations,
      note: "বিক্রয়"
    });

    return allocations;
  }

  // বিক্রয় বাতিল হলে মূল ব্যাচে স্টক ফেরত
  function restoreAllocations(product, store, allocations) {
    if (!Array.isArray(allocations) || !allocations.length) {
      throw new Error("ফেরত দেওয়ার ব্যাচের তথ্য নেই।");
    }

    const data = getStoreData(product, store);

    for (const allocation of allocations) {
      const batch = data.batches.find(
        b => b.batchId === allocation.batchId
      );

      if (!batch) {
        throw new Error(
          "মূল ব্যাচ পাওয়া যায়নি: " + allocation.batchId
        );
      }
    }

    allocations.forEach(allocation => {
      const batch = data.batches.find(
        b => b.batchId === allocation.batchId
      );

      batch.qty = number(batch.qty) + number(allocation.qty);
    });

    const restoredQty = allocations.reduce(
      (sum, item) => sum + number(item.qty), 0
    );

    addHistory(product, store, {
      type: "stock_return",
      qty: restoredQty,
      allocations,
      note: "বিক্রয় বাতিল করে স্টক ফেরত"
    });

    return restoredQty;
  }

  // দুই স্টোরের মধ্যে স্টক স্থানান্তর
  function transferStock(product, from, to, requestedQty) {
    if (!validStore(from) || !validStore(to) || from === to) {
      throw new Error("ট্রান্সফারের স্টোর সঠিক নয়।");
    }

    const qty = number(requestedQty);

    if (qty <= 0 || getStock(product, from) < qty) {
      throw new Error("ট্রান্সফারের জন্য পর্যাপ্ত স্টক নেই।");
    }

    const source = getStoreData(product, from);
    const destination = getStoreData(product, to);

    const allocations = deductFIFO(product, from, qty);
    const transferId = makeId("TRF");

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
        createdAt: new Date().toISOString(),
        source: "transfer"
      });
    });

    addHistory(product, from, {
      type: "transfer_out",
      qty,
      transferId,
      to
    });

    addHistory(product, to, {
      type: "transfer_in",
      qty,
      transferId,
      from
    });

    return {
      transferId,
      productId: product.productId,
      from,
      to,
      qty,
      allocations,
      date: new Date().toISOString()
    };
  }

  // পুরোনো ডেটার মাইগ্রেশন পরিকল্পনা:
  // এটি শুধু যাচাই করে, কোনো ডেটা পরিবর্তন করে না।
  function previewMigration() {
    const products = getProducts();

    const report = {
      totalProducts: products.length,
      alreadyMigrated: 0,
      needsMigration: 0,
      oldBatchCount: 0,
      oldStockQty: 0,
      issues: []
    };

    products.forEach(product => {
      if (product.storeStocks &&
          product.storeStocks.main &&
          product.storeStocks.reserved) {
        report.alreadyMigrated++;
        return;
      }

      report.needsMigration++;

      const batches = Array.isArray(product.batches)
        ? product.batches : [];

      report.oldBatchCount += batches.length;

      batches.forEach(batch => {
        const qty = batch.remaining !== undefined
          ? number(batch.remaining)
          : batch.qty !== undefined
            ? number(batch.qty)
            : number(batch.quantity);

        report.oldStockQty += Math.max(0, qty);

        if (
          batch.qty !== undefined &&
          batch.remaining !== undefined &&
          number(batch.qty) !== number(batch.remaining)
        ) {
          report.issues.push({
            productId: product.productId,
            message: "পুরোনো ব্যাচের qty ও remaining ভিন্ন।"
          });
        }
      });
    });

    return report;
  }

  // অনুমোদিত মাইগ্রেশন আলাদাভাবে চালাতে হবে।
  // এই ফাংশন নিজে থেকে কখনো চালু হয় না।
  function migrateWithBackup() {
    const products = getProducts();

    if (!localStorage.getItem(BACKUP_KEY)) {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(products));
    }

    const report = previewMigration();

    if (report.issues.length > 0) {
      throw new Error(
        "পুরোনো ডেটায় অসামঞ্জস্য আছে। আগে যাচাই করতে হবে।"
      );
    }

    const migrated = products.map(original => {
      const product = JSON.parse(JSON.stringify(original));

      if (product.storeStocks &&
          product.storeStocks.main &&
          product.storeStocks.reserved) {
        ensureProduct(product);
        return product;
      }

      const store = product.storeLocation === "reserved"
        ? "reserved" : "main";

      const batches = Array.isArray(product.batches)
        ? product.batches : [];

      const converted = batches.map(batch => ({
        ...batch,
        batchId: batch.batchId || makeId("BATCH"),
        qty: Math.max(0, number(
          batch.remaining !== undefined
            ? batch.remaining
            : batch.qty !== undefined
              ? batch.qty
              : batch.quantity
        )),
        cost: Math.max(0, number(
          batch.cost !== undefined
            ? batch.cost : batch.purchasePrice
        )),
        date: batch.date || "",
        supplier: batch.supplier || "",
        purchaseId: batch.purchaseId || ""
      })).filter(batch => batch.qty > 0);

      product.storeStocks = {
        main: emptyStore(),
        reserved: emptyStore()
      };

      product.storeStocks[store].batches = converted;

      product.storeStocks[store].stockHistory =
        Array.isArray(product.stockHistory)
          ? product.stockHistory : [];

      product.legacyBatches = batches;
      product.legacyStockHistory =
        Array.isArray(product.stockHistory)
          ? product.stockHistory : [];

      return product;
    });

    saveProducts(migrated);

    return {
      success: true,
      backupKey: BACKUP_KEY,
      migratedProducts: migrated.length
    };
  }

  window.CMStockCore = Object.freeze({
    version: "1.0.0",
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
    previewMigration,
    migrateWithBackup,
    getStores: () => [...STORES]
  });

})(window);
