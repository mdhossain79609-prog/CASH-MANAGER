
const PRODUCT_KEY = "cm_products";
const PURCHASE_KEY = "cm_purchases";

const form = document.getElementById("purchaseForm");
const productSelect = document.getElementById("productSelect");
const quantityInput = document.getElementById("quantity");
const priceInput = document.getElementById("purchasePrice");
const totalAmount = document.getElementById("totalAmount");
const paymentType = document.getElementById("paymentType");
const paidArea = document.getElementById("paidArea");

function getProducts() {
  return JSON.parse(localStorage.getItem(PRODUCT_KEY) || "[]");
}

function getPurchases() {
  return JSON.parse(localStorage.getItem(PURCHASE_KEY) || "[]");
}

function money(value) {
  return "৳ " + Number(value || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function loadProducts() {
  const products = getProducts();

  productSelect.innerHTML =
    '<option value="">পণ্য নির্বাচন করুন</option>';

  products.forEach(product => {
    const option = document.createElement("option");
    option.value = product.productId;
    option.textContent =
      product.name + " (" + product.productId + ")";
    productSelect.appendChild(option);
  });
}

function calculateTotal() {
  const quantity = Number(quantityInput.value) || 0;
  const price = Number(priceInput.value) || 0;

  totalAmount.textContent = money(quantity * price);
}

function updateProductInfo() {
  const product = getProducts().find(
    p => p.productId === productSelect.value
  );

  document.getElementById("productInfo").textContent =
    product ? "নির্বাচিত পণ্য: " + product.name : "";
}

function updatePaymentArea() {
  const type = paymentType.value;

  paidArea.hidden = type !== "partial";

  if (type === "cash") {
    document.getElementById("paidAmount").value =
      quantityInput.value && priceInput.value
        ? Number(quantityInput.value) * Number(priceInput.value)
        : "";
  } else if (type === "due") {
    document.getElementById("paidAmount").value = "0";
  }
}

quantityInput.addEventListener("input", () => {
  calculateTotal();
  updatePaymentArea();
});

priceInput.addEventListener("input", () => {
  calculateTotal();
  updatePaymentArea();
});

paymentType.addEventListener("change", updatePaymentArea);
productSelect.addEventListener("change", updateProductInfo);

form.addEventListener("submit", function(event) {
  event.preventDefault();

  const products = getProducts();
  const purchases = getPurchases();

  const product = products.find(
    p => p.productId === productSelect.value
  );

  if (!product) {
    alert("আগে একটি পণ্য নির্বাচন করুন।");
    return;
  }

  const quantity = Number(quantityInput.value);
  const price = Number(priceInput.value);
  const total = quantity * price;

  if (!Number.isFinite(quantity) || quantity <= 0 ||
      !Number.isFinite(price) || price < 0) {
    alert("সঠিক পরিমাণ ও ক্রয়মূল্য লিখুন।");
    return;
  }

  let paid = 0;

  if (paymentType.value === "cash") {
    paid = total;
  } else if (paymentType.value === "partial") {
    paid = Number(document.getElementById("paidAmount").value);

    if (!Number.isFinite(paid) || paid < 0 || paid > total) {
      alert("পরিশোধিত টাকার পরিমাণ সঠিক নয়।");
      return;
    }
  }

  const purchase = {
    id: "PUR-" + Date.now(),
    productId: product.productId,
    productName: product.name,
    quantity,
    unit: product.unit || "",
    purchasePrice: price,
    total,
    paid,
    due: total - paid,
    paymentType: paymentType.value,
    supplier: document.getElementById("supplier").value.trim(),
    date: document.getElementById("purchaseDate").value,
    note: document.getElementById("note").value.trim(),
    createdAt: new Date().toISOString(),
    cancelled: false
  };

  // প্রথমে ক্রয়ের হিসাব সংরক্ষণ
  purchases.push(purchase);
  localStorage.setItem(PURCHASE_KEY, JSON.stringify(purchases));

  // স্টোরেজের ব্যাচে পণ্য যোগ
  if (!Array.isArray(product.batches)) {
    product.batches = [];
  }

  product.batches.push({
    batchId: "BATCH-" + Date.now(),
    type: "purchase",
    quantity,
    remaining: quantity,
    purchasePrice: price,
    date: purchase.date,
    purchaseId: purchase.id
  });

  localStorage.setItem(PRODUCT_KEY, JSON.stringify(products));

  alert("ক্রয় সংরক্ষণ হয়েছে।");

  form.reset();
  document.getElementById("purchaseDate").value =
    new Date().toISOString().slice(0, 10);

  calculateTotal();
  paidArea.hidden = true;

  renderHistory();
  loadProducts();
});

function cancelPurchase(id) {
  const purchases = getPurchases();
  const purchase = purchases.find(p => p.id === id);

  if (!purchase || purchase.cancelled) return;

  const products = getProducts();
  const product = products.find(
    p => p.productId === purchase.productId
  );

  if (!confirm(
    "এই ক্রয়ের সামারি রেকর্ড বাতিল করতে চান? স্টোরেজের হিসাব পরিবর্তন হবে না।"
  )) return;

  purchase.cancelled = true;
  purchase.cancelledAt = new Date().toISOString();

  localStorage.setItem(PURCHASE_KEY, JSON.stringify(purchases));

  renderHistory();
}

function renderHistory() {
  const purchases = getPurchases();
  const today = new Date().toISOString().slice(0, 10);

  const todayPurchases = purchases.filter(
    p => p.date === today && !p.cancelled
  );

  const list = document.getElementById("purchaseHistory");
  list.innerHTML = "";

  let total = 0;

  todayPurchases.forEach(p => {
    total += Number(p.total);

    const item = document.createElement("div");
    item.className = "purchase-item";

    const title = document.createElement("h3");
    title.textContent = p.productName;

    const quantity = document.createElement("p");
    quantity.textContent = "পরিমাণ: " + p.quantity + " " + p.unit;

    const price = document.createElement("p");
    price.textContent = "ক্রয়মূল্য: " + money(p.total);

    const payment = document.createElement("p");
    payment.textContent =
      "পরিশোধ: " + money(p.paid) + " | বাকি: " + money(p.due);

    const cancel = document.createElement("button");
    cancel.className = "cancelBtn";
    cancel.textContent = "সামারি থেকে ক্যানসেল";
    cancel.addEventListener("click", () => cancelPurchase(p.id));

    item.append(title, quantity, price, payment, cancel);
    list.appendChild(item);
  });

  document.getElementById("todayTotal").textContent = money(total);

  document.getElementById("emptyMessage").hidden =
    todayPurchases.length !== 0;
}

document.getElementById("purchaseDate").value =
  new Date().toISOString().slice(0, 10);

loadProducts();
renderHistory();
calculateTotal();
