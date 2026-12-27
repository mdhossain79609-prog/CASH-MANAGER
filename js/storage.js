/* =====================================================
   CASH MANAGER - STORAGE MANAGEMENT
   Version: 1.3.0

   Compatible target: CMStockCore 1.3.0

   Main Store + Reserved Store
   Category Tables + Full Product Details
   FIFO Transfer + Strict Batch Lineage
   Safe Migration + Verified Backup
   Best-effort Transaction Rollback

   IMPORTANT:
   1. Original Batch ID never changes.
   2. Transfer Batch ID and Transfer ID stay separate.
   3. Unknown lineage is NEVER guessed.
   4. Migration requires explicit approval.
   5. LocalStorage is NOT a production database.
===================================================== */

"use strict";

(function () {
  const CORE = window.CMStockCore;

  const PRODUCT_KEY = "cm_products";
  const TRANSFER_KEY = "cm_transfers";

  const PAGE_SIZE = 50;
  const EPSILON = 0.000001;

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

  let currentPage = {
    main: 1,
    reserved: 1
  };

  let pendingTransfer = null;

  /* =====================================================
     BASIC HELPERS
  ===================================================== */

  function $(id) {
    return document.getElementById(id);
  }

  function number(value) {
    if (
      value === null ||
      value === undefined ||
      value === ""
    ) return 0;

    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function money(value) {
    return number(value).toLocaleString("en-IN", {
      maximumFractionDigits: 2
    });
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  function safePhotoURL(value) {
    const photo = String(value || "").trim();

    if (!photo) return "";

    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(photo)) {
      return photo;
    }

    try {
      const url = new URL(photo, window.location.href);

      if (
        url.protocol === "https:" ||
        (
          url.protocol === "http:" &&
          url.origin === window.location.origin
        )
      ) {
        return url.href;
      }
    } catch (error) {
      return "";
    }

    return "";
  }

  function requireCore() {
    if (!CORE) {
      alert(
        "Stock Core লোড হয়নি। storage.html-এ " +
        "stock-core.js আগে যুক্ত করতে হবে।"
      );
      return false;
    }

    if (String(CORE.version) !== "1.3.0") {
      alert(
        "Stock Core Version মেলেনি।\n" +
        "প্রয়োজন: 1.3.0\n" +
        "পাওয়া গেছে: " + String(CORE.version)
      );
      return false;
    }

    return true;
  }

  function requireTransactionCore() {
    if (!requireCore()) return false;

    const required = [
      "transferStock",
      "saveTransferTransaction",
      "getTransfers",
      "getProducts",
      "getStoreData",
      "getStock",
      "validateBatchLineage"
    ];

    for (const name of required) {
      if (typeof CORE[name] !== "function") {
        alert(
          "Stock Core-এর " + name +
          " API পাওয়া যায়নি।"
        );
        return false;
      }
    }

    return true;
  }

  function getProducts() {
    const products = CORE.getProducts();

    if (!Array.isArray(products)) {
      throw new Error("পণ্যের ডেটা সঠিকভাবে পাওয়া যায়নি।");
    }

    return products;
  }

  function getProductId(product) {
    return String(
      product.productId ||
      product.id ||
      product.ProductID ||
      product.productCode ||
      ""
    ).trim();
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
    return String(
      product.name ||
      product.productName ||
      product.title ||
      "নাম নেই"
    );
  }

  function getStoreName(store) {
    return store === "main"
      ? "মেইন স্টোর"
      : "সংরক্ষিত স্টোর";
  }

  function getStock(product, store) {
    return number(CORE.getStock(product, store));
  }

  function getAverageCost(product, store) {
    return number(CORE.getAverageCost(product, store));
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

  function showMessage(container, message, type) {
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

  function hasNewStructure(product) {
    const stocks = product && product.storeStocks;

    if (!stocks) return false;

    return ["main", "reserved"].every(function (store) {
      const data = stocks[store];

      return Boolean(
        data &&
        Array.isArray(data.batches) &&
        (
          Array.isArray(data.stockHistory) ||
          Array.isArray(data.history)
        )
      );
    });
  }

  function getStoreData(product, store) {
    if (!hasNewStructure(product)) {
      throw new Error(
        "পণ্যের নতুন Store Structure প্রস্তুত নয়।"
      );
    }

    return CORE.getStoreData(product, store);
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

  /* =====================================================
     STORAGE SNAPSHOT / RESTORE

     Best-effort rollback only.
     LocalStorage is not a true transaction database.
  ===================================================== */

  function captureStorageState() {
    return {
      products: localStorage.getItem(PRODUCT_KEY),
      transfers: localStorage.getItem(TRANSFER_KEY)
    };
  }

  function restoreStorageState(snapshot) {
    if (!snapshot) {
      throw new Error("Rollback Snapshot পাওয়া যায়নি।");
    }

    if (snapshot.products === null) {
      localStorage.removeItem(PRODUCT_KEY);
    } else {
      localStorage.setItem(PRODUCT_KEY, snapshot.products);
    }

    if (snapshot.transfers === null) {
      localStorage.removeItem(TRANSFER_KEY);
    } else {
      localStorage.setItem(TRANSFER_KEY, snapshot.transfers);
    }

    if (
      localStorage.getItem(PRODUCT_KEY) !== snapshot.products ||
      localStorage.getItem(TRANSFER_KEY) !== snapshot.transfers
    ) {
      throw new Error("আগের LocalStorage ডেটা সম্পূর্ণ যাচাই করা যায়নি।");
    }

    return true;
  }

  /* =====================================================
     PANEL MANAGEMENT
  ===================================================== */

  window.CMOpenStore = function (store) {
    if (!requireCore()) return;

    if (store !== "main" && store !== "reserved") return;

    window.CMClosePanels();

    if (store === "main" && mainPanel) {
      mainPanel.hidden = false;
    }

    if (store === "reserved" && reservedPanel) {
      reservedPanel.hidden = false;
    }

    currentPage[store] = 1;
    window.CMRenderStore(store);
  };

  window.CMOpenTransfer = function () {
    if (!requireCore()) return;

    window.CMClosePanels();

    if (transferPanel) {
      transferPanel.hidden = false;
    }

    pendingTransfer = null;

    if (transferPreview) {
      transferPreview.innerHTML = "";
    }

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

  function getMigrationStatus(products) {
    const old = products.filter(
      product => !hasNewStructure(product)
    );

    return {
      total: products.length,
      old: old.length,
      ready: products.length - old.length
    };
  }

  function renderMigrationNotice(products) {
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
        <h3>স্টোর ডেটা ও মাইগ্রেশন যাচাই</h3>

        <p>মোট পণ্য: ${status.total}</p>
        <p>নতুন কাঠামোতে প্রস্তুত: ${status.ready}</p>
        <p>পুরোনো কাঠামোতে রয়েছে: ${status.old}</p>

        <button type="button"
          onclick="CMPreviewMigration()">
          মাইগ্রেশন রিপোর্ট দেখুন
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

      if (!report || !Array.isArray(report.issues)) {
        throw new Error("Migration Report-এর Format সঠিক নয়।");
      }

      let html = `
        <h3>মাইগ্রেশন যাচাই প্রতিবেদন</h3>

        <p>মোট পণ্য: ${number(report.totalProducts)}</p>
        <p>আগেই প্রস্তুত: ${number(report.alreadyMigrated)}</p>
        <p>মাইগ্রেশন প্রয়োজন: ${number(report.needsMigration)}</p>
        <p>পুরোনো ব্যাচ: ${number(report.oldBatchCount)}</p>
        <p>পুরোনো ব্যাচের স্টক: ${money(report.oldStockQty)}</p>
        <p>প্রারম্ভিক স্টক: ${money(report.openingStockQty)}</p>
        <p>সমস্যা: ${report.issues.length}</p>

        <p>
          অনিশ্চিত Original Batch Lineage:
          ${number(report.unresolvedLineage)}
        </p>
      `;

      if (report.issues.length) {
        html += "<h4>সমস্যার তালিকা</h4><ul>";

        report.issues.forEach(function (issue) {
          html += `
            <li>
              ${escapeHTML(
                issue.productId ||
                "পণ্য " + (number(issue.productIndex) + 1)
              )}
              :
              ${escapeHTML(
                issue.reason ||
                issue.message ||
                "অজানা সমস্যা"
              )}
            </li>
          `;
        });

        html += "</ul>";

      } else if (number(report.needsMigration) > 0) {
        html += `
          <p>
            রিপোর্ট যাচাই করুন। পুরোনো Transfer Batch-এর
            Original Batch ID অনুমান করে তৈরি করা হবে না।
          </p>

          <button type="button"
            onclick="CMRunApprovedMigration()">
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

    if (typeof CORE.migrateWithBackup !== "function") {
      alert("Stock Core Migration সুবিধাটি পাওয়া যায়নি।");
      return;
    }

    const confirmed = confirm(
      "প্রথমে Backup তৈরি হবে। এরপর Migration চালানো হবে।\n\n" +
      "আপনি কি রিপোর্ট যাচাই করে অনুমোদন করছেন?"
    );

    if (!confirmed) return;

    try {
      const report = CORE.previewMigration();

      if (
        !report ||
        !Array.isArray(report.issues) ||
        report.issues.length > 0 ||
        number(report.blocked) > 0
      ) {
        throw new Error(
          "Migration Report-এ সমস্যা রয়েছে। আগে সমাধান করুন।"
        );
      }

      if (number(report.needsMigration) <= 0) {
        throw new Error("Migration করার মতো পণ্য নেই।");
      }

      const result = CORE.migrateWithBackup();

      if (!result || result.success !== true) {
        throw new Error("Migration সফল হয়েছে বলে যাচাই করা যায়নি।");
      }

      alert(
        "Migration সম্পন্ন হয়েছে।\n" +
        "মোট পণ্য: " + number(result.totalProducts) +
        "\nMigration করা হয়েছে: " + number(result.migrated) +
        "\nঅনিশ্চিত Lineage: " + number(result.unresolvedLineage)
      );

      window.CMRenderStore("main");

    } catch (error) {
      alert("Migration বন্ধ: " + error.message);
    }
  };

  /* =====================================================
     STORE PRODUCT FILTER
  ===================================================== */

  function getStoreProducts(store) {
    const products = getProducts();

    return products.filter(function (product) {
      if (!hasNewStructure(product)) return false;

      const stock = getStock(product, store);
      const data = getStoreData(product, store);

      return (
        stock > 0 ||
        data.batches.length > 0 ||
        getHistory(data).length > 0
      );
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
     PRODUCT DETAILS BUTTON
  ===================================================== */

  function detailsButton(product, store) {
    return `
      <button type="button"
        data-cm-action="details"
        data-product-id="${escapeHTML(getProductId(product))}"
        data-store="${escapeHTML(store)}">
        বিস্তারিত
      </button>
    `;
  }

  document.addEventListener("click", function (event) {
    const target = event.target;

    if (!target || typeof target.closest !== "function") return;

    const button = target.closest('[data-cm-action="details"]');

    if (!button) return;

    window.CMShowProductDetails(
      button.getAttribute("data-product-id"),
      button.getAttribute("data-store")
    );
  });

  /* =====================================================
     CATEGORY TABLES
  ===================================================== */

  function renderProductRow(product, store) {
    const stock = getStock(product, store);
    const cost = getAverageCost(product, store);
    const salePrice = getSalePrice(product);
    const photo = safePhotoURL(getPhoto(product));

    const photoHTML = photo
      ? `
        <img
          src="${escapeHTML(photo)}"
          alt="পণ্যের ছবি"
          loading="lazy"
          style="
            width:48px;
            height:48px;
            object-fit:contain;
            border-radius:6px;
          "
        >
      `
      : "ছবি নেই";

    return `
      <tr>
        <td>${photoHTML}</td>
        <td>${escapeHTML(getProductName(product))}</td>
        <td>${escapeHTML(getProductId(product))}</td>
        <td>${escapeHTML(product.company || product.companyName || "—")}</td>
        <td>${escapeHTML(product.brand || "—")}</td>
        <td>${escapeHTML(product.weight || product.packSize || product.size || "—")}</td>
        <td>${escapeHTML(product.unit || "—")}</td>
        <td>${money(cost)} টাকা</td>
        <td>${money(salePrice)} টাকা</td>
        <td><strong>${money(stock)}</strong></td>
        <td>${detailsButton(product, store)}</td>
      </tr>
    `;
  }

  function renderCategoryTable(category, products, store) {
    const rows = products.map(
      product => renderProductRow(product, store)
    ).join("");

    return `
      <section class="category-storage-section"
        style="
          margin:18px 0;
          padding:12px;
          border:1px solid #ddd;
          border-radius:10px;
        ">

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

    if (store !== "main" && store !== "reserved") {
      alert("সঠিক Store নির্বাচন করা হয়নি।");
      return;
    }

    const products = getProducts();

    const product = products.find(
      item => getProductId(item) === String(productId)
    );

    if (!product) {
      alert("পণ্য পাওয়া যায়নি।");
      return;
    }

    if (!hasNewStructure(product)) {
      alert("পণ্যের Store Structure প্রস্তুত নয়।");
      return;
    }

    const data = getStoreData(product, store);
    const batches = data.batches;
    const history = getHistory(data);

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
      ["গড় ক্রয়মূল্য", getAverageCost(product, store)],
      ["স্টোর", getStoreName(store)]
    ];

    let html = `
      <section style="
        position:fixed;
        inset:0;
        z-index:9999;
        overflow:auto;
        background:#fff;
        color:#222;
        padding:16px;
      ">
        <button type="button"
          onclick="CMCloseProductDetails()">
          ✕ বন্ধ করুন
        </button>

        <h2>পণ্যের সম্পূর্ণ তথ্য</h2>
        <h3>${escapeHTML(getProductName(product))}</h3>

        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
    `;

    details.forEach(function (item) {
      html += `
        <tr>
          <th style="text-align:left;padding:8px;border:1px solid #ddd">
            ${escapeHTML(item[0])}
          </th>
          <td style="padding:8px;border:1px solid #ddd">
            ${escapeHTML(item[1] ?? "—")}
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
                <th>Original Batch ID</th>
                <th>Transfer Batch ID</th>
                <th>Transfer ID</th>
                <th>উৎস ব্যাচ</th>
                <th>তারিখ</th>
                <th>অবশিষ্ট</th>
                <th>ক্রয়মূল্য</th>
                <th>সরবরাহকারী</th>
                <th>Purchase ID</th>
                <th>Lineage Status</th>
              </tr>
            </thead>
            <tbody>
    `;

    if (!batches.length) {
      html += '<tr><td colspan="11">কোনো ব্যাচ নেই</td></tr>';
    }

    batches.forEach(function (batch) {
      const lineage = CORE.getLineageStatus(batch, product);

      html += `
        <tr>
          <td>${escapeHTML(batch.batchId || "—")}</td>
          <td>${escapeHTML(batch.originalBatchId || "—")}</td>
          <td>${escapeHTML(batch.transferBatchId || "—")}</td>
          <td>${escapeHTML(batch.transferId || "—")}</td>
          <td>${escapeHTML(batch.sourceBatchId || "—")}</td>
          <td>${escapeHTML(batch.date || "—")}</td>
          <td>${money(batch.remainingQty ?? batch.qty ?? batch.quantity)}</td>
          <td>${money(batch.cost ?? batch.purchasePrice)}</td>
          <td>${escapeHTML(batch.supplier || "—")}</td>
          <td>${escapeHTML(batch.purchaseId || "—")}</td>
          <td>${escapeHTML(lineage)}</td>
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
                <th>Batch ID</th>
                <th>Original Batch ID</th>
                <th>Transfer Batch ID</th>
                <th>Transfer ID</th>
                <th>Purchase ID</th>
              </tr>
            </thead>
            <tbody>
    `;

    if (!history.length) {
      html += '<tr><td colspan="9">কোনো ইতিহাস নেই</td></tr>';
    }

    history.slice().reverse().forEach(function (item) {
      html += `
        <tr>
          <td>${escapeHTML(item.date || "—")}</td>
          <td>${escapeHTML(item.type || "—")}</td>
          <td>${money(item.qty)}</td>
          <td>${escapeHTML(item.note || item.reason || "—")}</td>
          <td>${escapeHTML(item.batchId || "—")}</td>
          <td>${escapeHTML(item.originalBatchId || "—")}</td>
          <td>${escapeHTML(item.transferBatchId || "—")}</td>
          <td>${escapeHTML(item.transferId || "—")}</td>
          <td>${escapeHTML(item.purchaseId || "—")}</td>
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

    if (store !== "main" && store !== "reserved") return;

    const container = store === "main"
      ? mainOutput
      : reservedOutput;

    const searchInput = store === "main"
      ? $("mainStoreSearch")
      : $("reservedStoreSearch");

    if (!container) return;

    try {
      let products = getStoreProducts(store);
      const allProducts = getProducts();

      const migrationNotice =
        renderMigrationNotice(allProducts);

      const query = String(searchInput?.value || "")
        .trim()
        .toLowerCase();

      if (query) {
        products = products.filter(
          product => getSearchText(product).includes(query)
        );
      }

      if (store === "reserved") {
        const start = (currentPage.reserved - 1) * PAGE_SIZE;

        const pageProducts = products.slice(
          start,
          start + PAGE_SIZE
        );

        let html = migrationNotice;

        html += `
          <p>মোট পণ্য: ${products.length}</p>

          <div style="overflow-x:auto">
            <table style="
              width:100%;
              min-width:650px;
              border-collapse:collapse;
            ">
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

        pageProducts.forEach(function (product) {
          html += `
            <tr>
              <td>${escapeHTML(getProductName(product))}</td>
              <td>${escapeHTML(getCategory(product))}</td>
              <td>${escapeHTML(getProductId(product))}</td>
              <td>${money(getStock(product, "reserved"))}</td>
              <td>${detailsButton(product, "reserved")}</td>
            </tr>
          `;
        });

        if (!pageProducts.length) {
          html += `
            <tr>
              <td colspan="5">কোনো পণ্য পাওয়া যায়নি।</td>
            </tr>
          `;
        }

        const maxPage = Math.max(
          1,
          Math.ceil(products.length / PAGE_SIZE)
        );

        html += `
              </tbody>
            </table>
          </div>

          <p>পৃষ্ঠা ${currentPage.reserved} / ${maxPage}</p>

          <button type="button"
            onclick="CMChangePage('reserved',-1)"
            ${currentPage.reserved <= 1 ? "disabled" : ""}>
            আগের পৃষ্ঠা
          </button>

          <button type="button"
            onclick="CMChangePage('reserved',1)"
            ${currentPage.reserved >= maxPage ? "disabled" : ""}>
            পরের পৃষ্ঠা
          </button>
        `;

        container.innerHTML = html;
        return;
      }

      const categories = Object.create(null);

      products.forEach(function (product) {
        const category = getCategory(product);

        if (!categories[category]) {
          categories[category] = [];
        }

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

      categoryNames.forEach(function (category) {
        html += renderCategoryTable(
          category,
          categories[category],
          "main"
        );
      });

      container.innerHTML = html;

    } catch (error) {
      showMessage(container, error.message, "error");
    }
  };

  window.CMChangePage = function (store, direction) {
    if (store !== "main" && store !== "reserved") return;

    try {
      const filtered = getStoreProducts(store);

      const searchInput = store === "main"
        ? $("mainStoreSearch")
        : $("reservedStoreSearch");

      const query = String(searchInput?.value || "")
        .trim()
        .toLowerCase();

      const products = filtered.filter(
        product => !query || getSearchText(product).includes(query)
      );

      const maxPage = Math.max(
        1,
        Math.ceil(products.length / PAGE_SIZE)
      );

      currentPage[store] = Math.min(
        maxPage,
        Math.max(1, currentPage[store] + number(direction))
      );

      window.CMRenderStore(store);

    } catch (error) {
      const container = store === "main"
        ? mainOutput
        : reservedOutput;

      showMessage(container, error.message, "error");
    }
  };

  /* =====================================================
     TRANSFER RESULT VALIDATION
  ===================================================== */

  function validateTransferResult(record, qty, existingTransfers) {
    if (!record || typeof record !== "object") {
      throw new Error("Stock Core Transfer Record দেয়নি।");
    }

    if (!record.transferId) {
      throw new Error("Transfer ID নেই।");
    }

    if (!Array.isArray(record.destinationBatches) ||
        !record.destinationBatches.length) {
      throw new Error("Destination Batch পাওয়া যায়নি।");
    }

    const transfers = Array.isArray(existingTransfers)
      ? existingTransfers
      : [];

    if (transfers.some(
      item => item && item.transferId === record.transferId
    )) {
      throw new Error("এই Transfer ID আগে থেকেই রয়েছে।");
    }

    const seenBatchIds = new Set();
    const seenTransferBatchIds = new Set();

    transfers.forEach(function (item) {
      if (!item || !Array.isArray(item.destinationBatches)) return;

      item.destinationBatches.forEach(function (batch) {
        if (!batch) return;

        if (batch.batchId) {
          seenBatchIds.add(String(batch.batchId));
        }

        if (batch.transferBatchId) {
          seenTransferBatchIds.add(String(batch.transferBatchId));
        }
      });
    });

    let total = 0;

    record.destinationBatches.forEach(function (batch) {
      if (!batch || typeof batch !== "object") {
        throw new Error("একটি Transfer Batch সঠিক নয়।");
      }

      const q = Number(batch.qty);

      if (!Number.isFinite(q) || q <= 0) {
        throw new Error("Transfer Batch Qty সঠিক নয়।");
      }

      total += q;

      const required = [
        "batchId",
        "originalBatchId",
        "transferBatchId",
        "transferId",
        "sourceBatchId",
        "fromStore",
        "toStore"
      ];

      required.forEach(function (field) {
        if (!String(batch[field] || "").trim()) {
          throw new Error("Transfer Batch-এর " + field + " নেই।");
        }
      });

      if (batch.batchId !== batch.transferBatchId) {
        throw new Error("Batch ID ও Transfer Batch ID মেলে না।");
      }

      if (batch.transferId !== record.transferId) {
        throw new Error("Batch ও Transfer Record-এর Transfer ID মেলে না।");
      }

      if (batch.lineageStatus !== "verified") {
        throw new Error("Transfer Batch Lineage Verified নয়।");
      }

      if (seenBatchIds.has(String(batch.batchId))) {
        throw new Error("Duplicate Batch ID পাওয়া গেছে।");
      }

      if (seenTransferBatchIds.has(String(batch.transferBatchId))) {
        throw new Error("Duplicate Transfer Batch ID পাওয়া গেছে।");
      }

      seenBatchIds.add(String(batch.batchId));
      seenTransferBatchIds.add(String(batch.transferBatchId));
    });

    if (Math.abs(total - qty) > EPSILON) {
      throw new Error("Transfer Batch-এর মোট Qty সঠিক নয়।");
    }

    return true;
  }

  /* =====================================================
     TRANSFER PRODUCT OPTIONS
  ===================================================== */

  function updateTransferProducts() {
    if (!requireCore()) return;

    if (!transferFrom || !transferProduct) return;

    const from = transferFrom.value;
    const products = getProducts();

    transferProduct.innerHTML =
      '<option value="">পণ্য নির্বাচন করুন</option>';

    products.forEach(function (product) {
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
    if (
      transferTo &&
      transferFrom.value === transferTo.value
    ) {
      transferTo.value =
        transferFrom.value === "main" ? "reserved" : "main";
    }

    pendingTransfer = null;

    if (transferPreview) transferPreview.innerHTML = "";

    updateTransferProducts();
  });

  transferTo?.addEventListener("change", function () {
    if (
      transferFrom &&
      transferTo.value === transferFrom.value
    ) {
      transferTo.value =
        transferFrom.value === "main" ? "reserved" : "main";
    }

    pendingTransfer = null;

    if (transferPreview) transferPreview.innerHTML = "";
  });

  /* =====================================================
     PREPARE TRANSFER VOUCHER
  ===================================================== */

  window.CMPrepareTransfer = function () {
    if (!requireCore()) return;

    if (
      !transferFrom ||
      !transferTo ||
      !transferProduct ||
      !transferQty ||
      !transferPreview
    ) {
      alert("Transfer Form-এর প্রয়োজনীয় অংশ পাওয়া যায়নি।");
      return;
    }

    try {
      const from = transferFrom.value;
      const to = transferTo.value;
      const id = transferProduct.value;
      const qty = Number(transferQty.value);

      if (
        (from !== "main" && from !== "reserved") ||
        (to !== "main" && to !== "reserved")
      ) {
        throw new Error("সঠিক Store নির্বাচন করুন।");
      }

      if (from === to) {
        throw new Error("একই Store-এ Transfer করা যাবে না।");
      }

      if (!id) {
        throw new Error("পণ্য নির্বাচন করুন।");
      }

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("সঠিক পরিমাণ লিখুন।");
      }

      const products = getProducts();

      const matches = products.filter(
        product => getProductId(product) === String(id)
      );

      if (matches.length !== 1) {
        throw new Error(
          "Product ID অনুপস্থিত বা Duplicate। Transfer বন্ধ।"
        );
      }

      const product = matches[0];

      if (!hasNewStructure(product)) {
        throw new Error("পণ্যের Store Structure পাওয়া যায়নি।");
      }

      const available = getStock(product, from);

      if (qty > available) {
        throw new Error(
          "পর্যাপ্ত স্টক নেই। বর্তমান স্টক: " + money(available)
        );
      }

      // FIFO plan verifies only the batches actually selected.
      const plan = CORE.planFIFO(product, from, qty);

      pendingTransfer = {
        from: from,
        to: to,
        productId: id,
        qty: qty,
        productName: getProductName(product),
        averageCost: getAverageCost(product, from),
        plannedCost: plan.totalCost,
        allocations: plan.allocations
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
          <p>যেখান থেকে: ${escapeHTML(getStoreName(from))}</p>
          <p>যেখানে: ${escapeHTML(getStoreName(to))}</p>
          <p>পরিমাণ: ${money(qty)}</p>
          <p>FIFO অনুযায়ী ক্রয়মূল্য: ${money(plan.totalCost)} টাকা</p>
          <p>আনুমানিক গড় ক্রয়মূল্য: ${money(pendingTransfer.averageCost)} টাকা</p>

          <h4>FIFO Batch Allocation</h4>
          <ul>
            ${plan.allocations.map(function (item) {
              return `
                <li>
                  Batch: ${escapeHTML(item.batchId)}
                  — Qty: ${money(item.qty)}
                  — Cost: ${money(item.cost)}
                </li>
              `;
            }).join("")}
          </ul>

          <p>নিশ্চিত করার আগে সব তথ্য যাচাই করুন।</p>

          <button type="button"
            onclick="CMConfirmTransfer()">
            ট্রান্সফার নিশ্চিত করুন
          </button>

          <button type="button"
            onclick="CMCancelTransferPreview()">
            বাতিল
          </button>
        </section>
      `;

    } catch (error) {
      pendingTransfer = null;

      showMessage(
        transferPreview,
        error.message,
        "error"
      );
    }
  };

  window.CMCancelTransferPreview = function () {
    pendingTransfer = null;

    if (transferPreview) {
      transferPreview.innerHTML = "";
    }
  };

  /* =====================================================
     CONFIRM TRANSFER

     1. Snapshot
     2. Recheck product and stock
     3. Rebuild FIFO plan
     4. Compare with displayed allocation
     5. Execute Core transfer
     6. Validate transfer record
     7. Save products + transfers
     8. Verify saved data
     9. Best-effort rollback on failure
  ===================================================== */

  window.CMConfirmTransfer = function () {
    if (!requireTransactionCore()) return;

    if (!pendingTransfer) {
      alert("আগে Transfer Voucher তৈরি করুন।");
      return;
    }

    const confirmed = confirm(
      "আপনি কি এই Stock Transfer নিশ্চিত করছেন?"
    );

    if (!confirmed) return;

    let snapshot = null;
    let transactionStarted = false;

    try {
      snapshot = captureStorageState();

      const pending = pendingTransfer;
      const products = getProducts();

      const matches = products.filter(
        product => getProductId(product) === String(pending.productId)
      );

      if (matches.length !== 1) {
        throw new Error("Product ID Duplicate বা অনুপস্থিত।");
      }

      const product = matches[0];

      if (!hasNewStructure(product)) {
        throw new Error("পণ্যের Store Structure পাওয়া যায়নি।");
      }

      const from = pending.from;
      const to = pending.to;
      const qty = Number(pending.qty);

      if (
        (from !== "main" && from !== "reserved") ||
        (to !== "main" && to !== "reserved") ||
        from === to
      ) {
        throw new Error("Transfer Store নির্বাচন সঠিক নয়।");
      }

      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error("Transfer Qty সঠিক নয়।");
      }

      const available = getStock(product, from);

      if (available < qty) {
        throw new Error(
          "স্টক পরিবর্তিত হয়েছে। নতুন করে Voucher তৈরি করুন।"
        );
      }

      const currentPlan = CORE.planFIFO(product, from, qty);

      // Confirm the FIFO plan has not changed since preview.
      if (
        Math.abs(currentPlan.totalCost - pending.plannedCost) > EPSILON ||
        currentPlan.allocations.length !== pending.allocations.length
      ) {
        throw new Error(
          "FIFO Allocation পরিবর্তিত হয়েছে। নতুন করে Voucher তৈরি করুন।"
        );
      }

      currentPlan.allocations.forEach(function (item, index) {
        const old = pending.allocations[index];

        if (
          !old ||
          item.batchId !== old.batchId ||
          Math.abs(item.qty - old.qty) > EPSILON ||
          Math.abs(item.cost - old.cost) > EPSILON ||
          item.originalBatchId !== old.originalBatchId
        ) {
          throw new Error(
            "FIFO Batch Allocation পরিবর্তিত হয়েছে। নতুন Voucher তৈরি করুন।"
          );
        }
      });

      const oldTransfers = CORE.getTransfers();

      if (!Array.isArray(oldTransfers)) {
        throw new Error("পুরোনো Transfer Record সঠিক নয়।");
      }

      const record = CORE.transferStock(
        product,
        from,
        to,
        qty
      );

      validateTransferResult(
        record,
        qty,
        oldTransfers
      );

      const updatedTransfers = oldTransfers.concat([record]);

      transactionStarted = true;

      const saveResult = CORE.saveTransferTransaction(
        products,
        updatedTransfers
      );

      if (
        !saveResult ||
        saveResult.success !== true ||
        saveResult.verified !== true
      ) {
        throw new Error("Core Transaction Save Verification ব্যর্থ।");
      }

      const savedTransfers = CORE.getTransfers();

      if (!Array.isArray(savedTransfers)) {
        throw new Error("সংরক্ষিত Transfer History পড়া যাচ্ছে না।");
      }

      const savedRecord = savedTransfers.find(
        item => item && item.transferId === record.transferId
      );

      if (!savedRecord) {
        throw new Error("সংরক্ষিত Transfer ID যাচাই করা যায়নি।");
      }

      if (
        savedRecord.destinationBatches.length !==
        record.destinationBatches.length
      ) {
        throw new Error("সংরক্ষিত Transfer Batch সংখ্যা মেলে না।");
      }

      const savedProducts = CORE.getProducts();

      if (!Array.isArray(savedProducts)) {
        throw new Error("সংরক্ষিত Product Data যাচাই করা যায়নি।");
      }

      const savedMatches = savedProducts.filter(
        item => getProductId(item) === String(pending.productId)
      );

      if (savedMatches.length !== 1) {
        throw new Error("সংরক্ষিত Product ID যাচাই করা যায়নি।");
      }

      const savedProduct = savedMatches[0];

      if (!hasNewStructure(savedProduct)) {
        throw new Error("সংরক্ষিত Store Structure যাচাই করা যায়নি।");
      }

      const expectedFrom = available - qty;
      const expectedTo = getStock(product, to);

      const actualFrom = getStock(savedProduct, from);
      const actualTo = getStock(savedProduct, to);

      if (Math.abs(actualFrom - expectedFrom) > EPSILON) {
        throw new Error("উৎস Store-এর সংরক্ষিত Stock সঠিক নয়।");
      }

      if (Math.abs(actualTo - expectedTo) > EPSILON) {
        throw new Error("গন্তব্য Store-এর সংরক্ষিত Stock সঠিক নয়।");
      }

      const integrity = CORE.validateStoreIntegrity(savedProduct);

      if (!integrity.valid || integrity.lineageIssues.length) {
        throw new Error("সংরক্ষিত Batch Integrity/Lineage যাচাই ব্যর্থ।");
      }

      alert(
        "Transfer সফল হয়েছে।\n" +
        "Transfer ID: " + record.transferId
      );

      pendingTransfer = null;

      if (transferPreview) transferPreview.innerHTML = "";
      if (transferQty) transferQty.value = "";

      updateTransferProducts();

      if (mainPanel && !mainPanel.hidden) {
        window.CMRenderStore("main");
      }

      if (reservedPanel && !reservedPanel.hidden) {
        window.CMRenderStore("reserved");
      }

    } catch (error) {
      let message = error.message || "অজানা সমস্যা";

      if (transactionStarted && snapshot) {
        try {
          restoreStorageState(snapshot);
        } catch (rollbackError) {
          message +=
            "\n\nসতর্কতা: Rollback সম্পূর্ণ যাচাই হয়নি। " +
            "ব্যাকআপ যাচাই না করে আর কোনো Stock পরিবর্তন করবেন না।";
        }
      }

      alert("Transfer সম্পন্ন হয়নি: " + message);
    }
  };

  /* =====================================================
     SEARCH EVENTS
  ===================================================== */

  $("mainStoreSearch")?.addEventListener("input", function () {
    currentPage.main = 1;
    window.CMRenderStore("main");
  });

  $("reservedStoreSearch")?.addEventListener("input", function () {
    currentPage.reserved = 1;
    window.CMRenderStore("reserved");
  });

  /* =====================================================
     INITIAL CHECK
  ===================================================== */

  if (!CORE) {
    console.error(
      "CMStockCore পাওয়া যায়নি। stock-core.js আগে লোড করতে হবে।"
    );
  } else if (String(CORE.version) !== "1.3.0") {
    console.error(
      "Storage Management 1.3.0-এর জন্য CMStockCore 1.3.0 প্রয়োজন।"
    );
  } else {
    console.info(
      "CASH MANAGER Storage Management 1.3.0 loaded."
    );
  }

})();
