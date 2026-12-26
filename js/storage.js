/* CASH MANAGER - STORAGE SYSTEM
   Safe Legacy Product Migration
*/

// ================================
// STORE ELEMENTS
// ================================

const mainPanel = document.getElementById("mainStorePanel");
const reservedPanel = document.getElementById("reservedStorePanel");
const transferPanel = document.getElementById("transferPanel");

const CM_PAGE_SIZE = 50;

let CMStorePages = {
  main: 1,
  reserved: 1
};

// ================================
// SAFE LEGACY MIGRATION
// ================================

function CMMigrateOldProducts() {
  const KEY = "cm_products";
  const BACKUP_KEY = "cm_products_backup_before_store_migration";

  try {
    const raw = localStorage.getItem(KEY);

    if (!raw) return;

    const products = JSON.parse(raw);

    if (!Array.isArray(products)) {
      console.error("Invalid product data.");
      return;
    }

    // যেসব পণ্যের স্টোর নির্ধারিত নেই
    const oldProducts = products.filter(product =>
      product &&
      typeof product === "object" &&
      !product.storeLocation
    );

    if (oldProducts.length === 0) return;

    // আগের ব্যাকআপ থাকলে সেটি কখনো overwrite হবে না
    if (!localStorage.getItem(BACKUP_KEY)) {
      localStorage.setItem(BACKUP_KEY, raw);
    }

    // শুধু storeLocation যোগ হবে
    const updatedProducts = products.map(product => {
      if (
        product &&
        typeof product === "object" &&
        !product.storeLocation
      ) {
        return {
          ...product,
          storeLocation: "main"
        };
      }

      return product;
    });

    localStorage.setItem(
      KEY,
      JSON.stringify(updatedProducts)
    );

    console.log(
      oldProducts.length + " পুরোনো পণ্য মেইন স্টোরে যুক্ত হয়েছে।"
    );

  } catch (error) {
    console.error("Migration Error:", error);
    alert("পণ্য স্থানান্তরে সমস্যা হয়েছে। পুরোনো তথ্য পরিবর্তন করা হয়নি।");
  }
}

// ================================
// STORE NAME
// ================================

function CMStoreName(type) {
  return type === "main" ? "মেইন স্টোর" : "সংরক্ষিত স্টোর";
}

// ================================
// GET PRODUCTS
// ================================

function CMGetStorageProducts() {
  try {
    const products = JSON.parse(
      localStorage.getItem("cm_products") || "[]"
    );

    return Array.isArray(products) ? products : [];

  } catch (error) {
    console.error("Storage Read Error:", error);
    return [];
  }
}

// ================================
// PRODUCT QUANTITY
// ================================

function CMGetProductQuantity(product) {
  if (Array.isArray(product.batches)) {
    return product.batches.reduce(
      (total, batch) =>
        total + (Number(batch.qty) || 0),
      0
    );
  }

  if (product.stockQty !== undefined) {
    return Number(product.stockQty) || 0;
  }

  if (product.quantity !== undefined) {
    return Number(product.quantity) || 0;
  }

  return null;
}

// ================================
// MONEY FORMAT
// ================================

function CMFormatMoney(value) {
  if (value === undefined || value === null || value === "") {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return "৳" + number.toLocaleString("en-IN");
}

// ================================
// TABLE CELL
// ================================

function CMCreateCell(value) {
  const td = document.createElement("td");
  td.textContent = value ?? "—";
  return td;
}

// ================================
// RENDER STORE
// ================================

function CMRenderStore(type) {
  const targetId =
    type === "main"
      ? "mainStoreProducts"
      : "reservedStoreProducts";

  const container = document.getElementById(targetId);

  if (!container) return;

  const products = CMGetStorageProducts();

  let filteredProducts = products.filter(product =>
    product && product.storeLocation === type
  );

  const searchId =
    type === "main"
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
    "সাইজ",
    "পরিমাণ",
    "কোম্পানির নাম",
    "ক্রয় মূল্য",
    "বিক্রয় মূল্য",
    "মোট ক্রয় মূল্য",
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

  if (pageProducts.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = headers.length;
    cell.textContent = searchText
      ? "কোনো পণ্য পাওয়া যায়নি।"
      : "এই স্টোরে এখনো কোনো পণ্য নিবন্ধিত হয়নি।";

    row.appendChild(cell);
    tbody.appendChild(row);

  } else {
    pageProducts.forEach((product, index) => {
      const row = document.createElement("tr");

      const serial = startIndex + index + 1;
      const quantity = CMGetProductQuantity(product);

      const purchasePrice = Number(product.purchasePrice);

      const totalCost =
        quantity !== null &&
        Number.isFinite(purchasePrice) &&
        product.purchasePrice !== ""
          ? CMFormatMoney(quantity * purchasePrice)
          : "—";

      const quantityText =
        quantity === null
          ? "স্টক যোগ হয়নি"
          : quantity.toLocaleString("en-IN") +
            " " + (product.unit || "");

      const values = [
        serial,
        product.name || "—",
        product.weight || "—",
        quantityText,
        product.company || "—",
        CMFormatMoney(product.purchasePrice),
        CMFormatMoney(product.salePrice),
        totalCost,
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

// ================================
// CLOSE PANELS
// ================================

function CMClosePanels() {
  if (mainPanel) mainPanel.hidden = true;
  if (reservedPanel) reservedPanel.hidden = true;
  if (transferPanel) transferPanel.hidden = true;
}

// ================================
// OPEN STORE
// ================================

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

// ================================
// TRANSFER PRODUCT LIST
// ================================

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
    product => product && product.storeLocation === from
  );

  products.forEach(product => {
    const option = document.createElement("option");

    option.value = product.productId;
    option.textContent =
      (product.name || "নাম নেই") +
      " (" + (product.productId || "ID নেই") + ")";

    select.appendChild(option);
  });
}

// ================================
// OPEN TRANSFER
// ================================

function CMOpenTransfer() {
  CMClosePanels();

  if (!transferPanel) return;

  transferPanel.hidden = false;

  const preview = document.getElementById("transferPreview");

  if (preview) preview.textContent = "";

  CMRefreshTransferProducts();
}

// ================================
// TRANSFER DRAFT
// ================================

function CMPrepareTransfer() {
  const from = document.getElementById("transferFrom").value;
  const to = document.getElementById("transferTo").value;
  const productId = document.getElementById("transferProduct").value;
  const qty = Number(document.getElementById("transferQty").value);

  const preview = document.getElementById("transferPreview");

  preview.replaceChildren();

  if (from === to) {
    preview.textContent = "একই স্টোরে হস্তান্তর করা যাবে না।";
    return;
  }

  if (!productId) {
    preview.textContent = "আগে একটি পণ্য নির্বাচন করুন।";
    return;
  }

  if (!Number.isInteger(qty) || qty <= 0) {
    preview.textContent = "সঠিক পণ্যের পরিমাণ লিখুন।";
    return;
  }

  const product = CMGetStorageProducts().find(
    item =>
      item.productId === productId &&
      item.storeLocation === from
  );

  if (!product) {
    preview.textContent = "নির্বাচিত স্টোরে পণ্যটি পাওয়া যায়নি।";
    return;
  }

  const voucher = document.createElement("div");
  voucher.className = "transfer-voucher";

  const title = document.createElement("h3");
  title.textContent = "হস্তান্তরের খসড়া ভাউচার";

  const details = document.createElement("p");
  details.textContent =
    "পণ্য: " + product.name +
    "\nযেখান থেকে: " + CMStoreName(from) +
    "\nযেখানে: " + CMStoreName(to) +
    "\nপরিমাণ: " + qty + " " + (product.unit || "");

  const warning = document.createElement("p");
  warning.textContent =
    "এটি শুধু পরীক্ষামূলক খসড়া। এখনো কোনো স্টক পরিবর্তন হয়নি।";

  voucher.append(title, details, warning);
  preview.appendChild(voucher);
}

// ================================
// TRANSFER EVENT
// ================================

const transferFromElement = document.getElementById("transferFrom");

if (transferFromElement) {
  transferFromElement.addEventListener(
    "change",
    CMRefreshTransferProducts
  );
}

// ================================
// INITIALIZE
// ================================

// প্রথমে পুরোনো পণ্য মেইন স্টোরে যুক্ত হবে
CMMigrateOldProducts();

// তারপর প্যানেল বন্ধ হবে
CMClosePanels();
