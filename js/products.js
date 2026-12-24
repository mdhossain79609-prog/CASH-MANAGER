
/* CASH MANAGER - STORAGE & BATCH MANAGER */

const productList = document.getElementById("productList");
const totalProducts = document.getElementById("totalProducts");
const searchProduct = document.getElementById("searchProduct");
const emptyMessage = document.getElementById("emptyMessage");

function getProducts() {
  try {
    const data = JSON.parse(localStorage.getItem("cm_products") || "[]");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

function saveProducts(products) {
  try {
    localStorage.setItem("cm_products", JSON.stringify(products));
    return true;
  } catch (error) {
    alert("তথ্য সংরক্ষণ করা যায়নি।");
    return false;
  }
}

function createElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function today() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function money(value) {
  return Number(value || 0).toLocaleString("en-BD", {
    maximumFractionDigits: 2
  }) + " টাকা";
}

function getBatches(product) {
  return Array.isArray(product.batches) ? product.batches : [];
}

function getStock(product) {
  return getBatches(product).reduce((sum, batch) => {
    return sum + Math.max(0, Number(batch.qty) || 0);
  }, 0);
}

function getAverageCost(product) {
  const batches = getBatches(product);
  const qty = getStock(product);

  if (!qty) return 0;

  const total = batches.reduce((sum, batch) => {
    return sum +
      Math.max(0, Number(batch.qty) || 0) *
      Math.max(0, Number(batch.cost) || 0);
  }, 0);

  return total / qty;
}

function makeId() {
  return "B-" + Date.now() + "-" +
    Math.floor(1000 + Math.random() * 9000);
}

/* OLD STOCK DATA MIGRATION */

function migrateLegacyStock() {
  const products = getProducts();
  let changed = false;

  products.forEach(product => {
    if (product.stockMigrationChecked) return;

    if (Array.isArray(product.batches) && product.batches.length) {
      product.stockMigrationChecked = true;
      changed = true;
      return;
    }

    // শুধু স্পষ্ট স্টক-সম্পর্কিত ফিল্ড পরীক্ষা করা হচ্ছে।
    const possibleFields = [
      "currentStock",
      "openingStock",
      "stockQty",
      "stock"
    ];

    let oldQty = 0;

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

    if (!Array.isArray(product.batches)) {
      product.batches = [];
    }

    if (!Array.isArray(product.stockHistory)) {
      product.stockHistory = [];
    }

    if (oldQty > 0) {
      const batch = {
        batchId: makeId(),
        qty: oldQty,
        cost: Math.max(0, Number(product.purchasePrice) || 0),
        date: today(),
        supplier: "আগের স্টক",
        opening: true,
        createdAt: new Date().toISOString()
      };

      product.batches.push(batch);

      product.stockHistory.push({
        type: "opening",
        qty: oldQty,
        date: today(),
        note: "আগের সংরক্ষিত স্টক থেকে স্থানান্তর"
      });
    }

    product.stockMigrationChecked = true;
    changed = true;
  });

  if (changed) saveProducts(products);
}

/* STYLE */

const modalStyle = document.createElement("style");

modalStyle.textContent = `
.cm-modal{
 position:fixed;inset:0;z-index:9999;
 background:#071c3dcc;display:flex;
 align-items:center;justify-content:center;
 padding:12px;
}
.cm-modal[hidden]{display:none!important}
.cm-dialog{
 width:100%;max-width:470px;max-height:92dvh;
 overflow-y:auto;background:#fff;border-radius:18px;
 padding:17px;color:#09285f;
 box-shadow:0 10px 35px #001b5140;
}
.cm-dialog h2{margin:0 0 14px;font-size:21px}
.cm-dialog label{
 display:block;font-weight:700;margin-top:11px;
 font-size:14px;
}
.cm-dialog input,.cm-dialog textarea{
 width:100%;box-sizing:border-box;
 padding:11px;margin-top:5px;
 border:1px solid #cbdaf0;border-radius:9px;
 font:inherit;color:#09285f;background:#f8fbff;
}
.cm-dialog textarea{min-height:70px}
.cm-actions{
 display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;
}
.cm-actions button{
 flex:1;min-width:90px;padding:11px 7px;
 border:0;border-radius:9px;font-weight:700;
 color:white;background:#0866df;
}
.cm-actions .cancel{background:#64748b}
.cm-actions .delete{background:#dc263e}
.cm-detail-row{
 padding:9px 0;border-bottom:1px solid #e3ebf7;
 font-size:14px;overflow-wrap:anywhere;
}
.cm-detail-image{
 width:100%;max-height:190px;object-fit:contain;
 border-radius:12px;background:#f1f6ff;margin-bottom:12px;
}
.cm-stock-box{
 background:#eff6ff;border:1px solid #d6e7ff;
 padding:12px;border-radius:12px;margin:12px 0;
}
.cm-stock-number{
 font-size:25px;font-weight:800;color:#0754bc;
}
.cm-batch{
 border:1px solid #dce6f3;border-radius:10px;
 padding:11px;margin:9px 0;background:#f9fbff;
}
.cm-batch strong{color:#0754bc}
.cm-actions-list{
 display:flex;gap:7px;flex-wrap:wrap;margin-top:10px;
}
.cm-actions-list button{
 flex:1;min-width:75px;padding:9px 5px;
 border:0;border-radius:8px;color:white;
 font-weight:700;font-size:12px;
}
.cm-view-btn{background:#0866df}
.cm-edit-btn{background:#08a957}
.cm-add-btn{background:#7045cf}
.cm-history-btn{background:#087f91}
.cm-adjust-btn{background:#d17b13}
.cm-delete-btn{background:#dc263e}
.cm-stock-label{
 display:inline-block;background:#e0f2fe;
 color:#075985;padding:5px 9px;
 border-radius:20px;font-size:12px;font-weight:700;
 margin-top:5px;
}
.cm-note{
 background:#fff7e6;color:#80520b;
 padding:10px;border-radius:9px;
 font-size:13px;margin-top:10px;
}
`;

document.head.appendChild(modalStyle);

/* MODAL AND ANDROID BACK */

const modal = createElement("div", "cm-modal");
modal.hidden = true;

const dialog = createElement("div", "cm-dialog");
modal.appendChild(dialog);
document.body.appendChild(modal);

let modalHistoryActive = false;
let closingByButton = false;

function closeModal(fromBack = false) {
  if (modal.hidden) return;

  modal.hidden = true;
  dialog.replaceChildren();

  if (fromBack) {
    modalHistoryActive = false;
    return;
  }

  if (modalHistoryActive) {
    modalHistoryActive = false;
    closingByButton = true;
    history.back();
  }
}

window.addEventListener("popstate", () => {
  if (closingByButton) {
    closingByButton = false;
    return;
  }

  if (!modal.hidden) {
    closeModal(true);
  }
});

function openModal(title) {
  dialog.replaceChildren();

  dialog.appendChild(createElement("h2", "", title));

  const backButton = createElement(
    "button",
    "cancel",
    "← ফিরে যান"
  );

  backButton.type = "button";
  backButton.style.cssText =
    "width:100%;padding:12px;border:0;border-radius:9px;" +
    "background:#64748b;color:white;font-weight:700;margin-top:14px";

  backButton.addEventListener("click", () => closeModal());

  modal.hidden = false;

  if (!modalHistoryActive) {
    history.pushState(
      { cmStorageModal: true },
      "",
      location.href
    );
    modalHistoryActive = true;
  }

  return backButton;
}

modal.addEventListener("click", event => {
  if (event.target === modal) closeModal();
});

/* ADD STOCK */

function addStock(product) {
  const backButton = openModal("নতুন মাল যোগ করুন");
  const form = createElement("form");
  const inputs = {};

  const fields = [
    { key: "qty", label: "কত পরিমাণ মাল এসেছে", type: "number", required: true },
    { key: "cost", label: "প্রতি পিস / এককের ক্রয়মূল্য", type: "number", required: true },
    { key: "date", label: "মাল আসার তারিখ", type: "date", required: true },
    { key: "supplier", label: "সরবরাহকারী / কোম্পানি" }
  ];

  fields.forEach(field => {
    const label = createElement("label", "", field.label);
    const input = document.createElement("input");

    input.type = field.type || "text";
    input.required = !!field.required;

    if (field.type === "number") {
      input.min = "0";
      input.step = "any";
    }

    if (field.key === "date") input.value = today();

    label.appendChild(input);
    form.appendChild(label);
    inputs[field.key] = input;
  });

  form.appendChild(createElement(
    "div",
    "cm-note",
    "প্রতিবার মাল এলে আলাদা ব্যাচ তৈরি হবে। আগের ব্যাচের তথ্য পরিবর্তন হবে না।"
  ));

  const actions = createElement("div", "cm-actions");
  const saveButton = createElement("button", "", "মাল যোগ করুন");
  saveButton.type = "submit";

  const cancelButton = createElement("button", "cancel", "বাতিল");
  cancelButton.type = "button";
  cancelButton.addEventListener("click", () => closeModal());

  actions.append(saveButton, cancelButton);
  form.appendChild(actions);

  form.addEventListener("submit", event => {
    event.preventDefault();

    const qty = Number(inputs.qty.value);
    const cost = Number(inputs.cost.value);

    if (!Number.isFinite(qty) || qty <= 0 ||
        !Number.isFinite(cost) || cost < 0) {
      alert("সঠিক পরিমাণ ও ক্রয়মূল্য লিখুন।");
      return;
    }

    const products = getProducts();
    const index = products.findIndex(
      item => item.productId === product.productId
    );

    if (index === -1) {
      alert("পণ্যটি পাওয়া যায়নি।");
      closeModal();
      return;
    }

    const item = products[index];

    if (!Array.isArray(item.batches)) item.batches = [];
    if (!Array.isArray(item.stockHistory)) item.stockHistory = [];

    const batch = {
      batchId: makeId(),
      qty,
      cost,
      date: inputs.date.value,
      supplier: inputs.supplier.value.trim(),
      createdAt: new Date().toISOString()
    };

    item.batches.push(batch);

    item.stockHistory.push({
      type: "add",
      batchId: batch.batchId,
      qty,
      date: batch.date,
      cost,
      note: "নতুন মাল যোগ"
    });

    if (saveProducts(products)) {
      closeModal();
      renderProducts();
      alert("নতুন মাল সফলভাবে স্টোরেজে যোগ হয়েছে!");
    }
  });

  dialog.append(form, backButton);
}

/* STOCK CORRECTION / INITIAL STOCK */

function adjustStock(product) {
  const backButton = openModal("স্টক সংশোধন");

  const current = getStock(product);

  const info = createElement(
    "div",
    "cm-stock-box",
    "বর্তমান স্টক: " + current + " " + (product.unit || "একক")
  );

  const form = createElement("form");

  const qtyLabel = createElement("label", "", "সঠিক বর্তমান স্টক");
  const qtyInput = document.createElement("input");
  qtyInput.type = "number";
  qtyInput.min = "0";
  qtyInput.step = "any";
  qtyInput.required = true;
  qtyInput.value = current;
  qtyLabel.appendChild(qtyInput);

  const reasonLabel = createElement("label", "", "সংশোধনের কারণ");
  const reasonInput = document.createElement("input");
  reasonInput.required = true;
  reasonInput.placeholder = "যেমন: প্রাথমিক স্টক / স্টক গণনা";
  reasonLabel.appendChild(reasonInput);

  const initialStock = current === 0;

  const note = createElement(
    "div",
    "cm-note",
    initialStock
      ? "এই পণ্যের কোনো ব্যাচে স্টক নেই। এখানে প্রকৃত বর্তমান পরিমাণ লিখলে সেটি প্রাথমিক স্টক হিসেবে সংরক্ষিত হবে।"
      : "এখানে মোট প্রকৃত স্টক লিখবে। কম হলে পুরোনো ব্যাচ থেকে আগে কমবে। বেশি হলে সংশোধনী ব্যাচ তৈরি হবে।"
  );

  const actions = createElement("div", "cm-actions");
  const saveButton = createElement(
    "button",
    "",
    initialStock ? "প্রাথমিক স্টক সংরক্ষণ" : "সংশোধন সংরক্ষণ"
  );
  saveButton.type = "submit";

  const cancelButton = createElement("button", "cancel", "বাতিল");
  cancelButton.type = "button";
  cancelButton.addEventListener("click", () => closeModal());

  actions.append(saveButton, cancelButton);
  form.append(qtyLabel, reasonLabel, note, actions);

  form.addEventListener("submit", event => {
    event.preventDefault();

    const newQty = Number(qtyInput.value);

    if (!Number.isFinite(newQty) || newQty < 0) {
      alert("সঠিক স্টক সংখ্যা লিখুন।");
      return;
    }

    const products = getProducts();
    const index = products.findIndex(
      item => item.productId === product.productId
    );

    if (index === -1) {
      alert("পণ্যটি পাওয়া যায়নি।");
      closeModal();
      return;
    }

    const item = products[index];

    if (!Array.isArray(item.batches)) item.batches = [];
    if (!Array.isArray(item.stockHistory)) item.stockHistory = [];

    const oldQty = getStock(item);
    const difference = newQty - oldQty;

    if (difference === 0) {
      alert("স্টকে কোনো পরিবর্তন নেই।");
      return;
    }

    if (difference > 0) {
      const opening = oldQty === 0 && item.batches.length === 0;

      const cost = getAverageCost(item) ||
        Math.max(0, Number(item.purchasePrice) || 0);

      const batch = {
        batchId: makeId(),
        qty: difference,
        cost,
        date: today(),
        supplier: opening ? "প্রাথমিক স্টক" : "স্টক সংশোধন",
        opening,
        adjustment: !opening,
        createdAt: new Date().toISOString()
      };

      item.batches.push(batch);

      item.stockHistory.push({
        type: opening ? "opening" : "adjust",
        oldQty,
        newQty,
        difference,
        date: today(),
        note: reasonInput.value.trim()
      });

    } else {
      let remaining = Math.abs(difference);

      item.batches.sort((a, b) =>
        String(a.date || "").localeCompare(String(b.date || ""))
      );

      for (const batch of item.batches) {
        if (remaining <= 0) break;

        const available = Math.max(0, Number(batch.qty) || 0);
        const take = Math.min(available, remaining);

        batch.qty = available - take;
        remaining -= take;
      }

      item.batches = item.batches.filter(
        batch => Number(batch.qty) > 0
      );

      item.stockHistory.push({
        type: "adjust",
        oldQty,
        newQty,
        difference,
        date: today(),
        note: reasonInput.value.trim()
      });
    }

    if (saveProducts(products)) {
      closeModal();
      renderProducts();
      alert(
        initialStock
          ? "প্রাথমিক স্টক সফলভাবে সংরক্ষিত হয়েছে!"
          : "স্টক সংশোধন সফল হয়েছে!"
      );
    }
  });

  dialog.append(info, form, backButton);
}

/* BATCH HISTORY */

function showBatchHistory(product) {
  const backButton = openModal("মালের চালান / ব্যাচ ইতিহাস");
  const batches = getBatches(product);

  if (!batches.length) {
    dialog.appendChild(createElement(
      "div",
      "cm-note",
      "এখনো কোনো মাল যোগ করা হয়নি। স্টক সংশোধন থেকে প্রাথমিক স্টক যোগ করতে পারবে।"
    ));
  }

  batches.forEach((batch, index) => {
    const box = createElement("div", "cm-batch");

    box.append(
      createElement(
        "strong",
        "",
        (batch.opening ? "প্রাথমিক স্টক" : "ব্যাচ " + (index + 1))
      ),
      createElement("div", "", "তারিখ: " + (batch.date || "নেই")),
      createElement("div", "", "পরিমাণ: " + batch.qty + " " + (product.unit || "")),
      createElement("div", "", "প্রতি এককের ক্রয়মূল্য: " + money(batch.cost)),
      createElement("div", "", "মোট ক্রয়মূল্য: " +
        money(Number(batch.qty) * Number(batch.cost))),
      createElement("div", "", "সরবরাহকারী: " + (batch.supplier || "দেওয়া হয়নি"))
    );

    dialog.appendChild(box);
  });

  const history = product.stockHistory || [];

  if (history.length) {
    dialog.appendChild(createElement("h3", "", "স্টক পরিবর্তনের রেকর্ড"));

    history.slice().reverse().forEach(record => {
      let description = "";

      if (record.type === "add") {
        description = "মাল যোগ: +" + record.qty;
      } else if (record.type === "opening") {
        description = "প্রাথমিক স্টক: +" + record.qty;
      } else {
        description =
          "স্টক সংশোধন: " + record.oldQty +
          " → " + record.newQty;
      }

      dialog.appendChild(createElement(
        "div",
        "cm-detail-row",
        (record.date || "") + " — " +
        description + " — " + (record.note || "")
      ));
    });
  }

  dialog.appendChild(backButton);
}

/* PRODUCT DETAILS */

function showDetails(product) {
  const backButton = openModal("পণ্যের বিস্তারিত");

  if (product.photo) {
    const image = createElement("img", "cm-detail-image");
    image.src = product.photo;
    image.alt = product.name || "পণ্যের ছবি";
    dialog.appendChild(image);
  }

  const stock = getStock(product);
  const stockBox = createElement("div", "cm-stock-box");

  stockBox.append(
    createElement("div", "", "বর্তমান মোট স্টক"),
    createElement(
      "div",
      "cm-stock-number",
      stock + " " + (product.unit || "একক")
    ),
    createElement(
      "div",
      "",
      "গড় ক্রয়মূল্য: " + money(getAverageCost(product))
    )
  );

  dialog.appendChild(stockBox);

  const details = [
    ["পণ্যের নাম", product.name],
    ["Product ID", product.productId],
    ["ক্যাটাগরি", product.category],
    ["একক", product.unit],
    ["কোম্পানি", product.company],
    ["ব্র্যান্ড", product.brand],
    ["ওজন", product.weight],
    ["দোকানের সিরিয়াল", product.shopSerial],
    ["কোম্পানি কোড", product.companyCode],
    ["বারকোড", product.barcode],
    ["নির্ধারিত ক্রয়মূল্য", product.purchasePrice],
    ["বিক্রয় মূল্য", product.salePrice],
    ["বিবরণ", product.description],
    ["নিবন্ধনের তারিখ", product.createdAt]
  ];

  details.forEach(([label, value]) => {
    dialog.appendChild(createElement(
      "div",
      "cm-detail-row",
      label + ": " + (value || "দেওয়া হয়নি")
    ));
  });

  dialog.appendChild(backButton);
}

/* EDIT PRODUCT */

function editProduct(product) {
  const backButton = openModal("পণ্যের তথ্য সম্পাদনা");
  const form = createElement("form");

  const fields = [
    { key: "name", label: "পণ্যের নাম", required: true },
    { key: "category", label: "ক্যাটাগরি", required: true },
    { key: "unit", label: "একক", required: true },
    { key: "company", label: "কোম্পানি" },
    { key: "brand", label: "ব্র্যান্ড" },
    { key: "weight", label: "ওজন / প্যাকেট পরিমাণ" },
    { key: "shopSerial", label: "দোকানের সিরিয়াল" },
    { key: "companyCode", label: "কোম্পানি কোড" },
    { key: "barcode", label: "বারকোড" },
    { key: "purchasePrice", label: "নির্ধারিত ক্রয়মূল্য", type: "number" },
    { key: "salePrice", label: "বিক্রয় মূল্য", type: "number" }
  ];

  const inputs = {};

  fields.forEach(field => {
    const label = createElement("label", "", field.label);
    const input = document.createElement("input");

    input.type = field.type || "text";
    input.value = product[field.key] ?? "";
    input.required = !!field.required;

    if (field.type === "number") {
      input.min = "0";
      input.step = "any";
    }

    label.appendChild(input);
    form.appendChild(label);
    inputs[field.key] = input;
  });

  const descriptionLabel = createElement("label", "", "বিবরণ");
  const description = document.createElement("textarea");
  description.value = product.description || "";
  descriptionLabel.appendChild(description);
  form.appendChild(descriptionLabel);

  form.appendChild(createElement(
    "div",
    "cm-note",
    "এখানে পণ্যের সাধারণ তথ্য পরিবর্তন হবে। আগের ব্যাচের ক্রয়মূল্য ও পরিমাণ পরিবর্তন হবে না।"
  ));

  const actions = createElement("div", "cm-actions");
  const saveButton = createElement("button", "", "পরিবর্তন সংরক্ষণ");
  saveButton.type = "submit";

  const cancelButton = createElement("button", "cancel", "বাতিল");
  cancelButton.type = "button";
  cancelButton.addEventListener("click", () => closeModal());

  actions.append(saveButton, cancelButton);
  form.appendChild(actions);

  form.addEventListener("submit", event => {
    event.preventDefault();

    const products = getProducts();
    const index = products.findIndex(
      item => item.productId === product.productId
    );

    if (index === -1) {
      alert("পণ্যটি খুঁজে পাওয়া যায়নি।");
      closeModal();
      return;
    }

    fields.forEach(field => {
      products[index][field.key] = inputs[field.key].value.trim();
    });

    products[index].description = description.value.trim();

    if (saveProducts(products)) {
      closeModal();
      renderProducts();
      alert("পণ্যের তথ্য আপডেট হয়েছে!");
    }
  });

  dialog.append(form, backButton);
}

/* DELETE PRODUCT */

function deleteProduct(product) {
  const confirmed = confirm(
    "আপনি কি নিশ্চিত যে এই পণ্যটি এবং এর স্টক তথ্য মুছে ফেলতে চান?\n\n" +
    (product.name || "পণ্যের নাম নেই") +
    "\nID: " + (product.productId || "নেই")
  );

  if (!confirmed) return;

  const products = getProducts();

  const index = products.findIndex(
    item => item.productId === product.productId
  );

  if (index === -1) {
    alert("পণ্যটি খুঁজে পাওয়া যায়নি।");
    return;
  }

  products.splice(index, 1);

  if (saveProducts(products)) {
    renderProducts();
    alert("পণ্যটি মুছে ফেলা হয়েছে।");
  }
}

/* RENDER STORAGE */

function renderProducts() {
  const products = getProducts();
  const keyword = searchProduct.value.trim().toLowerCase();

  const filtered = products.filter(product => {
    const name = (product.name || "").toLowerCase();
    const id = (product.productId || "").toLowerCase();
    const barcode = (product.barcode || "").toLowerCase();

    return name.includes(keyword) ||
      id.includes(keyword) ||
      barcode.includes(keyword);
  });

  totalProducts.textContent = products.length;
  productList.replaceChildren();

  emptyMessage.hidden = filtered.length !== 0;

  if (products.length === 0) {
    emptyMessage.textContent = "এখনো কোনো পণ্য নিবন্ধন করা হয়নি।";
  } else if (filtered.length === 0) {
    emptyMessage.textContent = "আপনার খোঁজা পণ্যটি পাওয়া যায়নি।";
  }

  filtered.forEach(product => {
    const card = createElement("article", "product-card");

    const image = createElement("img", "product-image");
    image.alt = product.name || "পণ্যের ছবি";

    if (product.photo) image.src = product.photo;
    else image.alt = "ছবি দেওয়া হয়নি";

    const info = createElement("div", "product-info");

    const name = createElement("h3", "", product.name || "নাম নেই");

    const id = createElement(
      "p",
      "product-id",
      "ID: " + (product.productId || "নেই")
    );

    const category = createElement(
      "p", "", "ক্যাটাগরি: " + (product.category || "নেই")
    );

    const unit = createElement(
      "p", "", "একক: " + (product.unit || "নেই")
    );

    const stock = getStock(product);

    const stockLabel = createElement(
      "div",
      "cm-stock-label",
      "স্টক: " + stock + " " + (product.unit || "একক")
    );

    const price = createElement(
      "p",
      "",
      "গড় ক্রয়মূল্য: " + money(getAverageCost(product))
    );

    const actions = createElement("div", "cm-actions-list");

    const buttons = [
      ["বিস্তারিত", "cm-view-btn", () => showDetails(product)],
      ["মাল যোগ", "cm-add-btn", () => addStock(product)],
      ["ব্যাচ ইতিহাস", "cm-history-btn", () => showBatchHistory(product)],
      ["স্টক সংশোধন", "cm-adjust-btn", () => adjustStock(product)],
      ["সম্পাদনা", "cm-edit-btn", () => editProduct(product)],
      ["মুছুন", "cm-delete-btn", () => deleteProduct(product)]
    ];

    buttons.forEach(([label, className, action]) => {
      const button = createElement("button", className, label);
      button.type = "button";
      button.addEventListener("click", action);
      actions.appendChild(button);
    });

    info.append(name, id, category, unit, stockLabel, price, actions);
    card.append(image, info);
    productList.appendChild(card);
  });
}

/* START */

migrateLegacyStock();

searchProduct.addEventListener("input", renderProducts);

renderProducts();

window.addEventListener("pageshow", renderProducts);
