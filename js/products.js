
/* CASH MANAGER - Saved Products Manager */

const productList = document.getElementById("productList");
const totalProducts = document.getElementById("totalProducts");
const searchProduct = document.getElementById("searchProduct");
const emptyMessage = document.getElementById("emptyMessage");

function getProducts() {
  try {
    return JSON.parse(localStorage.getItem("cm_products") || "[]");
  } catch (error) {
    return [];
  }
}

function saveProducts(products) {
  try {
    localStorage.setItem("cm_products", JSON.stringify(products));
    return true;
  } catch (error) {
    alert("পণ্য সংরক্ষণ করা যায়নি।");
    return false;
  }
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/* MODAL DESIGN */
const modalStyle = document.createElement("style");
modalStyle.textContent = `
.cm-modal{
 position:fixed;inset:0;z-index:9999;
 background:#071c3dcc;display:flex;
 align-items:center;justify-content:center;
 padding:14px;
}
.cm-modal[hidden]{display:none!important}
.cm-dialog{
 width:100%;max-width:450px;max-height:90dvh;
 overflow-y:auto;background:#fff;border-radius:18px;
 padding:18px;color:#09285f;
 box-shadow:0 10px 35px #001b5140;
}
.cm-dialog h2{margin:0 0 15px;font-size:21px}
.cm-dialog label{
 display:block;font-weight:700;margin-top:11px;
 font-size:14px;
}
.cm-dialog input,.cm-dialog textarea{
 width:100%;padding:11px;margin-top:5px;
 border:1px solid #cbdaf0;border-radius:9px;
 font:inherit;color:#09285f;background:#f8fbff;
}
.cm-dialog textarea{min-height:75px;resize:vertical}
.cm-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:17px}
.cm-actions button{
 flex:1;min-width:90px;padding:11px 8px;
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
 width:100%;max-height:210px;object-fit:contain;
 border-radius:12px;background:#f1f6ff;margin-bottom:12px;
}
.product-actions{
 display:flex;gap:7px;flex-wrap:wrap;margin-top:10px;
}
.product-actions button{
 flex:1;min-width:75px;padding:9px 5px;
 border:0;border-radius:8px;color:white;
 font-weight:700;font-size:13px;
}
.cm-view-btn{background:#0866df}
.cm-edit-btn{background:#08a957}
.cm-delete-btn{background:#dc263e}
`;
document.head.appendChild(modalStyle);

/* CREATE MODAL */
const modal = createElement("div", "cm-modal");
modal.hidden = true;

const dialog = createElement("div", "cm-dialog");
modal.appendChild(dialog);
document.body.appendChild(modal);

function closeModal() {
  modal.hidden = true;
  dialog.replaceChildren();
}

function openModal(title) {
  dialog.replaceChildren();
  dialog.appendChild(createElement("h2", "", title));

  const closeButton = createElement("button", "cancel", "বন্ধ করুন");
  closeButton.type = "button";
  closeButton.style.cssText =
    "width:100%;padding:10px;border:0;border-radius:9px;background:#64748b;color:white;font-weight:700;margin-top:14px";

  closeButton.addEventListener("click", closeModal);

  modal.hidden = false;
  return closeButton;
}

modal.addEventListener("click", event => {
  if (event.target === modal) closeModal();
});

/* PRODUCT DETAILS */
function showDetails(product) {
  const closeButton = openModal("পণ্যের বিস্তারিত");

  if (product.photo) {
    const image = createElement("img", "cm-detail-image");
    image.src = product.photo;
    image.alt = product.name || "পণ্যের ছবি";
    dialog.appendChild(image);
  }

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
    ["ক্রয় মূল্য", product.purchasePrice],
    ["বিক্রয় মূল্য", product.salePrice],
    ["বিবরণ", product.description],
    ["নিবন্ধনের তারিখ", product.createdAt]
  ];

  details.forEach(([label, value]) => {
    const row = createElement(
      "div",
      "cm-detail-row",
      label + ": " + (value || "দেওয়া হয়নি")
    );
    dialog.appendChild(row);
  });

  dialog.appendChild(closeButton);
}

/* EDIT PRODUCT */
function editProduct(product) {
  const closeButton = openModal("পণ্যের তথ্য সম্পাদনা");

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
    { key: "purchasePrice", label: "ক্রয় মূল্য", type: "number" },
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

  const actions = createElement("div", "cm-actions");

  const saveButton = createElement("button", "", "পরিবর্তন সংরক্ষণ");
  saveButton.type = "submit";

  const cancelButton = createElement("button", "cancel", "বাতিল");
  cancelButton.type = "button";
  cancelButton.addEventListener("click", closeModal);

  actions.append(saveButton, cancelButton);
  form.appendChild(actions);

  form.addEventListener("submit", event => {
    event.preventDefault();

    const products = getProducts();

    const index = products.findIndex(item =>
      item.productId === product.productId
    );

    if (index === -1) {
      alert("পণ্যটি খুঁজে পাওয়া যায়নি।");
      closeModal();
      renderProducts();
      return;
    }

    fields.forEach(field => {
      products[index][field.key] = inputs[field.key].value.trim();
    });

    products[index].description = description.value.trim();

    // Product ID, ছবি ও নিবন্ধনের তারিখ অপরিবর্তিত থাকবে।

    if (saveProducts(products)) {
      closeModal();
      renderProducts();
      alert("পণ্যের তথ্য সফলভাবে আপডেট হয়েছে!");
    }
  });

  dialog.appendChild(form);
  dialog.appendChild(closeButton);
}

/* DELETE PRODUCT */
function deleteProduct(product) {
  const confirmed = confirm(
    "আপনি কি নিশ্চিত যে এই পণ্যটি মুছে ফেলতে চান?\n\n" +
    (product.name || "পণ্যের নাম নেই") +
    "\nID: " + (product.productId || "নেই")
  );

  if (!confirmed) return;

  const products = getProducts();

  const index = products.findIndex(item =>
    item.productId === product.productId
  );

  if (index === -1) {
    alert("পণ্যটি খুঁজে পাওয়া যায়নি।");
    renderProducts();
    return;
  }

  products.splice(index, 1);

  if (saveProducts(products)) {
    renderProducts();
    alert("পণ্যটি মুছে ফেলা হয়েছে।");
  }
}

/* RENDER PRODUCTS */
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
    emptyMessage.textContent =
      "এখনো কোনো পণ্য নিবন্ধন করা হয়নি।";
  } else if (filtered.length === 0) {
    emptyMessage.textContent =
      "আপনার খোঁজা পণ্যটি পাওয়া যায়নি।";
  }

  filtered.forEach(product => {
    const card = createElement("article", "product-card");

    const image = createElement("img", "product-image");
    image.alt = product.name || "পণ্যের ছবি";

    if (product.photo) {
      image.src = product.photo;
    } else {
      image.alt = "ছবি দেওয়া হয়নি";
    }

    const info = createElement("div", "product-info");

    const name = createElement("h3", "", product.name || "নাম নেই");

    const id = createElement(
      "p",
      "product-id",
      "ID: " + (product.productId || "নেই")
    );

    const category = createElement(
      "p",
      "",
      "ক্যাটাগরি: " + (product.category || "নেই")
    );

    const unit = createElement(
      "p",
      "",
      "একক: " + (product.unit || "নেই")
    );

    const actions = createElement("div", "product-actions");

    const detailsButton = createElement(
      "button", "cm-view-btn", "বিস্তারিত"
    );

    const editButton = createElement(
      "button", "cm-edit-btn", "সম্পাদনা"
    );

    const deleteButton = createElement(
      "button", "cm-delete-btn", "মুছুন"
    );

    detailsButton.type = "button";
    editButton.type = "button";
    deleteButton.type = "button";

    detailsButton.addEventListener("click", () => showDetails(product));
    editButton.addEventListener("click", () => editProduct(product));
    deleteButton.addEventListener("click", () => deleteProduct(product));

    actions.append(detailsButton, editButton, deleteButton);

    info.append(name, id, category, unit, actions);
    card.append(image, info);
    productList.append(card);
  });
}

searchProduct.addEventListener("input", renderProducts);

renderProducts();

window.addEventListener("pageshow", renderProducts);
