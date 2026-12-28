/* =========================================================
   CASH MANAGER - STOCK CORE
   Version: 1.4.1

   Main Store + Reserved Store
   FIFO + Permanent Original Batch ID
   Transfer Batch ID + Transfer ID
   Strict Batch Lineage
   Per-Batch Transfer History
   Read-only FIFO Planning
   Idempotent Restore when restoreId is supplied
   Safe Migration + Verified Backup
   Best-effort Transaction Rollback

   IMPORTANT:
   1. No automatic migration.
   2. Unknown lineage is NEVER guessed.
   3. Original Batch ID never changes.
   4. Transfer Batch ID and Transfer ID stay separate.
   5. Unresolved batches do not block unrelated FIFO batches.
   6. FIFO planning does not mutate product data.
   7. LocalStorage is NOT an atomic database.
========================================================= */

(function (window) {
  "use strict";

  const VERSION = "1.4.1";

  const PRODUCT_KEY = "cm_products";
  const TRANSFER_KEY = "cm_transfers";

  const BACKUP_PRODUCT_KEY =
    "cm_products_backup_before_store_core";

  const BACKUP_TRANSFER_KEY =
    "cm_transfers_backup_before_store_core";

  const STORES = ["main", "reserved"];
  const EPSILON = 0.000001;

  const CORE = {};

  /* =====================================================
     BASIC HELPERS
  ===================================================== */

  function isObject(value) {
    return value !== null &&
      typeof value === "object" &&
      !Array.isArray(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function number(value) {
    if (
      value === null ||
      value === undefined ||
      value === ""
    ) return NaN;

    const n = Number(value);
    return Number.isFinite(n) ? n : NaN;
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function makeId(prefix) {
    return prefix + "-" +
      Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 12);
  }

  function readArray(key) {
    const raw = localStorage.getItem(key);

    if (raw === null) return [];

    let value;

    try {
      value = JSON.parse(raw);
    } catch (error) {
      throw new Error(key + " JSON ডেটা পড়া যায়নি।");
    }

    if (!Array.isArray(value)) {
      throw new Error(key + " ডেটা Array নয়।");
    }

    return value;
  }

  function writeArray(key, value) {
    if (!Array.isArray(value)) {
      throw new Error("সংরক্ষণের জন্য Array প্রয়োজন।");
    }

    const raw = JSON.stringify(value);

    localStorage.setItem(key, raw);

    if (localStorage.getItem(key) !== raw) {
      throw new Error(key + " Save Verification ব্যর্থ।");
    }

    const check = JSON.parse(localStorage.getItem(key));

    if (!Array.isArray(check)) {
      throw new Error(key + " সংরক্ষণের পর Array নয়।");
    }

    return true;
  }

  function restoreRaw(key, raw) {
    if (raw === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, raw);
    }

    if (localStorage.getItem(key) !== raw) {
      throw new Error(key + " Rollback Verification ব্যর্থ।");
    }
  }

  function productId(product) {
    if (!isObject(product)) return "";

    return String(
      product.productId ||
      product.id ||
      product.ProductID ||
      product.productCode ||
      ""
    ).trim();
  }

  function batchId(batch) {
    return isObject(batch)
      ? String(batch.batchId || "").trim()
      : "";
  }

  function hasTransferMarkers(batch) {
    if (!isObject(batch)) return false;

    return Boolean(
      batch.transferId ||
      batch.transferBatchId ||
      batch.sourceBatchId ||
      batch.fromStore ||
      batch.toStore
    );
  }

  function validStore(store) {
    return STORES.includes(store);
  }

  function sameJSON(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function getHistoryArray(data) {
    if (!isObject(data)) {
      throw new Error("Store History Data সঠিক নয়।");
    }

    const hasCanonical = Array.isArray(data.stockHistory);
    const hasLegacy = Array.isArray(data.history);

    if (hasCanonical && hasLegacy) {
      if (!sameJSON(data.stockHistory, data.history)) {
        throw new Error(
          "stockHistory ও history-তে অমিল রয়েছে। " +
          "স্বয়ংক্রিয়ভাবে কোনো History মুছে ফেলা হবে না।"
        );
      }

      return data.stockHistory;
    }

    if (hasCanonical) return data.stockHistory;
    if (hasLegacy) return data.history;

    throw new Error("Store Stock History Array নেই।");
  }

  /*
   * Call only during an explicit mutation.
   * Read operations never synchronize or rewrite aliases.
   */
  function syncHistory(data) {
    const history = getHistoryArray(data);

    data.stockHistory = history;
    data.history = history;

    return history;
  }

  /* =====================================================
     QUANTITY / COST
  ===================================================== */

  function getQty(batch) {
    if (!isObject(batch)) {
      throw new Error("Batch তথ্য সঠিক নয়।");
    }

    const fields = [
      "remainingQty",
      "qty",
      "quantity"
    ];

    const values = [];

    fields.forEach(function (field) {
      if (!Object.prototype.hasOwnProperty.call(batch, field)) {
        return;
      }

      const raw = batch[field];

      if (raw === null || raw === undefined || raw === "") {
        throw new Error("Batch " + field + " ফাঁকা।");
      }

      const value = number(raw);

      if (!Number.isFinite(value) || value < 0) {
        throw new Error("Batch " + field + " অবৈধ।");
      }

      values.push(value);
    });

    if (!values.length) {
      throw new Error("Batch Qty পাওয়া যায়নি।");
    }

    if (values.some(value => value !== values[0])) {
      throw new Error("Batch Qty ও Remaining Qty-তে অমিল।");
    }

    return values[0];
  }

  function setQty(batch, qty) {
    const value = number(qty);

    if (!Number.isFinite(value) || value < 0) {
      throw new Error("অবৈধ Batch Qty।");
    }

    batch.qty = value;
    batch.remainingQty = value;
    batch.quantity = value;

    return batch;
  }

  function getCost(batch) {
    if (!isObject(batch)) {
      throw new Error("Batch তথ্য সঠিক নয়।");
    }

    const fields = [
      "cost",
      "purchasePrice",
      "unitCost"
    ];

    const values = [];

    fields.forEach(function (field) {
      if (!Object.prototype.hasOwnProperty.call(batch, field)) {
        return;
      }

      const raw = batch[field];

      if (raw === null || raw === undefined || raw === "") {
        throw new Error("Batch " + field + " ফাঁকা।");
      }

      const value = number(raw);

      if (!Number.isFinite(value) || value < 0) {
        throw new Error("Batch ক্রয়মূল্য অবৈধ।");
      }

      values.push(value);
    });

    if (!values.length) {
      throw new Error("Batch ক্রয়মূল্য পাওয়া যায়নি।");
    }

    if (values.some(value => value !== values[0])) {
      throw new Error("Batch ক্রয়মূল্যে অমিল রয়েছে।");
    }

    return values[0];
  }

  /* =====================================================
     STORE STRUCTURE
  ===================================================== */

  function getStoreData(product, store) {
    if (!validStore(store)) {
      throw new Error("অজানা Store: " + store);
    }

    if (!isObject(product) || !isObject(product.storeStocks)) {
      throw new Error("Product Store Structure নেই।");
    }

    const data = product.storeStocks[store];

    if (!isObject(data) || !Array.isArray(data.batches)) {
      throw new Error("Store Batch Structure সঠিক নয়।");
    }

    getHistoryArray(data);

    return data;
  }

  function getAllBatches(product) {
    const result = [];

    STORES.forEach(function (store) {
      const data = getStoreData(product, store);

      data.batches.forEach(function (batch) {
        result.push({
          store: store,
          batch: batch
        });
      });
    });

    return result;
  }

  function allBatchIds(products) {
    const ids = new Set();

    (products || []).forEach(function (product) {
      if (!isObject(product) || !isObject(product.storeStocks)) {
        return;
      }

      STORES.forEach(function (store) {
        const data = product.storeStocks[store];

        if (!isObject(data) || !Array.isArray(data.batches)) {
          return;
        }

        data.batches.forEach(function (batch) {
          const id = batchId(batch);
          if (id) ids.add(id);
        });
      });

      if (Array.isArray(product.batches)) {
        product.batches.forEach(function (batch) {
          const id = batchId(batch);
          if (id) ids.add(id);
        });
      }
    });

    return ids;
  }

  function assertUniqueBatchIds(products) {
    const seen = new Set();

    (products || []).forEach(function (product) {
      if (!isObject(product)) {
        throw new Error("Product তালিকায় অবৈধ তথ্য রয়েছে।");
      }

      const collections = [];

      if (isObject(product.storeStocks)) {
        STORES.forEach(function (store) {
          const data = product.storeStocks[store];

          if (!isObject(data)) return;

          if (!Array.isArray(data.batches)) {
            throw new Error(
              "Store " + store + "-এর Batch Array সঠিক নয়।"
            );
          }

          collections.push(data.batches);
        });
      }

      if (Array.isArray(product.batches)) {
        collections.push(product.batches);
      }

      collections.forEach(function (batches) {
        batches.forEach(function (batch) {
          const id = batchId(batch);

          if (!id) {
            throw new Error("একটি Batch-এর Batch ID নেই।");
          }

          if (seen.has(id)) {
            throw new Error("Duplicate Batch ID: " + id);
          }

          seen.add(id);
        });
      });
    });

    return true;
  }

  function assertUniqueProductIds(products) {
    if (!Array.isArray(products)) {
      throw new Error("Products Array সঠিক নয়।");
    }

    const seen = new Set();

    products.forEach(function (product) {
      const id = productId(product);

      if (!id) {
        throw new Error("একটি Product-এর Product ID নেই।");
      }

      if (seen.has(id)) {
        throw new Error("Duplicate Product ID: " + id);
      }

      seen.add(id);
    });

    return true;
  }

  /* =====================================================
     PUBLIC STORAGE API
  ===================================================== */

  CORE.version = VERSION;

  CORE.getProducts = function () {
    return readArray(PRODUCT_KEY);
  };

  CORE.saveProducts = function (products) {
    assertUniqueProductIds(products);
    assertUniqueBatchIds(products);

    return writeArray(PRODUCT_KEY, products);
  };

  CORE.getTransfers = function () {
    return readArray(TRANSFER_KEY);
  };

  CORE.saveTransfers = function (transfers) {
    return writeArray(TRANSFER_KEY, transfers);
  };

  CORE.getStores = function () {
    return clone(STORES);
  };

  CORE.getStoreData = function (product, store) {
    return getStoreData(product, store);
  };

  CORE.getBatches = function (product, store) {
    return getStoreData(product, store).batches;
  };

  CORE.ensureProduct = function (product) {
    if (!isObject(product)) {
      throw new Error("Product তথ্য সঠিক নয়।");
    }

    if (!isObject(product.storeStocks)) {
      product.storeStocks = {};
    }

    STORES.forEach(function (store) {
      if (!isObject(product.storeStocks[store])) {
        product.storeStocks[store] = {};
      }

      const data = product.storeStocks[store];

      if (!Array.isArray(data.batches)) {
        data.batches = [];
      }

      const hasCanonical = Array.isArray(data.stockHistory);
      const hasLegacy = Array.isArray(data.history);

      if (hasCanonical && hasLegacy) {
        if (!sameJSON(data.stockHistory, data.history)) {
          throw new Error(
            store + " Store-এর stockHistory ও history-তে অমিল।"
          );
        }
      } else if (hasCanonical) {
        data.history = data.stockHistory;
      } else if (hasLegacy) {
        data.stockHistory = data.history;
      } else {
        data.stockHistory = [];
        data.history = data.stockHistory;
      }
    });

    return product;
  };

  /* =====================================================
     LEGACY STOCK VALIDATION
  ===================================================== */

  function getLegacyStockInfo(product) {
    const fields = [
      "currentStock",
      "openingStock",
      "stockQty",
      "stock",
      "quantity"
    ];

    const found = [];

    fields.forEach(function (field) {
      if (!Object.prototype.hasOwnProperty.call(product, field)) {
        return;
      }

      const raw = product[field];

      if (raw === null || raw === undefined || raw === "") {
        throw new Error("Legacy stock field " + field + " ফাঁকা।");
      }

      const value = number(raw);

      if (!Number.isFinite(value) || value < 0) {
        throw new Error("Legacy stock field " + field + " অবৈধ।");
      }

      found.push({
        field: field,
        value: value
      });
    });

    if (!found.length) {
      return {
        exists: false,
        value: 0
      };
    }

    const first = found[0].value;

    if (found.some(item => item.value !== first)) {
      throw new Error(
        "পুরোনো Stock Field-গুলোর মধ্যে অমিল রয়েছে।"
      );
    }

    return {
      exists: true,
      value: first
    };
  }

  function legacyBatchTotal(batches) {
    return batches.reduce(function (sum, batch) {
      return sum + getQty(batch);
    }, 0);
  }

  function validateLegacyBatch(batch) {
    getQty(batch);
    getCost(batch);

    return {
      valid: true,
      lineage: hasTransferMarkers(batch)
        ? "legacy-unresolved"
        : "verified"
    };
  }

  /* =====================================================
     BATCH LINEAGE
  ===================================================== */

  function buildBatchMap(product) {
    const map = new Map();

    getAllBatches(product).forEach(function (entry) {
      const id = batchId(entry.batch);

      if (!id) {
        throw new Error("Batch ID নেই; Lineage যাচাই বন্ধ।");
      }

      if (map.has(id)) {
        throw new Error("Duplicate Batch ID: " + id);
      }

      map.set(id, {
        batch: entry.batch,
        store: entry.store
      });
    });

    return map;
  }

  function resolveRoot(batch, map, visited) {
    const id = batchId(batch);

    if (!id) {
      return {
        valid: false,
        reason: "Batch ID নেই।"
      };
    }

    if (visited.has(id)) {
      return {
        valid: false,
        reason: "Batch Lineage Cycle পাওয়া গেছে।"
      };
    }

    visited.add(id);

    if (!hasTransferMarkers(batch)) {
      if (
        batch.originalBatchId &&
        String(batch.originalBatchId) !== id
      ) {
        return {
          valid: false,
          reason: "Original Batch ID ও Batch ID-তে অমিল।"
        };
      }

      return {
        valid: true,
        rootId: id
      };
    }

    const required = [
      "originalBatchId",
      "sourceBatchId",
      "transferBatchId",
      "transferId",
      "fromStore",
      "toStore"
    ];

    for (const field of required) {
      if (!String(batch[field] || "").trim()) {
        return {
          valid: false,
          reason: "Transfer Batch-এর " + field + " নেই।"
        };
      }
    }

    if (
      !validStore(batch.fromStore) ||
      !validStore(batch.toStore) ||
      batch.fromStore === batch.toStore
    ) {
      return {
        valid: false,
        reason: "Transfer Store সম্পর্ক সঠিক নয়।"
      };
    }

    if (String(batch.batchId) !== String(batch.transferBatchId)) {
      return {
        valid: false,
        reason: "Transfer Batch ID ও Batch ID মেলে না।"
      };
    }

    if (String(batch.originalBatchId) === id) {
      return {
        valid: false,
        reason: "Transfer Batch-এর Original ID নিজের ID হতে পারে না।"
      };
    }

    const currentEntry = map.get(id);

    if (!currentEntry || currentEntry.batch !== batch) {
      return {
        valid: false,
        reason: "Batch-এর বর্তমান Store অবস্থান যাচাই হয়নি।"
      };
    }

    if (currentEntry.store !== batch.toStore) {
      return {
        valid: false,
        reason: "Destination Store সম্পর্ক সঠিক নয়।"
      };
    }

    const sourceEntry = map.get(String(batch.sourceBatchId));

    if (!sourceEntry) {
      return {
        valid: false,
        reason: "Source Batch পাওয়া যায়নি।"
      };
    }

    if (sourceEntry.store !== batch.fromStore) {
      return {
        valid: false,
        reason: "Source Batch ভুল Store-এ রয়েছে।"
      };
    }

    const sourceResult = resolveRoot(
      sourceEntry.batch,
      map,
      visited
    );

    if (!sourceResult.valid) return sourceResult;

    if (
      String(sourceResult.rootId) !==
      String(batch.originalBatchId)
    ) {
      return {
        valid: false,
        reason: "Source Batch-এর Original Batch ID মেলে না।"
      };
    }

    return {
      valid: true,
      rootId: sourceResult.rootId
    };
  }

  CORE.getOriginalBatchId = function (batch) {
    if (!isObject(batch)) return "";

    if (!hasTransferMarkers(batch)) {
      const id = batchId(batch);

      if (
        batch.originalBatchId &&
        String(batch.originalBatchId) !== id
      ) {
        return "";
      }

      return id;
    }

    return String(batch.originalBatchId || "");
  };

  CORE.getLineageStatus = function (batch, product) {
    if (!isObject(batch)) return "legacy-unresolved";

    if (!product) {
      if (hasTransferMarkers(batch)) {
        return "legacy-unresolved";
      }

      const id = batchId(batch);

      return id &&
        (
          !batch.originalBatchId ||
          String(batch.originalBatchId) === id
        )
        ? "verified"
        : "legacy-unresolved";
    }

    try {
      const result = resolveRoot(
        batch,
        buildBatchMap(product),
        new Set()
      );

      return result.valid
        ? "verified"
        : "legacy-unresolved";

    } catch (error) {
      return "legacy-unresolved";
    }
  };

  CORE.validateBatchLineage = function (product, batch) {
    try {
      const result = resolveRoot(
        batch,
        buildBatchMap(product),
        new Set()
      );

      return {
        valid: result.valid,
        status: result.valid
          ? "verified"
          : "legacy-unresolved",
        originalBatchId: result.rootId || "",
        reason: result.reason || ""
      };

    } catch (error) {
      return {
        valid: false,
        status: "legacy-unresolved",
        originalBatchId: "",
        reason: error.message
      };
    }
  };

  CORE.validateStoreIntegrity = function (product) {
    const issues = [];
    const lineageIssues = [];

    try {
      const entries = getAllBatches(product);
      const map = buildBatchMap(product);

      entries.forEach(function (entry) {
        const id = batchId(entry.batch);

        try {
          getQty(entry.batch);
          getCost(entry.batch);
        } catch (error) {
          issues.push({
            store: entry.store,
            batchId: id,
            reason: error.message
          });

          return;
        }

        const lineage = resolveRoot(
          entry.batch,
          map,
          new Set()
        );

        if (!lineage.valid) {
          lineageIssues.push({
            store: entry.store,
            batchId: id,
            reason: lineage.reason
          });
        }
      });

    } catch (error) {
      issues.push({
        store: "",
        batchId: "",
        reason: error.message
      });
    }

    return {
      valid: issues.length === 0,
      issues: issues,
      lineageIssues: lineageIssues
    };
  };

  /* =====================================================
     STOCK CALCULATIONS
  ===================================================== */

  CORE.getStock = function (product, store) {
    return getStoreData(product, store).batches.reduce(
      (sum, batch) => sum + getQty(batch),
      0
    );
  };

  CORE.getAverageCost = function (product, store) {
    let qty = 0;
    let value = 0;

    getStoreData(product, store).batches.forEach(function (batch) {
      const q = getQty(batch);
      const cost = getCost(batch);

      if (q > 0) {
        qty += q;
        value += q * cost;
      }
    });

    return qty > 0 ? value / qty : 0;
  };

  /* =====================================================
     FIFO PLAN
  ===================================================== */

  CORE.planFIFO = function (product, store, requestedQty) {
    if (!validStore(store)) {
      throw new Error("অজানা Store।");
    }

    const qty = number(requestedQty);

    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error("সঠিক FIFO Qty দিন।");
    }

    const integrity = CORE.validateStoreIntegrity(product);

    if (!integrity.valid) {
      throw new Error(
        "Batch Data Integrity ব্যর্থ: " +
        integrity.issues[0].reason
      );
    }

    const batches = getStoreData(product, store).batches
      .map(function (batch, index) {
        return {
          batch: batch,
          index: index,
          qty: getQty(batch),
          cost: getCost(batch)
        };
      })
      .filter(item => item.qty > 0);

    let remaining = qty;
    const allocations = [];

    for (const item of batches) {
      if (remaining <= EPSILON) break;

      const lineage = CORE.validateBatchLineage(
        product,
        item.batch
      );

      if (!lineage.valid) {
        throw new Error(
          "FIFO-তে ব্যবহৃত Batch-এর Lineage Verified নয়। " +
          "Batch ID: " + batchId(item.batch) +
          ". " + lineage.reason
        );
      }

      const take = Math.min(item.qty, remaining);

      allocations.push({
        batchId: batchId(item.batch),
        originalBatchId: lineage.originalBatchId,
        qty: take,
        cost: item.cost,
        date: item.batch.date || "",
        supplier: item.batch.supplier || "",
        purchaseId: item.batch.purchaseId || ""
      });

      remaining -= take;
    }

    if (remaining > EPSILON) {
      throw new Error(
        "পর্যাপ্ত Verified স্টক নেই। ঘাটতি: " + remaining
      );
    }

    return {
      productId: productId(product),
      store: store,
      requestedQty: qty,
      allocations: allocations,
      totalCost: allocations.reduce(
        (sum, item) => sum + item.qty * item.cost,
        0
      )
    };
  };

  /* =====================================================
     FIFO APPLY
  ===================================================== */

  CORE.applyFIFO = function (
    product,
    store,
    plan,
    reason,
    options
  ) {
    const data = getStoreData(product, store);
    const snapshot = clone(data);

    try {
      if (
        !plan ||
        plan.store !== store ||
        plan.productId !== productId(product) ||
        !Array.isArray(plan.allocations)
      ) {
        throw new Error("FIFO Plan সঠিক নয়।");
      }

      const requested = number(plan.requestedQty);

      if (!Number.isFinite(requested) || requested <= 0) {
        throw new Error("FIFO Requested Qty সঠিক নয়।");
      }

      const total = plan.allocations.reduce(
        function (sum, item) {
          const qty = number(item && item.qty);

          if (!Number.isFinite(qty) || qty <= 0) {
            throw new Error("FIFO Allocation Qty অবৈধ।");
          }

          return sum + qty;
        },
        0
      );

      if (Math.abs(total - requested) > EPSILON) {
        throw new Error("FIFO Plan-এর মোট Qty সঠিক নয়।");
      }

      const seen = new Set();
      const history = syncHistory(data);
      const settings = isObject(options) ? options : {};

      plan.allocations.forEach(function (allocation) {
        if (!allocation || !allocation.batchId) {
          throw new Error("FIFO Allocation অবৈধ।");
        }

        const allocationId = String(allocation.batchId);

        if (seen.has(allocationId)) {
          throw new Error("FIFO Allocation Duplicate।");
        }

        seen.add(allocationId);

        const batch = data.batches.find(
          item => batchId(item) === allocationId
        );

        if (!batch) {
          throw new Error("FIFO Batch পাওয়া যায়নি।");
        }

        const current = getQty(batch);
        const take = number(allocation.qty);

        if (
          !Number.isFinite(take) ||
          take <= 0 ||
          take > current
        ) {
          throw new Error("FIFO Qty যাচাই ব্যর্থ।");
        }

        if (getCost(batch) !== number(allocation.cost)) {
          throw new Error("FIFO Cost পরিবর্তিত হয়েছে।");
        }

        const lineage = CORE.validateBatchLineage(
          product,
          batch
        );

        if (
          !lineage.valid ||
          lineage.originalBatchId !== allocation.originalBatchId
        ) {
          throw new Error("FIFO Batch Lineage পরিবর্তিত হয়েছে।");
        }

        setQty(batch, current - take);

        /*
         * Transfer-এর ক্ষেত্রে skipHistory=true থাকলে
         * এখানে OUT History তৈরি হবে না।
         * Transfer-এর নিজস্ব TRANSFER_OUT রেকর্ড
         * transferStock() তৈরি করবে।
         */
        if (!settings.skipHistory) {
          history.push({
            type: settings.historyType || "OUT",
            reason: reason || "FIFO",
            batchId: allocationId,
            originalBatchId: allocation.originalBatchId,
            transferBatchId: batch.transferBatchId || "",
            transferId: settings.transferId || "",
            sourceBatchId: batch.sourceBatchId || "",
            purchaseId: batch.purchaseId || "",
            qty: take,
            cost: allocation.cost,
            date: nowISO()
          });
        }
      });

      data.stockHistory = history;
      data.history = history;

      return true;

    } catch (error) {
      product.storeStocks[store] = snapshot;
      throw error;
    }
  };

  CORE.deductFIFO = function (product, store, qty, reason) {
    const plan = CORE.planFIFO(product, store, qty);

    CORE.applyFIFO(
      product,
      store,
      plan,
      reason || "SALE"
    );

    return plan.allocations;
  };

  /* =====================================================
     RESTORE ALLOCATIONS
  ===================================================== */

  CORE.restoreAllocations = function (
    product,
    store,
    allocations,
    reason,
    restoreId
  ) {
    const data = getStoreData(product, store);

    if (!Array.isArray(allocations)) {
      throw new Error("Restore Allocation Array প্রয়োজন।");
    }

    const stableRestoreId = String(restoreId || "").trim();
    const snapshot = clone(data);

    try {
      const history = syncHistory(data);

      if (stableRestoreId) {
        const alreadyRestored = history.some(function (item) {
          return item &&
            item.type === "RESTORE" &&
            String(item.restoreId || "") === stableRestoreId;
        });

        if (alreadyRestored) {
          return {
            success: true,
            alreadyRestored: true,
            idempotent: true
          };
        }
      }

      const seen = new Set();

      allocations.forEach(function (item) {
        if (!item || !item.batchId) {
          throw new Error("Restore Allocation অবৈধ।");
        }

        const id = String(item.batchId);

        if (seen.has(id)) {
          throw new Error("Restore Allocation Duplicate।");
        }

        seen.add(id);

        const batch = data.batches.find(
          entry => batchId(entry) === id
        );

        if (!batch) {
          throw new Error(
            "Restore Batch পাওয়া যায়নি: " + id
          );
        }

        const qty = number(item.qty);

        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error("Restore Qty অবৈধ।");
        }

        const currentLineage = CORE.validateBatchLineage(
          product,
          batch
        );

        if (
          item.originalBatchId &&
          (
            !currentLineage.valid ||
            currentLineage.originalBatchId !== item.originalBatchId
          )
        ) {
          throw new Error(
            "Restore Batch-এর Original Batch ID যাচাই ব্যর্থ।"
          );
        }

        setQty(batch, getQty(batch) + qty);

        history.push({
          type: "RESTORE",
          reason: reason || "RESTORE",
          restoreId: stableRestoreId || "",
          idempotent: Boolean(stableRestoreId),
          batchId: id,
          originalBatchId:
            item.originalBatchId ||
            currentLineage.originalBatchId ||
            "",
          transferBatchId: batch.transferBatchId || "",
          transferId: batch.transferId || "",
          purchaseId: batch.purchaseId || "",
          qty: qty,
          date: nowISO()
        });
      });

      data.stockHistory = history;
      data.history = history;

      return {
        success: true,
        alreadyRestored: false,
        idempotent: Boolean(stableRestoreId)
      };

    } catch (error) {
      product.storeStocks[store] = snapshot;
      throw error;
    }
  };

  /* =====================================================
     ADD STOCK
  ===================================================== */

  CORE.addStock = function (
    product,
    qty,
    cost,
    date,
    supplier,
    store,
    purchaseId
  ) {
    store = store || "main";

    const amount = number(qty);
    const unitCost = number(cost);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("সঠিক Stock Qty দিন।");
    }

    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new Error("সঠিক Purchase Cost দিন।");
    }

    if (!validStore(store)) {
      throw new Error("অজানা Store।");
    }

    const data = getStoreData(product, store);
    const history = syncHistory(data);

    const used = allBatchIds(CORE.getProducts());
    allBatchIds([product]).forEach(id => used.add(id));

    let id = makeId("BATCH");

    while (used.has(id)) {
      id = makeId("BATCH");
    }

    const batch = {
      batchId: id,
      originalBatchId: id,

      transferBatchId: "",
      transferId: "",
      sourceBatchId: "",

      lineageStatus: "verified",

      qty: amount,
      remainingQty: amount,
      quantity: amount,

      cost: unitCost,
      purchasePrice: unitCost,

      date: date || "",
      supplier: supplier || "",
      purchaseId: purchaseId || "",

      source: "purchase",
      createdAt: nowISO()
    };

    data.batches.push(batch);

    history.push({
      type: "IN",
      reason: "PURCHASE",
      batchId: id,
      originalBatchId: id,
      transferBatchId: "",
      transferId: "",
      sourceBatchId: "",
      purchaseId: purchaseId || "",
      qty: amount,
      cost: unitCost,
      date: nowISO()
    });

    data.stockHistory = history;
    data.history = history;

    return batch;
  };

  /* =====================================================
     TRANSFER STOCK
  ===================================================== */

  CORE.transferStock = function (
    product,
    fromStore,
    toStore,
    qty
  ) {
    if (
      !validStore(fromStore) ||
      !validStore(toStore) ||
      fromStore === toStore
    ) {
      throw new Error("Transfer Store নির্বাচন সঠিক নয়।");
    }

    const amount = number(qty);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Transfer Qty সঠিক নয়।");
    }

    const snapshot = clone(product);

    try {
      const id = productId(product);

      if (!id) {
        throw new Error("Product ID নেই।");
      }

      const products = CORE.getProducts();
      assertUniqueProductIds(products);

      const matches = products.filter(
        item => productId(item) === id
      );

      if (matches.length !== 1) {
        throw new Error(
          "Product ID-এর একাধিক বা অনুপস্থিত রেকর্ড রয়েছে।"
        );
      }

      /*
       * FIFO Plan শুধু নির্বাচিত positive-quantity
       * Batch-এর Lineage যাচাই করবে।
       */
      const plan = CORE.planFIFO(
        product,
        fromStore,
        amount
      );

      const usedIds = allBatchIds(products);
      allBatchIds([product]).forEach(
        value => usedIds.add(value)
      );

      const transferId = makeId("TRANSFER");
      const transferDate = nowISO();

      /*
       * Stock কমানো হবে, কিন্তু এখানে আলাদা OUT
       * History তৈরি হবে না। নিচে একবারই
       * TRANSFER_OUT History তৈরি হবে।
       */
      CORE.applyFIFO(
        product,
        fromStore,
        plan,
        "STORE_TRANSFER_OUT",
        {
          historyType: "OUT",
          transferId: transferId,
          skipHistory: true
        }
      );

      const sourceData = getStoreData(product, fromStore);
      const destinationData = getStoreData(product, toStore);

      const sourceHistory = syncHistory(sourceData);
      const destinationHistory = syncHistory(destinationData);

      const destinationBatches = [];
      const sourceHistoryRecords = [];
      const destinationHistoryRecords = [];

      plan.allocations.forEach(function (allocation) {
        const source = sourceData.batches.find(
          item => batchId(item) === allocation.batchId
        );

        if (!source) {
          throw new Error("Source Batch পাওয়া যায়নি।");
        }

        const lineage = CORE.validateBatchLineage(
          product,
          source
        );

        if (
          !lineage.valid ||
          lineage.originalBatchId !== allocation.originalBatchId
        ) {
          throw new Error("Source Batch Lineage যাচাই ব্যর্থ।");
        }

        let transferBatchId = makeId("TBATCH");

        while (usedIds.has(transferBatchId)) {
          transferBatchId = makeId("TBATCH");
        }

        usedIds.add(transferBatchId);

        const destination = {
          batchId: transferBatchId,
          originalBatchId: lineage.originalBatchId,

          transferBatchId: transferBatchId,
          transferId: transferId,
          sourceBatchId: allocation.batchId,

          qty: allocation.qty,
          remainingQty: allocation.qty,
          quantity: allocation.qty,

          cost: allocation.cost,
          purchasePrice: allocation.cost,

          date: source.date || "",
          supplier: source.supplier || "",
          purchaseId: source.purchaseId || "",

          source: "transfer",
          fromStore: fromStore,
          toStore: toStore,

          lineageStatus: "verified",
          createdAt: transferDate
        };

        destinationData.batches.push(destination);
        destinationBatches.push(clone(destination));

        const sourceHistoryRecord = {
          type: "TRANSFER_OUT",
          reason: "STORE_TRANSFER",
          batchId: allocation.batchId,
          originalBatchId: lineage.originalBatchId,
          transferBatchId: source.transferBatchId || "",
          transferId: transferId,
          sourceBatchId: allocation.batchId,
          fromStore: fromStore,
          toStore: toStore,
          from: fromStore,
          to: toStore,
          purchaseId: source.purchaseId || "",
          qty: allocation.qty,
          cost: allocation.cost,
          date: transferDate
        };

        const destinationHistoryRecord = {
          type: "TRANSFER_IN",
          reason: "STORE_TRANSFER",
          batchId: transferBatchId,
          originalBatchId: lineage.originalBatchId,
          transferBatchId: transferBatchId,
          transferId: transferId,
          sourceBatchId: allocation.batchId,
          fromStore: fromStore,
          toStore: toStore,
          from: fromStore,
          to: toStore,
          purchaseId: source.purchaseId || "",
          qty: allocation.qty,
          cost: allocation.cost,
          date: transferDate
        };

        sourceHistory.push(sourceHistoryRecord);
        destinationHistory.push(destinationHistoryRecord);

        sourceHistoryRecords.push(
          clone(sourceHistoryRecord)
        );

        destinationHistoryRecords.push(
          clone(destinationHistoryRecord)
        );
      });

      sourceData.stockHistory = sourceHistory;
      sourceData.history = sourceHistory;

      destinationData.stockHistory = destinationHistory;
      destinationData.history = destinationHistory;

      const record = {
        transferId: transferId,
        productId: id,

        from: fromStore,
        to: toStore,
        fromStore: fromStore,
        toStore: toStore,

        qty: amount,

        allocations: clone(plan.allocations),
        destinationBatches: clone(destinationBatches),

        sourceHistoryRecords: sourceHistoryRecords,
        destinationHistoryRecords: destinationHistoryRecords,

        date: transferDate,
        status: "completed"
      };

      const integrity = CORE.validateStoreIntegrity(product);

      if (!integrity.valid) {
        throw new Error(
          "Transfer-এর পর Integrity ব্যর্থ: " +
          integrity.issues[0].reason
        );
      }

      /*
       * সব পুরোনো Batch-এর Lineage পরীক্ষা করে
       * Transfer বন্ধ করা হবে না।
       *
       * শুধু এই Transfer-এ তৈরি Destination Batch
       * এবং তার Source সম্পর্ক যাচাই হবে।
       */
      destinationBatches.forEach(function (destinationBatch) {
        const currentDestination =
          destinationData.batches.find(function (item) {
            return batchId(item) === destinationBatch.batchId;
          });

        if (!currentDestination) {
          throw new Error(
            "নতুন Destination Batch পাওয়া যায়নি: " +
            destinationBatch.batchId
          );
        }

        const destinationLineage =
          CORE.validateBatchLineage(
            product,
            currentDestination
          );

        if (
          !destinationLineage.valid ||
          destinationLineage.originalBatchId !==
            destinationBatch.originalBatchId
        ) {
          throw new Error(
            "নতুন Transfer Batch-এর Lineage যাচাই ব্যর্থ: " +
            destinationBatch.batchId +
            ". " +
            destinationLineage.reason
          );
        }
      });

      assertUniqueBatchIds(
        products.map(function (item) {
          return productId(item) === id
            ? product
            : item;
        })
      );

      return record;

    } catch (error) {
      Object.keys(product).forEach(
        key => delete product[key]
      );

      Object.assign(product, clone(snapshot));

      throw error;
    }
  };

  /* =====================================================
     SAVE TRANSFER TRANSACTION
  ===================================================== */

  CORE.saveTransferTransaction = function (
    products,
    transfers
  ) {
    if (
      !Array.isArray(products) ||
      !Array.isArray(transfers)
    ) {
      throw new Error(
        "Products ও Transfers Array হতে হবে।"
      );
    }

    assertUniqueProductIds(products);
    assertUniqueBatchIds(products);

    const transferIds = new Set();

    transfers.forEach(function (item) {
      if (!item || !item.transferId) {
        throw new Error(
          "Transfer Record-এ Transfer ID নেই।"
        );
      }

      const id = String(item.transferId);

      if (transferIds.has(id)) {
        throw new Error("Duplicate Transfer ID: " + id);
      }

      transferIds.add(id);

      if (
        item.destinationBatches !== undefined &&
        !Array.isArray(item.destinationBatches)
      ) {
        throw new Error(
          "Transfer Destination Batch Array সঠিক নয়।"
        );
      }
    });

    const oldProducts = localStorage.getItem(PRODUCT_KEY);
    const oldTransfers = localStorage.getItem(TRANSFER_KEY);

    const newProducts = JSON.stringify(products);
    const newTransfers = JSON.stringify(transfers);

    try {
      localStorage.setItem(PRODUCT_KEY, newProducts);

      if (localStorage.getItem(PRODUCT_KEY) !== newProducts) {
        throw new Error(
          "Products Save Verification ব্যর্থ।"
        );
      }

      localStorage.setItem(TRANSFER_KEY, newTransfers);

      if (localStorage.getItem(TRANSFER_KEY) !== newTransfers) {
        throw new Error(
          "Transfers Save Verification ব্যর্থ।"
        );
      }

      const checkProducts = JSON.parse(
        localStorage.getItem(PRODUCT_KEY)
      );

      const checkTransfers = JSON.parse(
        localStorage.getItem(TRANSFER_KEY)
      );

      if (
        !Array.isArray(checkProducts) ||
        !Array.isArray(checkTransfers)
      ) {
        throw new Error(
          "Final Transaction Verification ব্যর্থ।"
        );
      }

      assertUniqueProductIds(checkProducts);
      assertUniqueBatchIds(checkProducts);

      return {
        success: true,
        atomic: false,
        verified: true
      };

    } catch (error) {
      const rollbackErrors = [];

      try {
        restoreRaw(PRODUCT_KEY, oldProducts);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError.message);
      }

      try {
        restoreRaw(TRANSFER_KEY, oldTransfers);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError.message);
      }

      if (rollbackErrors.length) {
        throw new Error(
          "Transaction ব্যর্থ এবং Rollback অসম্পূর্ণ: " +
          rollbackErrors.join(" | ")
        );
      }

      throw new Error(
        "Transaction বাতিল। আগের ডেটা পুনরুদ্ধার হয়েছে। " +
        error.message
      );
    }
  };

  /* =====================================================
     VERIFIED BACKUP
  ===================================================== */

  CORE.createBackup = function () {
    const productRaw = localStorage.getItem(PRODUCT_KEY);
    const transferRaw = localStorage.getItem(TRANSFER_KEY);

    if (productRaw === null) {
      throw new Error(
        "Products ডেটা নেই। Backup বন্ধ।"
      );
    }

    const products = JSON.parse(productRaw);
    const transfers = transferRaw === null
      ? []
      : JSON.parse(transferRaw);

    if (
      !Array.isArray(products) ||
      !Array.isArray(transfers)
    ) {
      throw new Error(
        "Backup-এর মূল ডেটা সঠিক নয়।"
      );
    }

    const backupProducts = JSON.stringify(products);
    const backupTransfers = JSON.stringify(transfers);

    localStorage.setItem(
      BACKUP_PRODUCT_KEY,
      backupProducts
    );

    localStorage.setItem(
      BACKUP_TRANSFER_KEY,
      backupTransfers
    );

    if (
      localStorage.getItem(BACKUP_PRODUCT_KEY) !== backupProducts ||
      localStorage.getItem(BACKUP_TRANSFER_KEY) !== backupTransfers
    ) {
      throw new Error(
        "Backup Verification ব্যর্থ। Migration বন্ধ।"
      );
    }

    const verifiedProducts = JSON.parse(
      localStorage.getItem(BACKUP_PRODUCT_KEY)
    );

    const verifiedTransfers = JSON.parse(
      localStorage.getItem(BACKUP_TRANSFER_KEY)
    );

    if (
      !Array.isArray(verifiedProducts) ||
      !Array.isArray(verifiedTransfers)
    ) {
      throw new Error(
        "Backup Final Verification ব্যর্থ।"
      );
    }

    return {
      success: true,
      products: products.length,
      transfers: transfers.length,
      createdAt: nowISO(),
      verified: true
    };
  };

  /* =====================================================
     MIGRATION INSPECTION
  ===================================================== */

  function hasCompleteStructure(product) {
    if (
      !isObject(product) ||
      !isObject(product.storeStocks)
    ) {
      return false;
    }

    return STORES.every(function (store) {
      const data = product.storeStocks[store];

      return (
        isObject(data) &&
        Array.isArray(data.batches) &&
        (
          Array.isArray(data.stockHistory) ||
          Array.isArray(data.history)
        )
      );
    });
  }

  function inspectProduct(product, index) {
    const issues = [];

    if (!isObject(product)) {
      return {
        index: index,
        issues: ["Product তথ্য সঠিক নয়।"]
      };
    }

    if (!productId(product)) {
      issues.push("Product ID নেই।");
    }

    if (hasCompleteStructure(product)) {
      try {
        STORES.forEach(function (store) {
          getHistoryArray(product.storeStocks[store]);
        });

        const integrity = CORE.validateStoreIntegrity(product);

        integrity.issues.forEach(function (item) {
          issues.push(item.reason);
        });

      } catch (error) {
        issues.push(error.message);
      }

      return {
        index: index,
        issues: issues
      };
    }

    if (product.storeStocks) {
      issues.push(
        "আংশিক Store Structure পাওয়া গেছে; স্বয়ংক্রিয় মেরামত হবে না।"
      );

      return {
        index: index,
        issues: issues
      };
    }

    let stockInfo = {
      exists: false,
      value: 0
    };

    try {
      stockInfo = getLegacyStockInfo(product);
    } catch (error) {
      issues.push(error.message);
    }

    const batches = Array.isArray(product.batches)
      ? product.batches
      : [];

    batches.forEach(function (batch, indexInProduct) {
      try {
        validateLegacyBatch(batch);
      } catch (error) {
        issues.push(
          "Legacy Batch " +
          (indexInProduct + 1) +
          ": " +
          error.message
        );
      }
    });

    if (batches.length) {
      try {
        const total = legacyBatchTotal(batches);

        if (
          stockInfo.exists &&
          Math.abs(total - stockInfo.value) > EPSILON
        ) {
          issues.push(
            "Legacy Batch মোট Qty (" + total +
            ") এবং Product Stock (" + stockInfo.value +
            ") মেলে না।"
          );
        }
      } catch (error) {
        issues.push(error.message);
      }
    }

    return {
      index: index,
      issues: issues
    };
  }

  function countUnresolvedLineage(product) {
    let count = 0;

    if (hasCompleteStructure(product)) {
      try {
        const map = buildBatchMap(product);

        getAllBatches(product).forEach(function (entry) {
          const result = resolveRoot(
            entry.batch,
            map,
            new Set()
          );

          if (!result.valid) count++;
        });
      } catch (error) {
        count++;
      }

      return count;
    }

    const batches = Array.isArray(product && product.batches)
      ? product.batches
      : [];

    batches.forEach(function (batch) {
      if (hasTransferMarkers(batch)) {
        count++;
      }
    });

    return count;
  }

  CORE.previewMigration = function () {
    const products = CORE.getProducts();

    const report = {
      totalProducts: products.length,
      alreadyMigrated: 0,
      needsMigration: 0,
      ready: 0,
      blocked: 0,

      oldBatchCount: 0,
      oldStockQty: 0,
      openingStockQty: 0,
      unresolvedLineage: 0,

      issues: [],
      canMigrate: false
    };

    const productIds = new Set();
    const batchIds = new Set();

    products.forEach(function (product, index) {
      const complete = hasCompleteStructure(product);

      if (complete) {
        report.alreadyMigrated++;
      } else {
        report.needsMigration++;
      }

      const inspected = inspectProduct(product, index);

      if (inspected.issues.length) {
        inspected.issues.forEach(function (reason) {
          report.issues.push({
            productIndex: index,
            productId: productId(product),
            reason: reason,
            message: reason
          });
        });
      }

      const pid = productId(product);

      if (pid && productIds.has(pid)) {
        report.issues.push({
          productIndex: index,
          productId: pid,
          reason: "Duplicate Product ID।",
          message: "Duplicate Product ID।"
        });
      }

      if (pid) productIds.add(pid);

      const collections = [];

      if (complete) {
        STORES.forEach(function (store) {
          const data = product.storeStocks[store];

          if (data && Array.isArray(data.batches)) {
            collections.push(data.batches);
          }
        });
      } else if (
        isObject(product) &&
        Array.isArray(product.batches)
      ) {
        collections.push(product.batches);
      }

      collections.forEach(function (batches) {
        batches.forEach(function (batch) {
          const id = batchId(batch);

          if (!id) {
            report.issues.push({
              productIndex: index,
              productId: pid,
              reason: "একটি Batch-এর Batch ID নেই।",
              message: "একটি Batch-এর Batch ID নেই।"
            });

            return;
          }

          if (batchIds.has(id)) {
            report.issues.push({
              productIndex: index,
              productId: pid,
              reason: "Duplicate Batch ID: " + id,
              message: "Duplicate Batch ID: " + id
            });
          }

          batchIds.add(id);
        });
      });

      report.unresolvedLineage +=
        countUnresolvedLineage(product);

      if (!complete && isObject(product)) {
        try {
          const stock = getLegacyStockInfo(product);

          const batches = Array.isArray(product.batches)
            ? product.batches
            : [];

          report.oldBatchCount += batches.length;

          if (batches.length) {
            report.oldStockQty += legacyBatchTotal(batches);
          } else {
            report.oldStockQty += stock.value;
            report.openingStockQty += stock.value;
          }
        } catch (error) {
          // Detailed inspection issue already reported.
        }
      }
    });

    report.blocked = report.issues.length;

    report.ready = Math.max(
      0,
      report.totalProducts - report.blocked
    );

    report.canMigrate =
      report.issues.length === 0 &&
      report.needsMigration > 0;

    return report;
  };

  /* =====================================================
     LEGACY BATCH ARCHIVE
  ===================================================== */

  function archiveLegacyBatches(product, converted) {
    if (!Array.isArray(product.batches) ||
        product.batches.length === 0) {
      return;
    }

    const existing = Array.isArray(converted.legacyBatchesArchive)
      ? converted.legacyBatchesArchive
      : [];

    /*
     * Archive-এর মধ্যে পুরোনো Batch-এর সম্পূর্ণ কপি থাকবে।
     * এটি সক্রিয় Stock Batch হিসেবে গণ্য হবে না।
     */
    converted.legacyBatchesArchive =
      existing.concat(clone(product.batches));

    /*
     * সক্রিয় legacy batches সরানো হচ্ছে,
     * কারণ এগুলো ইতিমধ্যে Store Batch-এ স্থানান্তরিত।
     */
    delete converted.batches;
  }

  /* =====================================================
     LEGACY CONVERSION
  ===================================================== */

  function convertLegacyProduct(product) {
    if (hasCompleteStructure(product)) {
      const convertedReady = clone(product);

      STORES.forEach(function (store) {
        const data = convertedReady.storeStocks[store];

        if (!Array.isArray(data.stockHistory)) {
          data.stockHistory = clone(data.history || []);
        }

        data.history = data.stockHistory;
      });

      /*
       * কোনো migrated product-এ পুরোনো batches
       * থাকলে সেগুলো Archive-এ রাখা হবে।
       */
      archiveLegacyBatches(product, convertedReady);

      return convertedReady;
    }

    if (product.storeStocks) {
      throw new Error(
        "আংশিক Store Structure Migration করা যাবে না।"
      );
    }

    const stockInfo = getLegacyStockInfo(product);
    const qty = stockInfo.value;

    const legacyBatches = Array.isArray(product.batches)
      ? product.batches
      : [];

    const mainBatches = [];

    if (legacyBatches.length) {
      const total = legacyBatchTotal(legacyBatches);

      if (
        stockInfo.exists &&
        Math.abs(total - qty) > EPSILON
      ) {
        throw new Error(
          "Legacy Batch Qty ও Product Stock মেলে না।"
        );
      }

      legacyBatches.forEach(function (oldBatch) {
        validateLegacyBatch(oldBatch);

        const batch = clone(oldBatch);
        const id = batchId(batch);

        if (!id) {
          if (hasTransferMarkers(batch)) {
            throw new Error(
              "Transfer Batch ID নেই; অনুমান করা যাবে না।"
            );
          }

          throw new Error(
            "Legacy Batch ID নেই; Migration বন্ধ।"
          );
        }

        if (!hasTransferMarkers(batch)) {
          if (
            batch.originalBatchId &&
            String(batch.originalBatchId) !== id
          ) {
            throw new Error(
              "Legacy Original Batch ID-তে অমিল।"
            );
          }

          batch.originalBatchId = id;
          batch.lineageStatus = "verified";

        } else {
          /*
           * Transfer lineage অনুমান বা পূরণ করা হবে না।
           * পুরোনো তথ্য unresolved অবস্থায় থাকবে।
           */
          batch.lineageStatus = "legacy-unresolved";
        }

        const batchQty = getQty(batch);
        const cost = getCost(batch);

        setQty(batch, batchQty);

        batch.cost = cost;
        batch.purchasePrice = cost;

        mainBatches.push(batch);
      });

    } else if (qty > 0) {
      const rawCost =
        product.purchasePrice !== undefined
          ? product.purchasePrice
          : product.purchasePricePerUnit;

      const cost = number(rawCost);

      if (!Number.isFinite(cost) || cost < 0) {
        throw new Error(
          "Opening Stock-এর Cost যাচাই করা যায়নি।"
        );
      }

      const id = makeId("OPENING");

      mainBatches.push({
        batchId: id,
        originalBatchId: id,

        transferBatchId: "",
        transferId: "",
        sourceBatchId: "",

        qty: qty,
        remainingQty: qty,
        quantity: qty,

        cost: cost,
        purchasePrice: cost,

        date: "",
        supplier: "আগের স্টক - সরবরাহকারী অজানা",
        purchaseId: "",

        source: "opening",
        legacyOpeningStock: true,
        lineageStatus: "verified",
        createdAt: nowISO()
      });
    }

    const converted = clone(product);

    converted.storeStocks = {
      main: {
        batches: mainBatches,
        stockHistory: [{
          type: "MIGRATION",
          reason: "LEGACY_DATA_CONVERSION",
          date: nowISO()
        }],
        history: []
      },

      reserved: {
        batches: [],
        stockHistory: [],
        history: []
      }
    };

    converted.storeStocks.main.history =
      converted.storeStocks.main.stockHistory;

    converted.storeStocks.reserved.history =
      converted.storeStocks.reserved.stockHistory;

    /*
     * পুরোনো Batch-এর তথ্য Archive-এ রেখে
     * সক্রিয় product.batches সরানো হচ্ছে।
     */
    archiveLegacyBatches(product, converted);

    return converted;
  }

  /* =====================================================
     MIGRATION WITH BACKUP
  ===================================================== */

  CORE.migrateWithBackup = function () {
    const originalRaw = localStorage.getItem(PRODUCT_KEY);

    if (originalRaw === null) {
      throw new Error("Products ডেটা নেই।");
    }

    const report = CORE.previewMigration();

    if (
      report.issues.length > 0 ||
      report.blocked > 0
    ) {
      throw new Error(
        "Migration বন্ধ। " +
        report.issues.length +
        "টি সমস্যা রয়েছে। আগে সমাধান করুন।"
      );
    }

    if (!report.needsMigration) {
      return {
        success: true,
        migrated: 0,
        totalProducts: report.totalProducts,
        unresolvedLineage: report.unresolvedLineage,
        message: "Migration প্রয়োজন নেই।"
      };
    }

    const backup = CORE.createBackup();

    if (!backup.success || !backup.verified) {
      throw new Error(
        "Verified Backup ছাড়া Migration করা যাবে না।"
      );
    }

    if (localStorage.getItem(PRODUCT_KEY) !== originalRaw) {
      throw new Error(
        "Backup-এর সময় মূল ডেটা পরিবর্তিত হয়েছে। Migration বন্ধ।"
      );
    }

    const products = JSON.parse(originalRaw);

    const converted = products.map(
      convertLegacyProduct
    );

    assertUniqueProductIds(converted);
    assertUniqueBatchIds(converted);

    converted.forEach(function (product) {
      const integrity = CORE.validateStoreIntegrity(product);

      if (!integrity.valid) {
        throw new Error(
          "Migration-এর পর Integrity ব্যর্থ: " +
          integrity.issues[0].reason
        );
      }
    });

    try {
      const newRaw = JSON.stringify(converted);

      localStorage.setItem(PRODUCT_KEY, newRaw);

      if (localStorage.getItem(PRODUCT_KEY) !== newRaw) {
        throw new Error(
          "Migration Save Verification ব্যর্থ।"
        );
      }

      const saved = JSON.parse(
        localStorage.getItem(PRODUCT_KEY)
      );

      if (
        !Array.isArray(saved) ||
        saved.length !== converted.length
      ) {
        throw new Error(
          "Migration Final Verification ব্যর্থ।"
        );
      }

      assertUniqueProductIds(saved);
      assertUniqueBatchIds(saved);

      let unresolved = 0;

      saved.forEach(function (product) {
        unresolved += countUnresolvedLineage(product);
      });

      return {
        success: true,
        migrated: report.needsMigration,
        totalProducts: saved.length,
        backupVerified: true,
        verified: true,
        unresolvedLineage: unresolved
      };

    } catch (error) {
      try {
        restoreRaw(PRODUCT_KEY, originalRaw);

      } catch (rollbackError) {
        throw new Error(
          "Migration ব্যর্থ এবং Original Data Rollback যাচাই হয়নি: " +
          rollbackError.message
        );
      }

      throw new Error(
        "Migration বাতিল। Original Data পুনরুদ্ধার হয়েছে। " +
        error.message
      );
    }
  };

  /* =====================================================
     EXPORT
  ===================================================== */

  window.CMStockCore = CORE;

})(window);
