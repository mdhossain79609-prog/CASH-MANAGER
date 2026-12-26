
/* CASH MANAGER - STORAGE CONTROL */

const mainPanel = document.getElementById("mainStorePanel");
const reservedPanel = document.getElementById("reservedStorePanel");
const transferPanel = document.getElementById("transferPanel");

// পণ্যের তালিকা সংগ্রহ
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

// নিরাপদে পণ্যের তালিকা দেখানো
function CMRenderStore(type) {
  const products = CMGetStorageProducts();

  const targetId =
    type === "main"
      ? "mainStoreProducts"
      : "reservedStoreProducts";

  const container = document.getElementById(targetId);

  if (!container) return;

  container.replaceChildren();

  const filteredProducts = products.filter(product =>
    product.storeLocation === type
  );

  const heading = document.createElement("h3");
  heading.textContent =
    type === "main" ? "মেইন স্টোরের পণ্য" : "সংরক্ষিত স্টোরের পণ্য";

  container.appendChild(heading);

  const count = document.createElement("p");
  count.textContent =
    "নিবন্ধিত পণ্য: " + filteredProducts.length + " টি";

  container.appendChild(count);

  if (filteredProducts.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "এই স্টোরে এখনো কোনো পণ্য নিবন্ধিত হয়নি।";
    container.appendChild(empty);
    return;
  }

  filteredProducts.forEach(product => {
    const card = document.createElement("div");
    card.className = "storage-product-card";

    const name = document.createElement("h4");
    name.textContent = product.name || "নাম নেই";

    const id = document.createElement("p");
    id.textContent = "Product ID: " + (product.productId || "নেই");

    const category = document.createElement("p");
    category.textContent =
      "ক্যাটাগরি: " + (product.category || "নেই");

    const unit = document.createElement("p");
    unit.textContent =
      "একক: " + (product.unit || "নেই");

    card.append(name, id, category, unit);
    container.appendChild(card);
  });
}

// প্যানেল বন্ধ
function CMClosePanels() {
  mainPanel.hidden = true;
  reservedPanel.hidden = true;
  transferPanel.hidden = true;
}

// স্টোর খোলা
function CMOpenStore(type) {
  CMClosePanels();

  if (type === "main") {
    mainPanel.hidden = false;
    CMRenderStore("main");
  }

  if (type === "reserved") {
    reservedPanel.hidden = false;
    CMRenderStore("reserved");
  }
}

// হস্তান্তর প্যানেল খোলা
function CMOpenTransfer() {
  CMClosePanels();

  transferPanel.hidden = false;

  document.getElementById("transferPreview").textContent = "";
}

// হস্তান্তরের খসড়া ভাউচার
function CMPrepareTransfer() {
  const from = document.getElementById("transferFrom").value;
  const to = document.getElementById("transferTo").value;
  const product = document.getElementById("transferProduct").value;
  const qty = Number(document.getElementById("transferQty").value);

  const preview = document.getElementById("transferPreview");

  preview.textContent = "";

  if (from === to) {
    preview.textContent =
      "একই স্টোরে হস্তান্তর করা যাবে না।";
    return;
  }

  if (!product) {
    preview.textContent =
      "আগে একটি পণ্য নির্বাচন করুন।";
    return;
  }

  if (!Number.isInteger(qty) || qty <= 0) {
    preview.textContent =
      "সঠিক পণ্যের পরিমাণ লিখুন।";
    return;
  }

  const voucher = document.createElement("div");
  voucher.className = "transfer-voucher";

  const title = document.createElement("h3");
  title.textContent = "হস্তান্তরের খসড়া ভাউচার";

  const details = document.createElement("p");
  details.textContent =
    "যেখান থেকে: " + from +
    " | যেখানে: " + to +
    " | পণ্য: " + product +
    " | পরিমাণ: " + qty;

  const warning = document.createElement("p");
  warning.textContent =
    "এটি শুধু পরীক্ষামূলক খসড়া। এখনো কোনো স্টক পরিবর্তন হয়নি।";

  voucher.append(title, details, warning);
  preview.appendChild(voucher);
}

CMClosePanels();
