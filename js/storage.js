
/* CASH MANAGER - STORAGE CONTROL */

const mainPanel = document.getElementById("mainStorePanel");
const reservedPanel = document.getElementById("reservedStorePanel");
const transferPanel = document.getElementById("transferPanel");

function CMClosePanels() {
  mainPanel.hidden = true;
  reservedPanel.hidden = true;
  transferPanel.hidden = true;
}

function CMOpenStore(type) {
  CMClosePanels();

  if (type === "main") {
    mainPanel.hidden = false;
    document.getElementById("mainStoreProducts").textContent =
      "মেইন স্টোরের হিসাব সংযুক্ত করার অপেক্ষায়।";
  }

  if (type === "reserved") {
    reservedPanel.hidden = false;
    document.getElementById("reservedStoreProducts").textContent =
      "সংরক্ষিত স্টোরের নিরাপদ হিসাব সংযুক্ত করার অপেক্ষায়।";
  }
}

function CMOpenTransfer() {
  CMClosePanels();
  transferPanel.hidden = false;

  document.getElementById("transferPreview").textContent = "";
}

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

