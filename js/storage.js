
/* =====================================================
   CASH MANAGER - STORAGE MANAGEMENT
   Version: 1.0.0
   Main Store + Reserved Store
   Category Tables + Full Product Details
   FIFO Transfer + Safe Migration
===================================================== */

"use strict";

(function () {
  const CORE = window.CMStockCore;

  const PRODUCT_KEY = "cm_products";
  const PAGE_SIZE = 50;

  const mainPanel = document.getElementById("mainStorePanel");
  const reservedPanel = document.getElementById("reservedStorePanel");
  const transferPanel = document.getElementById("transferPanel");

  const mainOutput = document.getElementById("mainStoreProducts");
  const reservedOutput = document.getElementById("reservedStoreProducts");

  const transferFrom = document.getElementById("transferFrom");
  const transferTo = document.getElementById("transferTo");
  const transferProduct = document.getElementById("transferProduct");
  const transferQty = document.getElementById("transferQty");
  const transferPreview = document.getElementById("transferPreview");

  let currentPage = { main: 1, reserved: 1 };
  let pendingTransfer = null;

  /* =====================================================
     BASIC HELPERS
  ===================================================== */

  function $(id) {
    return document.getElementById(id);
  }

  function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function money(value) {
    return number(value).toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function getProducts() {
    return CORE.getProducts();
  }

  function saveProducts(products) {
    return CORE.saveProducts(products);
  }

  function getProductId(product) {
    return product.productId ||
      product.id ||
      product.productCode ||
      "আইডি নেই";
  }

  function getCategory(product) {
    return String(
      product.category ||
      product.productCategory ||
      product.categoryName ||
      "অন্যান্য"
    ).trim() || "অন্যান্য";
  }

  function getProductName(product) {
    return product.name ||
      product.productName ||
      product.title ||
      "নাম নেই";
  }

  function getStoreName(store) {
    return store === "main" ? "মেইন স্টোর" : "সংরক্ষিত স্টোর";
  }

  function getStock(product, store) {
    return CORE.getStock(product, store);
  }

  function getAverageCost(product, store) {
    return CORE.getAverageCost(product, store);
  }

  function getSalePrice(product) {
    return number(
      product.salePrice ??
      product.sellingPrice ??
      product.price
    );
  }

  function getPhoto(product) {
    return product.photo ||
      product.image ||
      product.imageUrl ||
      "";
  }

  function showMessage(container, message, type = "info") {
    if (!container) return;

    const color = type === "error"
      ? "#b42318"
      : type === "success"
        ? "#087443"
        : "#174ea6";

    container.innerHTML = `
      <div style="
        padding:12px;
        margin:10px 0;
        border-radius:8px;
        background:#f3f6fb;
        color:${color};
        overflow-wrap:anywhere;
      ">${escapeHTML(message)}</div>
    `;
  }

  function requireCore() {
    if (!CORE) {
      alert(
        "Stock Core লোড হয়নি। storage.html-এ " +
        "stock-core.js আগে যুক্ত করতে হবে।"
      );
      return false;
    }
    return true;
  }

  /* =====================================================
     PANEL MANAGEMENT
  ===================================================== */

  window.CMOpenStore = function (store) {
    if (!requireCore()) return;

    CMClosePanels();

    if (store === "main") {
      mainPanel.hidden = false;
      currentPage.main = 1;
      CMRenderStore("main");
    } else if (store === "reserved") {
      reservedPanel.hidden = false;
      currentPage.reserved = 1;
      CMRenderStore("reserved");
    }
  };

  window.CMOpenTransfer = function () {
    if (!requireCore()) return;

    CMClosePanels();
    transferPanel.hidden = false;

    pendingTransfer = null;
    transferPreview.innerHTML = "";

    updateTransferProducts();
  };

  window.CMClosePanels = function () {
    if (mainPanel) mainPanel.hidden = true;
    if (reservedPanel) reservedPanel.hidden = true;
    if (transferPanel) transferPanel.hidden = true;
  };

  /* =====================================================
     MIGRATION STATUS
  ===================================================== */

  function hasNewStructure(product) {
    return product.storeStocks &&
      product.storeStocks.main &&
      product.storeStocks.reserved &&
      Array.isArray(product.storeStocks.main.batches) &&
      Array.isArray(product.storeStocks.reserved.batches);
  }

  function getMigrationStatus(products) {
    const oldProducts = products.filter(p => !hasNewStructure(p));
    return {
      total: products.length,
      old: oldProducts.length,
      ready: products.length - oldProducts.length
    };
  }

  function renderMigrationNotice(container, products) {
    const status = getMigrationStatus(products);

    if (status.old === 0) return "";

    return `
      <section style="
        padding:14px;
        margin:12px 0;
        border:1px solid #d6a23a;
        border-radius:10px;
        background:#fff9e9;
      ">
        <h3>পুরোনো স্টোর ডেটা যাচাই প্রয়োজন</h3>
        <p>মোট পণ্য: ${status.total}</p>
        <p>নতুন স্টোর কাঠামোতে প্রস্তুত: ${status.ready}</p>
        <p>পুরোনো কাঠামোতে রয়েছে: ${status.old}</p>
        <button type="button" onclick="CMPreviewMigration()">
          মাইগ্রেশন যাচাই করুন
        </button>
        <div id="migrationReport"></div>
      </section>
    `;
  }

  window.CMPreviewMigration = function () {
    if (!requireCore()) return;

    const output = $("migrationReport");
    if (!output) return;

    try {
      const report = CORE.previewMigration();

      let html = `
        <h3>মাইগ্রেশন যাচাই প্রতিবেদন</h3>
        <p>মোট পণ্য: ${report.totalProducts}</p>
        <p>আগেই প্রস্তুত: ${report.alreadyMigrated}</p>
        <p>মাইগ্রেশন প্রয়োজন: ${report.needsMigration}</p>
        <p>পুরোনো ব্যাচ: ${report.oldBatchCount}</p>
        <p>পুরোনো ব্যাচের স্টক: ${money(report.oldStockQty)}</p>
        <p>প্রারম্ভিক স্টক: ${money(report.openingStockQty)}</p>
        <p>সমস্যা: ${report.issues.length}</p>
      `;

      if (report.issues.length) {
        html += "<h4>সমস্যার তালিকা</h4><ul>";

        report.issues.forEach(issue => {
          html += `<li>${escapeHTML(
            issue.productId || "পণ্য " + (issue.index + 1)
          )}: ${escapeHTML(issue.message)}</li>`;
        });

        html += "</ul>";
      } else if (report.needsMigration > 0) {
        html += `
          <p>প্রতিবেদনে কোনো সমস্যা পাওয়া যায়নি।</p>
          <button type="button" onclick="CMRunApprovedMigration()">
            ব্যাকআপসহ মাইগ্রেশন শুরু করুন
          </button>
        `;
      } else {
        html += "<p>মাইগ্রেশন প্রয়োজন নেই।</p>";
      }

      output.innerHTML = html;

    } catch (error) {
      showMessage(output, error.message, "error");
    }
  };

  window.CMRunApprovedMigration = function () {
    if (!requireCore()) return;

    const confirmed = confirm(
      "প্রথমে ব্যাকআপ তৈরি হবে। এরপর পুরোনো পণ্যের " +
      "স্টক নতুন স্টোর কাঠামোতে নেওয়া হবে। " +
      "আপনি কি প্রতিবেদন যাচাই করে অনুমোদন করছেন?"
    );

    if (!confirmed) return;

    try {
      const result = CORE.migrateWithBackup();

      alert(
        "মাইগ্রেশন সম্পন্ন।\n" +
        "মোট পণ্য: " + result.totalProducts +
        "\nমাইগ্রেশন করা হয়েছে: " + result.migratedProducts
      );

      CMRenderStore("main");

    } catch (error) {
      alert("মাইগ্রেশন বন্ধ: " + error.message);
    }
  };

  /* =====================================================
     STORE PRODUCT FILTER
  ===================================================== */

  function getStoreProducts(store) {
    const products = getProducts();

    return products.filter(product => {
      if (!hasNewStructure(product)) return false;

      const stock = getStock(product, store);
      const data = product.storeStocks[store];

      // শূন্য স্টক থাকলেও ব্যাচ বা ইতিহাস থাকলে দেখাবে।
      return stock > 0 ||
        data.batches.length > 0 ||
        data.stockHistory.length > 0;
    });
  }

  function getSearchText(product) {
    return [
      getProductName(product),
      getProductId(product),
      getCategory(product),
      product.company,
      product.companyName,
      product.brand,
      product.barcode,
      product.shopSerial,
      product.description
    ].join(" ").toLowerCase();
  }

  /* =====================================================
     CATEGORY TABLES
  ===================================================== */

  function renderProductRow(product, store) {
    const stock = getStock(product, store);
    const cost = getAverageCost(product, store);
    const salePrice = getSalePrice(product);
    const photo = getPhoto(product);
    const id = getProductId(product);

    const photoHTML = photo
      ? `<img src="${escapeHTML(photo)}"
          alt="পণ্যের ছবি"
          style="width:48px;height:48px;object-fit:contain;border-radius:6px">`
      : "ছবি নেই";

    return `
      <tr>
        <td>${photoHTML}</td>
        <td>${escapeHTML(getProductName(product))}</td>
        <td>${escapeHTML(id)}</td>
        <td>${escapeHTML(product.company || product.companyName || "—")}</td>
        <td>${escapeHTML(product.brand || "—")}</td>
        <td>${escapeHTML(
          product.weight || product.packSize || product.size || "—"
        )}</td>
        <td>${escapeHTML(product.unit || "—")}</td>
        <td>${money(cost)} টাকা</td>
        <td>${money(salePrice)} টাকা</td>
        <td><strong>${money(stock)}</strong></td>
        <td>
          <button type="button"
            onclick="CMShowProductDetails('${escapeHTML(id)}','${store}')">
            বিস্তারিত
          </button>
        </td>
      </tr>
    `;
  }

  function renderCategoryTable(category, products, store) {
    const rows = products.map(product =>
      renderProductRow(product, store)
    ).join("");

    return `
      <section class="category-storage-section"
        style="margin:18px 0;padding:12px;border:1px solid #ddd;border-radius:10px">

        <h3>${escapeHTML(category)}</h3>
        <p>পণ্য সংখ্যা: ${products.length}</p>

        <div style="overflow-x:auto">
          <table style="
            width:100%;
            min-width:1050px;
            border-collapse:collapse;
          ">
            <thead>
              <tr>
                <th>ছবি</th>
                <th>পণ্যের নাম</th>
                <th>Product ID</th>
                <th>কোম্পানি</th>
                <th>ব্র্যান্ড</th>
                <th>ওজন/প্যাক</th>
                <th>ইউনিট</th>
                <th>গড় ক্রয়মূল্য</th>
                <th>বিক্রয়মূল্য</th>
                <th>স্টক</th>
                <th>সম্পূর্ণ তথ্য</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  /* =====================================================
     PRODUCT DETAILS
  ===================================================== */

  window.CMShowProductDetails = function (productId, store) {
    if (!requireCore()) return;

    const products = getProducts();

    const product = products.find(p =>
      String(getProductId(p)) === String(productId)
    );

    if (!product) {
      alert("পণ্য পাওয়া যায়নি।");
      return;
    }

    const data = CORE.getStoreData(product, store);
    const batches = data.batches || [];
    const history = data.stockHistory || [];

    const details = [
      ["পণ্যের নাম", getProductName(product)],
      ["Product ID", getProductId(product)],
      ["ক্যাটাগরি", getCategory(product)],
      ["কোম্পানি", product.company || product.companyName],
      ["ব্র্যান্ড", product.brand],
      ["ওজন/প্যাক", product.weight || product.packSize || product.size],
      ["ইউনিট", product.unit],
      ["বারকোড", product.barcode],
      ["দোকানের সিরিয়াল", product.shopSerial],
      ["কোম্পানি কোড", product.companyCode],
      ["ক্রয়মূল্য", product.purchasePrice],
      ["বিক্রয়মূল্য", getSalePrice(product)],
      ["বিবরণ", product.description],
      ["নিবন্ধনের তারিখ", product.createdAt || product.registrationDate],
      ["বর্তমান স্টক", getStock(product, store)],
      ["গড় ক্রয়মূল্য", getAverageCost(product, store)]
    ];

    let html = `
      <section style="
        position:fixed;
        inset:0;
        z-index:9999;
        overflow:auto;
        background:#fff;
        padding:16px;
      ">
        <button type="button" onclick="CMCloseProductDetails()">
          ✕ বন্ধ করুন
        </button>

        <h2>পণ্যের সম্পূর্ণ তথ্য</h2>
        <h3>${escapeHTML(getProductName(product))}</h3>

        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
    `;

    details.forEach(([label, value]) => {
      html += `
        <tr>
          <th style="text-align:left;padding:8px;border:1px solid #ddd">
            ${escapeHTML(label)}
          </th>
          <td style="padding:8px;border:1px solid #ddd">
            ${escapeHTML(value ?? "—")}
          </td>
        </tr>
      `;
    });

    html += `
          </table>
        </div>

        <h3>ব্যাচভিত্তিক স্টক ও ক্রয় ইতিহাস</h3>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr>
                <th>ব্যাচ ID</th>
                <th>তারিখ</th>
                <th>অবশিষ্ট</th>
                <th>ক্রয়মূল্য</th>
                <th>সরবরাহকারী</th>
                <th>Purchase ID</th>
                <th>উৎস</th>
              </tr>
            </thead>
            <tbody>
    `;

    if (!batches.length) {
      html += `<tr><td colspan="7">কোনো ব্যাচ নেই</td></tr>`;
    }

    batches.forEach(batch => {
      html += `
        <tr>
          <td>${escapeHTML(batch.batchId)}</td>
          <td>${escapeHTML(batch.date)}</td>
          <td>${money(batch.qty)}</td>
          <td>${money(batch.cost)}</td>
          <td>${escapeHTML(batch.supplier)}</td>
          <td>${escapeHTML(batch.purchaseId)}</td>
          <td>${escapeHTML(batch.source)}</td>
        </tr>
      `;
    });

    html += `
            </tbody>
          </table>
        </div>

        <h3>স্টক পরিবর্তনের সম্পূর্ণ ইতিহাস</h3>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead>
              <tr>
                <th>তারিখ</th>
                <th>ধরন</th>
                <th>পরিমাণ</th>
                <th>নোট</th>
                <th>রেফারেন্স</th>
              </tr>
            </thead>
            <tbody>
    `;

    if (!history.length) {
      html += `<tr><td colspan="5">কোনো ইতিহাস নেই</td></tr>`;
    }

    history.slice().reverse().forEach(item => {
      html += `
        <tr>
          <td>${escapeHTML(item.date)}</td>
          <td>${escapeHTML(item.type)}</td>
          <td>${money(item.qty)}</td>
          <td>${escapeHTML(item.note)}</td>
          <td>${escapeHTML(
            item.transferId || item.purchaseId || item.batchId || ""
          )}</td>
        </tr>
      `;
    });

    html += `
            </tbody>
          </table>
        </div>
      </section>
    `;

    let modal = $("cmProductDetailsModal");

    if (!modal) {
      modal = document.createElement("div");
      modal.id = "cmProductDetailsModal";
      document.body.appendChild(modal);
    }

    modal.innerHTML = html;
  };

  window.CMCloseProductDetails = function () {
    const modal = $("cmProductDetailsModal");
    if (modal) modal.remove();
  };

  /* =====================================================
     RENDER STORE
  ===================================================== */

  window.CMRenderStore = function (store) {
    if (!requireCore()) return;

    const container = store === "main"
      ? mainOutput
      : reservedOutput;

    const searchInput = store === "main"
      ? $("mainStoreSearch")
      : $("reservedStoreSearch");

    if (!container) return;

    let products = getStoreProducts(store);

    const allProducts = getProducts();
    const migrationNotice = renderMigrationNotice(
      container,
      allProducts
    );

    const query = String(searchInput?.value || "")
      .trim()
      .toLowerCase();

    if (query) {
      products = products.filter(product =>
        getSearchText(product).includes(query)
      );
    }

    if (store === "reserved") {
      const start = (currentPage.reserved - 1) * PAGE_SIZE;
      const pageProducts = products.slice(start, start + PAGE_SIZE);

      let html = migrationNotice;

      html += `
        <p>মোট পণ্য: ${products.length}</p>
        <div style="overflow-x:auto">
          <table style="width:100%;min-width:650px;border-collapse:collapse">
            <thead>
              <tr>
                <th>পণ্যের নাম</th>
                <th>ক্যাটাগরি</th>
                <th>Product ID</th>
                <th>বর্তমান পরিমাণ</th>
                <th>বিস্তারিত</th>
              </tr>
            </thead>
            <tbody>
      `;

      pageProducts.forEach(product => {
        html += `
          <tr>
            <td>${escapeHTML(getProductName(product))}</td>
            <td>${escapeHTML(getCategory(product))}</td>
            <td>${escapeHTML(getProductId(product))}</td>
            <td>${money(getStock(product, "reserved"))}</td>
            <td>
              <button type="button"
                onclick="CMShowProductDetails('${escapeHTML(getProductId(product))}','reserved')">
                বিস্তারিত
              </button>
            </td>
          </tr>
        `;
      });

      if (!pageProducts.length) {
        html += `<tr><td colspan="5">কোনো পণ্য পাওয়া যায়নি।</td></tr>`;
      }

      html += `
            </tbody>
          </table>
        </div>
        <p>পৃষ্ঠা ${currentPage.reserved} / ${
          Math.max(1, Math.ceil(products.length / PAGE_SIZE))
        }</p>
        <button type="button" onclick="CMChangePage('reserved',-1)">আগের পৃষ্ঠা</button>
        <button type="button" onclick="CMChangePage('reserved',1)">পরের পৃষ্ঠা</button>
      `;

      container.innerHTML = html;
      return;
    }

    // Main store: category-wise tables.
    const categories = {};

    products.forEach(product => {
      const category = getCategory(product);

      if (!categories[category]) categories[category] = [];
      categories[category].push(product);
    });

    const categoryNames = Object.keys(categories).sort(
      (a, b) => a.localeCompare(b, "bn")
    );

    let html = migrationNotice;
    html += `<p>মেইন স্টোরে মোট পণ্য: ${products.length}</p>`;

    if (!categoryNames.length) {
      html += "<p>মেইন স্টোরে কোনো পণ্য পাওয়া যায়নি।</p>";
    }

    categoryNames.forEach(category => {
      html += renderCategoryTable(
        category,
        categories[category],
        "main"
      );
    });

    container.innerHTML = html;
  };

  window.CMChangePage = function (store, direction) {
    const filtered = getStoreProducts(store);
    const searchInput = store === "main"
      ? $("mainStoreSearch")
      : $("reservedStoreSearch");

    const query = String(searchInput?.value || "")
      .trim()
      .toLowerCase();

    const products = filtered.filter(product =>
      !query || getSearchText(product).includes(query)
    );

    const maxPage = Math.max(1, Math.ceil(products.length / PAGE_SIZE));

    currentPage[store] = Math.min(
      maxPage,
      Math.max(1, currentPage[store] + direction)
    );

    CMRenderStore(store);
  };

  /* =====================================================
     TRANSFER PRODUCT OPTIONS
  ===================================================== */

  function updateTransferProducts() {
    if (!requireCore()) return;

    const from = transferFrom.value;
    const products = getProducts();

    transferProduct.innerHTML =
      '<option value="">পণ্য নির্বাচন করুন</option>';

    products.forEach(product => {
      if (!hasNewStructure(product)) return;

      const stock = getStock(product, from);
      if (stock <= 0) return;

      const option = document.createElement("option");
      option.value = getProductId(product);
      option.textContent =
        getProductName(product) + " — স্টক: " + money(stock);

      transferProduct.appendChild(option);
    });
  }

  transferFrom?.addEventListener("change", function () {
    if (transferFrom.value === transferTo.value) {
      transferTo.value = transferFrom.value === "main"
        ? "reserved"
        : "main";
    }

    pendingTransfer = null;
    transferPreview.innerHTML = "";
    updateTransferProducts();
  });

  transferTo?.addEventListener("change", function () {
    if (transferTo.value === transferFrom.value) {
      transferTo.value = transferFrom.value === "main"
        ? "reserved"
        : "main";
    }

    pendingTransfer = null;
    transferPreview.innerHTML = "";
  });

  /* =====================================================
     PREPARE TRANSFER VOUCHER
  ===================================================== */

  window.CMPrepareTransfer = function () {
    if (!requireCore()) return;

    try {
      const from = transferFrom.value;
      const to = transferTo.value;
      const productId = transferProduct.value;
      const qty = number(transferQty.value);

      if (from === to) {
        throw new Error("একই স্টোরে ট্রান্সফার করা যাবে না।");
      }

      if (!productId) {
        throw new Error("পণ্য নির্বাচন করুন।");
      }

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("সঠিক পরিমাণ লিখুন।");
      }

      const products = getProducts();

      const product = products.find(p =>
        String(getProductId(p)) === String(productId)
      );

      if (!product || !hasNewStructure(product)) {
        throw new Error("পণ্যের স্টোর তথ্য পাওয়া যায়নি।");
      }

      const available = getStock(product, from);

      if (qty > available) {
        throw new Error("পর্যাপ্ত স্টক নেই। বর্তমান স্টক: " + available);
      }

      pendingTransfer = {
        from,
        to,
        productId,
        qty,
        productName: getProductName(product),
        averageCost: getAverageCost(product, from)
      };

      transferPreview.innerHTML = `
        <section style="
          margin:14px 0;
          padding:14px;
          border:1px solid #16804a;
          border-radius:10px;
        ">
          <h3>ট্রান্সফার ভাউচার - যাচাই করুন</h3>
          <p>পণ্য: ${escapeHTML(pendingTransfer.productName)}</p>
          <p>যেখান থেকে: ${getStoreName(from)}</p>
          <p>যেখানে: ${getStoreName(to)}</p>
          <p>পরিমাণ: ${money(qty)}</p>
          <p>আনুমানিক গড় ক্রয়মূল্য: ${money(
            pendingTransfer.averageCost
          )} টাকা</p>

          <p>নিশ্চিত করার আগে সব তথ্য যাচাই করুন।</p>

          <button type="button" onclick="CMConfirmTransfer()">
            ট্রান্সফার নিশ্চিত করুন
          </button>
          <button type="button" onclick="CMCancelTransferPreview()">
            বাতিল
          </button>
        </section>
      `;

    } catch (error) {
      showMessage(transferPreview, error.message, "error");
    }
  };

  window.CMCancelTransferPreview = function () {
    pendingTransfer = null;
    transferPreview.innerHTML = "";
  };

  /* =====================================================
     CONFIRM TRANSFER
  ===================================================== */

  window.CMConfirmTransfer = function () {
    if (!requireCore()) return;

    if (!pendingTransfer) {
      alert("আগে ট্রান্সফার ভাউচার তৈরি করুন।");
      return;
    }

    const confirmed = confirm(
      "আপনি কি এই ট্রান্সফারটি নিশ্চিত করছেন?"
    );

    if (!confirmed) return;

    const originalProductsRaw = localStorage.getItem(PRODUCT_KEY);
    const originalTransfersRaw = localStorage.getItem("cm_transfers");

    try {
      const products = getProducts();

      const product = products.find(p =>
        String(getProductId(p)) === String(pendingTransfer.productId)
      );

      if (!product) {
        throw new Error("পণ্য পাওয়া যায়নি।");
      }

      // সর্বশেষ স্টক আবার যাচাই।
      const available = getStock(product, pendingTransfer.from);

      if (available < pendingTransfer.qty) {
        throw new Error("স্টক পরিবর্তিত হয়েছে। নতুন করে ভাউচার তৈরি করুন।");
      }

      const record = CORE.transferStock(
        product,
        pendingTransfer.from,
        pendingTransfer.to,
        pendingTransfer.qty
      );

      const oldTransfers = CORE.getTransfers();
      oldTransfers.push(record);

      // দুইটি ডেটা সংরক্ষণ ব্যর্থ হলে আগের অবস্থা ফেরানোর চেষ্টা।
      try {
        saveProducts(products);
        CORE.saveTransfers(oldTransfers);
      } catch (saveError) {
        if (originalProductsRaw !== null) {
          localStorage.setItem(PRODUCT_KEY, originalProductsRaw);
        }

        if (originalTransfersRaw !== null) {
          localStorage.setItem("cm_transfers", originalTransfersRaw);
        } else {
          localStorage.removeItem("cm_transfers");
        }

        throw saveError;
      }

      alert("ট্রান্সফার সফল হয়েছে।");

      pendingTransfer = null;
      transferPreview.innerHTML = "";
      transferQty.value = "";

      updateTransferProducts();

    } catch (error) {
      alert("ট্রান্সফার সম্পন্ন হয়নি: " + error.message);
    }
  };

  /* =====================================================
     INITIAL CHECK
  ===================================================== */

  if (!CORE) {
    console.error(
      "CMStockCore পাওয়া যায়নি। stock-core.js আগে লোড করতে হবে।"
    );
  }

})();
