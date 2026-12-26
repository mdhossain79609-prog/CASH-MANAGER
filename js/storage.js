
/* =========================================
   CASH MANAGER - TWO STORE SYSTEM
   Safe Migration + FIFO Transfer
========================================= */

"use strict";

const CM_PRODUCT_KEY = "cm_products";
const CM_BACKUP_KEY = "cm_products_backup_before_store_migration";
const CM_TRANSFER_KEY = "cm_transfers";

const mainPanel = document.getElementById("mainStorePanel");
const reservedPanel = document.getElementById("reservedStorePanel");
const transferPanel = document.getElementById("transferPanel");

const CM_PAGE_SIZE = 50;

let CMStorePages = {
  main: 1,
  reserved: 1
};

let CMTransferDraft = null;

/* =========================================
   BASIC HELPERS
========================================= */

function CMReadArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch (error) {
    console.error("Read Error:", key, error);
    return [];
  }
}

function CMSaveArray(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("Save Error:", key, error);
    alert("ডিভাইসের স্টোরেজে তথ্য সংরক্ষণ করা যায়নি।");
    return false;
  }
}

function CMMakeId(prefix) {
  return prefix + "-" + Date.now() + "-" +
    Math.random().toString(36).slice(2, 8);
}

function CMNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function CMStoreName(type) {
  return type === "main" ? "মেইন স্টোর" : "সংরক্ষিত স্টোর";
}

/* =========================================
   BACKUP
========================================= */

function CMCreateBackup() {
  const raw = localStorage.getItem(CM_PRODUCT_KEY);

  if (!raw) return true;

  if (!localStorage.getItem(CM_BACKUP_KEY)) {
    try {
      localStorage.setItem(CM_BACKUP_KEY, raw);
    } catch (error) {
      alert("পুরোনো পণ্যের ব্যাকআপ তৈরি করা যায়নি।");
      console.error(error);
      return false;
    }
  }

  return true;
}

/* =========================================
   BATCH CONVERSION
========================================= */

function CMConvertOldBatch(batch) {
  const quantity =
    batch.qty !== undefined
      ? CMNumber(batch.qty)
      : batch.remaining !== undefined
        ? CMNumber(batch.remaining)
        : batch.quantity !== undefined
          ? CMNumber(batch.quantity)
          : 0;

  const cost =
    batch.cost !== undefined
      ? CMNumber(batch.cost)
      : CMNumber(batch.purchasePrice);

  return {
    ...batch,

    batchId: batch.batchId || CMMakeId("BATCH"),

    qty: Math.max(0, quantity),
    cost: Math.max(0, cost),

    date: batch.date || "",
    supplier: batch.supplier || "",

    purchaseId: batch.purchaseId || "",
    createdAt: batch.createdAt || ""
  };
}

/* =========================================
   SAFE STORE MIGRATION
========================================= */

function CMMigrateStoreData() {
  const products = CMReadArray(CM_PRODUCT_KEY);

  if (!products.length) return true;

  if (!CMCreateBackup()) return false;

  let changed = false;

  for (const product of products) {
    if (!product || typeof product !== "object") continue;

    /*
      আগে থেকেই নতুন কাঠামো থাকলে
      সেটি আবার মাইগ্রেট হবে না।
    */

    if (
      product.storeStocks &&
      product.storeStocks.main &&
      product.storeStocks.reserved
    ) {
      continue;
    }

    const location =
      product.storeLocation === "reserved"
        ? "reserved"
        : "main";

    const oldBatches = Array.isArray(product.batches)
      ? product.batches
      : [];

    const convertedBatches = oldBatches
      .map(CMConvertOldBatch)
      .filter(batch => batch.qty > 0);

    const possibleFields = [
      "currentStock",
      "openingStock",
      "stockQty",
      "stock",
      "quantity"
    ];

    let oldQty = 0;

    if (!oldBatches.length) {
      for (const key of possibleFields) {
        const value = product[key];

        if (
          value !== undefined &&
          value !== null &&
          value !== "" &&
          Number.isFinite(Number(value)) &&
          Number(value) > 0
        ) {
          oldQty = Number(value);
          break;
        }
      }
    }

    if (oldQty > 0) {
      convertedBatches.push({
        batchId: CMMakeId("OPENING"),
        qty: oldQty,
        cost: Math.max(0, CMNumber(product.purchasePrice)),
        date: new Date().toISOString().slice(0, 10),
        supplier: "আগের স্টক",
        opening: true,
        createdAt: new Date().toISOString()
      });
    }

    const oldHistory = Array.isArray(product.stockHistory)
      ? product.stockHistory
      : [];

    product.storeStocks = {
      main: {
        batches: location === "main" ? convertedBatches : [],
        stockHistory: location === "main" ? [...oldHistory] : []
      },

      reserved: {
        batches: location === "reserved" ? convertedBatches : [],
        stockHistory: location === "reserved" ? [...oldHistory] : []
      }
    };

    product.storeMigrationVersion = 1;
    product.storeMigrationDate = new Date().toISOString();

    changed = true;
  }

  if (changed) {
    return CMSaveArray(CM_PRODUCT_KEY, products);
  }

  return true;
}

/* =========================================
   PRODUCT DATA
========================================= */

function CMGetStorageProducts() {
  return CMReadArray(CM_PRODUCT_KEY);
}

function CMGetStoreData(product, type) {
  if (!product.storeStocks) {
    return { batches: [], stockHistory: [] };
  }

  if (!product.storeStocks[type]) {
    product.storeStocks[type] = {
      batches: [],
      stockHistory: []
    };
  }

  const store = product.storeStocks[type];

  if (!Array.isArray(store.batches)) store.batches = [];
  if (!Array.isArray(store.stockHistory)) {
    store.stockHistory = [];
  }

  return store;
}

function CMGetProductQuantity(product, type) {
  const store = CMGetStoreData(product, type);

  return store.batches.reduce(
    (total, batch) =>
      total + Math.max(0, CMNumber(batch.qty)),
    0
  );
}

function CMGetAverageCost(product, type) {
  const store = CMGetStoreData(product, type);

  const validBatches = store.batches.filter(
    batch => CMNumber(batch.qty) > 0
  );

  const quantity = validBatches.reduce(
    (sum, batch) => sum + CMNumber(batch.qty),
    0
  );

  if (!quantity) return 0;

  const totalCost = validBatches.reduce(
    (sum, batch) =>
      sum + CMNumber(batch.qty) * CMNumber(batch.cost),
    0
  );

  return totalCost / quantity;
}

/* =========================================
   MONEY FORMAT
========================================= */

function CMFormatMoney(value) {
  if (value === undefined || value === null || value === "") {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return "৳" + number.toLocaleString("en-IN");
}

function CMCreateCell(value) {
  const td = document.createElement("td");
  td.textContent = value ?? "—";
  return td;
}

/* =========================================
   RENDER STORE
========================================= */

function CMRenderStore(type) {
  const targetId = type === "main"
    ? "mainStoreProducts"
    : "reservedStoreProducts";

  const container = document.getElementById(targetId);

  if (!container) return;

  const products = CMGetStorageProducts();

  let filteredProducts = products.filter(product => {
    if (!product || !product.storeStocks) return false;

    return CMGetProductQuantity(product, type) > 0;
  });

  const searchId = type === "main"
    ? "mainStoreSearch"
    : "reservedStoreSearch";

  const searchInput = document.getElementById(searchId);

  const searchText = searchInput
    ? searchInput.value.trim().toLowerCase()
    : "";

  if (searchText) {
    filteredProducts = filteredProducts.filter(product => {
      const searchable = [
        product.productId,
        product.name,
        product.category,
        product.weight,
        product.company,
        product.brand,
        product.barcode,
        product.shopSerial,
        product.companyCode
      ].join(" ").toLowerCase();

      return searchable.includes(searchText);
    });
  }

  const totalProducts = filteredProducts.length;

  const totalPages = Math.max(
    1,
    Math.ceil(totalProducts / CM_PAGE_SIZE)
  );

  CMStorePages[type] = Math.min(
    CMStorePages[type],
    totalPages
  );

  const currentPage = CMStorePages[type];
  const startIndex = (currentPage - 1) * CM_PAGE_SIZE;

  const pageProducts = filteredProducts.slice(
    startIndex,
    startIndex + CM_PAGE_SIZE
  );

  container.replaceChildren();

  const count = document.createElement("p");
  count.className = "storage-count";
  count.textContent =
    "মোট পণ্য: " + totalProducts +
    " টি | পৃষ্ঠা: " + currentPage +
    " / " + totalPages;

  container.appendChild(count);

  const wrapper = document.createElement("div");
  wrapper.className = "storage-table-wrapper";

  const table = document.createElement("table");
  table.className = "storage-table";

  const headers = [
    "ক্রমিক",
    "পণ্যের নাম",
    "Product ID",
    "সাইজ",
    "পরিমাণ",
    "কোম্পানি",
    "গড় ক্রয়মূল্য",
    "মোট ক্রয়মূল্য",
    "বিক্রয় মূল্য",
    "মন্তব্য"
  ];

  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");

  headers.forEach(header => {
    const th = document.createElement("th");
    th.textContent = header;
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  if (!pageProducts.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = headers.length;
    cell.textContent = searchText
      ? "কোনো পণ্য পাওয়া যায়নি।"
      : "এই স্টোরে এখনো কোনো স্টক নেই।";

    row.appendChild(cell);
    tbody.appendChild(row);

  } else {
    pageProducts.forEach((product, index) => {
      const row = document.createElement("tr");

      const quantity = CMGetProductQuantity(product, type);
      const averageCost = CMGetAverageCost(product, type);

      const values = [
        startIndex + index + 1,
        product.name || "—",
        product.productId || "—",
        product.weight || "—",
        quantity + " " + (product.unit || ""),
        product.company || "—",
        CMFormatMoney(averageCost),
        CMFormatMoney(quantity * averageCost),
        CMFormatMoney(product.salePrice),
        product.description || "—"
      ];

      values.forEach(value => {
        row.appendChild(CMCreateCell(String(value)));
      });

      tbody.appendChild(row);
    });
  }

  table.appendChild(tbody);
  wrapper.appendChild(table);
  container.appendChild(wrapper);

  const pagination = document.createElement("div");
  pagination.className = "storage-pagination";

  const previous = document.createElement("button");
  previous.textContent = "আগের পৃষ্ঠা";
  previous.disabled = currentPage <= 1;

  previous.addEventListener("click", () => {
    CMStorePages[type]--;
    CMRenderStore(type);
  });

  const next = document.createElement("button");
  next.textContent = "পরের পৃষ্ঠা";
  next.disabled = currentPage >= totalPages;

  next.addEventListener("click", () => {
    CMStorePages[type]++;
    CMRenderStore(type);
  });

  const pageInfo = document.createElement("span");
  pageInfo.textContent = currentPage + " / " + totalPages;

  pagination.append(previous, pageInfo, next);
  container.appendChild(pagination);
}

/* =========================================
   PANELS
========================================= */

function CMClosePanels() {
  if (mainPanel) mainPanel.hidden = true;
  if (reservedPanel) reservedPanel.hidden = true;
  if (transferPanel) transferPanel.hidden = true;

  CMTransferDraft = null;
}

function CMOpenStore(type) {
  CMClosePanels();

  if (type === "main" && mainPanel) {
    mainPanel.hidden = false;
    CMStorePages.main = 1;
    CMRenderStore("main");
  }

  if (type === "reserved" && reservedPanel) {
    reservedPanel.hidden = false;
    CMStorePages.reserved = 1;
    CMRenderStore("reserved");
  }
}

/* =========================================
   TRANSFER PRODUCT LIST
========================================= */

function CMRefreshTransferProducts() {
  const fromElement = document.getElementById("transferFrom");
  const select = document.getElementById("transferProduct");

  if (!fromElement || !select) return;

  const from = fromElement.value;

  select.replaceChildren();

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = "পণ্য নির্বাচন করুন";
  select.appendChild(defaultOption);

  const products = CMGetStorageProducts().filter(
    product =>
      product &&
      product.storeStocks &&
      CMGetProductQuantity(product, from) > 0
  );

  products.forEach(product => {
    const option = document.createElement("option");

    option.value = product.productId;
    option.textContent =
      (product.name || "নাম নেই") +
      " — স্টক: " +
      CMGetProductQuantity(product, from);

    select.appendChild(option);
  });
}

/* =========================================
   OPEN TRANSFER
========================================= */

function CMOpenTransfer() {
  CMClosePanels();

  if (!transferPanel) return;

  transferPanel.hidden = false;

  const preview = document.getElementById("transferPreview");

  if (preview) preview.replaceChildren();

  CMTransferDraft = null;
  CMRefreshTransferProducts();
}

/* =========================================
   TRANSFER DRAFT
========================================= */

function CMPrepareTransfer() {
  const from = document.getElementById("transferFrom")?.value;
  const to = document.getElementById("transferTo")?.value;
  const productId = document.getElementById("transferProduct")?.value;
  const qty = Number(document.getElementById("transferQty")?.value);

  const preview = document.getElementById("transferPreview");

  if (!preview) return;

  preview.replaceChildren();
  CMTransferDraft = null;

  if (!["main", "reserved"].includes(from) ||
      !["main", "reserved"].includes(to)) {
    preview.textContent = "স্টোর নির্বাচন সঠিক নয়।";
    return;
  }

  if (from === to) {
    preview.textContent = "একই স্টোরে হস্তান্তর করা যাবে না।";
    return;
  }

  if (!productId) {
    preview.textContent = "আগে একটি পণ্য নির্বাচন করুন।";
    return;
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    preview.textContent = "সঠিক পরিমাণ লিখুন।";
    return;
  }

  const products = CMGetStorageProducts();

  const product = products.find(
    item => String(item.productId) === String(productId)
  );

  if (!product || !product.storeStocks) {
    preview.textContent = "পণ্যটি পাওয়া যায়নি।";
    return;
  }

  const source = CMGetStoreData(product, from);
  const available = CMGetProductQuantity(product, from);

  if (qty > available) {
    preview.textContent =
      "পর্যাপ্ত স্টক নেই। বর্তমান স্টক: " + available;
    return;
  }

  const allocations = [];
  let remaining = qty;

  const batches = source.batches
    .filter(batch => CMNumber(batch.qty) > 0)
    .slice()
    .sort((a, b) =>
      String(a.date || "").localeCompare(String(b.date || ""))
    );

  for (const batch of batches) {
    if (remaining <= 0) break;

    const take = Math.min(CMNumber(batch.qty), remaining);

    allocations.push({
      batchId: batch.batchId,
      qty: take,
      cost: CMNumber(batch.cost),
      date: batch.date || "",
      supplier: batch.supplier || "",
      purchaseId: batch.purchaseId || ""
    });

    remaining -= take;
  }

  if (remaining > 0) {
    preview.textContent = "স্টক হিসাব মিলছে না।";
    return;
  }

  CMTransferDraft = {
    id: CMMakeId("TRF"),
    productId,
    from,
    to,
    qty,
    allocations,
    createdAt: new Date().toISOString()
  };

  const voucher = document.createElement("div");
  voucher.className = "transfer-voucher";

  const title = document.createElement("h3");
  title.textContent = "হস্তান্তরের খসড়া ভাউচার";

  const details = document.createElement("p");
  details.textContent =
    "ভাউচার: " + CMTransferDraft.id +
    "\nপণ্য: " + (product.name || "") +
    "\nযেখান থেকে: " + CMStoreName(from) +
    "\nযেখানে: " + CMStoreName(to) +
    "\nপরিমাণ: " + qty + " " + (product.unit || "") +
    "\nবর্তমান স্টক: " + available;

  const warning = document.createElement("p");
  warning.textContent =
    "নিশ্চিত করার আগে কোনো স্টক পরিবর্তন হবে না।";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.textContent = "হস্তান্তর নিশ্চিত করুন";

  confirmButton.addEventListener("click", () => {
    CMConfirmTransfer();
  });

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "খসড়া বাতিল";

  cancelButton.addEventListener("click", () => {
    CMTransferDraft = null;
    preview.replaceChildren();
  });

  voucher.append(
    title,
    details,
    warning,
    confirmButton,
    cancelButton
  );

  preview.appendChild(voucher);
}

/* =========================================
   CONFIRM TRANSFER
========================================= */

function CMConfirmTransfer() {
  if (!CMTransferDraft) {
    alert("কোনো সক্রিয় ট্রান্সফার ভাউচার নেই।");
    return;
  }

  const draft = CMTransferDraft;

  if (!confirm(
    "এই ট্রান্সফার নিশ্চিত করবেন?\n\n" +
    CMStoreName(draft.from) + " → " +
    CMStoreName(draft.to) +
    "\nপরিমাণ: " + draft.qty
  )) {
    return;
  }

  const products = CMGetStorageProducts();
  const transfers = CMReadArray(CM_TRANSFER_KEY);

  if (transfers.some(item => item.id === draft.id)) {
    alert("এই ভাউচার ইতিমধ্যে প্রক্রিয়া করা হয়েছে।");
    CMTransferDraft = null;
    return;
  }

  const product = products.find(
    item => String(item.productId) === String(draft.productId)
  );

  if (!product) {
    alert("পণ্যটি আর পাওয়া যাচ্ছে না।");
    return;
  }

  const source = CMGetStoreData(product, draft.from);
  const destination = CMGetStoreData(product, draft.to);

  const available = CMGetProductQuantity(product, draft.from);

  if (available < draft.qty) {
    alert("স্টক পরিবর্তিত হয়েছে। নতুন করে ভাউচার তৈরি করুন।");
    CMTransferDraft = null;
    return;
  }

  const oldProducts = JSON.stringify(products);
  const oldTransfers = JSON.stringify(transfers);

  try {
    for (const allocation of draft.allocations) {
      const batch = source.batches.find(
        item => String(item.batchId) === String(allocation.batchId)
      );

      if (!batch || CMNumber(batch.qty) < allocation.qty) {
        throw new Error("ব্যাচের স্টক পরিবর্তিত হয়েছে।");
      }
    }

    for (const allocation of draft.allocations) {
      const batch = source.batches.find(
        item => String(item.batchId) === String(allocation.batchId)
      );

      batch.qty = CMNumber(batch.qty) - allocation.qty;

      const newBatch = {
        batchId: CMMakeId("TRANSFER"),
        sourceBatchId: allocation.batchId,
        qty: allocation.qty,
        cost: allocation.cost,
        date: allocation.date,
        supplier: allocation.supplier,
        purchaseId: allocation.purchaseId,
        transferId: draft.id,
        createdAt: new Date().toISOString()
      };

      destination.batches.push(newBatch);
    }

    source.batches = source.batches.filter(
      batch => CMNumber(batch.qty) > 0
    );

    const transferDate = new Date().toISOString();

    source.stockHistory.push({
      type: "transfer_out",
      transferId: draft.id,
      qty: draft.qty,
      to: draft.to,
      date: transferDate,
      note: "স্টক অন্য স্টোরে পাঠানো হয়েছে"
    });

    destination.stockHistory.push({
      type: "transfer_in",
      transferId: draft.id,
      qty: draft.qty,
      from: draft.from,
      date: transferDate,
      note: "অন্য স্টোর থেকে স্টক গ্রহণ"
    });

    const record = {
      ...draft,
      status: "completed",
      completedAt: transferDate
    };

    transfers.unshift(record);

    /*
      দুইটি ডেটাসেটই সংরক্ষণ করতে হবে।
      দ্বিতীয় সংরক্ষণ ব্যর্থ হলে প্রথমটি rollback হবে।
    */

    if (!CMSaveArray(CM_PRODUCT_KEY, products)) {
      throw new Error("পণ্যের স্টক সংরক্ষণ হয়নি।");
    }

    if (!CMSaveArray(CM_TRANSFER_KEY, transfers)) {
      throw new Error("ট্রান্সফার রেকর্ড সংরক্ষণ হয়নি।");
    }

    CMTransferDraft = null;

    alert("হস্তান্তর সফলভাবে সম্পন্ন হয়েছে।");

    CMRefreshTransferProducts();
    CMRenderStore("main");
    CMRenderStore("reserved");

    const preview = document.getElementById("transferPreview");
    if (preview) preview.replaceChildren();

    document.getElementById("transferQty").value = "";

  } catch (error) {
    try {
      localStorage.setItem(CM_PRODUCT_KEY, oldProducts);
      localStorage.setItem(CM_TRANSFER_KEY, oldTransfers);
    } catch (restoreError) {
      console.error("Rollback Error:", restoreError);
    }

    alert("ট্রান্সফার সম্পন্ন হয়নি: " + error.message);
  }
}

/* =========================================
   EVENTS
========================================= */

const transferFromElement =
  document.getElementById("transferFrom");

if (transferFromElement) {
  transferFromElement.addEventListener(
    "change",
    () => {
      CMTransferDraft = null;

      const preview = document.getElementById("transferPreview");
      if (preview) preview.replaceChildren();

      CMRefreshTransferProducts();
    }
  );
}

const transferToElement =
  document.getElementById("transferTo");

if (transferToElement) {
  transferToElement.addEventListener("change", () => {
    CMTransferDraft = null;

    const preview = document.getElementById("transferPreview");
    if (preview) preview.replaceChildren();
  });
}

/* =========================================
   INITIALIZE
========================================= */

const migrationSuccess = CMMigrateStoreData();

CMClosePanels();

if (!migrationSuccess) {
  alert(
    "স্টোর মাইগ্রেশন সম্পন্ন হয়নি। " +
    "পুরোনো তথ্য সংরক্ষিত আছে।"
  );
}

console.log("CASH MANAGER Two Store System Loaded");
