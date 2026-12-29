
/* CASH MANAGER
   IMAGE PRODUCT SCANNER
   Front Camera + Local Image Matching
*/

const video = document.getElementById("cameraVideo");
const startBtn = document.getElementById("startScanner");
const stopBtn = document.getElementById("stopScanner");
const statusText = document.getElementById("scannerStatus");
const cameraMessage = document.getElementById("cameraMessage");
const matchedBox = document.getElementById("matchedProduct");
const confirmBtn = document.getElementById("confirmProduct");

const quantityInput = document.getElementById("saleQuantity");
const rateInput = document.getElementById("saleRate");
const totalText = document.getElementById("totalAmount");
const cashInput = document.getElementById("cashAmount");
const dueInput = document.getElementById("dueAmount");
const ledgerInput = document.getElementById("ledgerNumber");
const saveBtn = document.getElementById("saveSale");

let cameraStream = null;
let scanTimer = null;
let wakeLock = null;
let currentProduct = null;
let cart = [];
let scanBusy = false;
let candidateProductId = null;
let candidateCount = 0;
const canvas = document.createElement("canvas");
canvas.width = 120;
canvas.height = 120;

const ctx = canvas.getContext("2d", {
  willReadFrequently: true
});

function getProducts() {
  try {
    return JSON.parse(
      localStorage.getItem("cm_products") || "[]"
    );
  } catch {
    return [];
  }
}

function saveProducts(products) {
  localStorage.setItem(
    "cm_products",
    JSON.stringify(products)
  );
}

function getSales() {
  try {
    return JSON.parse(
      localStorage.getItem("cm_sales") || "[]"
    );
  } catch {
    return [];
  }
}

function getStock(product) {
  return (product.batches || []).reduce(
    (sum, batch) =>
      sum + Math.max(0, Number(batch.qty) || 0),
    0
  );
}

/* IMAGE FEATURE EXTRACTION */

function getImageFeature(source) {
  ctx.clearRect(0, 0, 120, 120);

  ctx.drawImage(source, 0, 0, 120, 120);

  const pixels = ctx.getImageData(
    0, 0, 120, 120
  ).data;

  const features = [];

  for (let cellY = 0; cellY < 2; cellY++) {
    for (let cellX = 0; cellX < 2; cellX++) {

      const hist = [
        new Array(8).fill(0),
        new Array(8).fill(0),
        new Array(8).fill(0)
      ];

      let count = 0;

      for (
        let y = cellY * 60;
        y < (cellY + 1) * 60;
        y += 3
      ) {
        for (
          let x = cellX * 60;
          x < (cellX + 1) * 60;
          x += 3
        ) {

          const index = (y * 120 + x) * 4;

          const r = pixels[index];
          const g = pixels[index + 1];
          const b = pixels[index + 2];

          hist[0][Math.floor(r / 32)]++;
          hist[1][Math.floor(g / 32)]++;
          hist[2][Math.floor(b / 32)]++;

          count++;
        }
      }

      hist.forEach(channel => {
        channel.forEach(value => {
          features.push(value / count);
        });
      });
    }
  }

  return features;
}


function compareFeatures(a, b) {
  if (!a || !b || a.length !== b.length) {
    return 0;
  }

  let similarity = 0;

  for (let i = 0; i < a.length; i++) {
    similarity += Math.min(a[i], b[i]);
  }

  // ১২টি রঙের হিস্টোগ্রামের মোট মিল
  return Math.min(1, similarity / 12);
}


function loadImage(src) {
  return new Promise((resolve, reject) => {
    if (!src) {
      reject(new Error("ছবি নেই"));
      return;
    }

    const img = new Image();

    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/* PREPARE STORAGE IMAGES */

async function prepareProducts() {
  const products = getProducts();
  const prepared = [];

  if (!window.CMImageAI || !window.CMImageAI.ready) {
    throw new Error("AI মডেল এখনো প্রস্তুত নয়।");
  }

  for (const product of products) {
    if (!product.photo) continue;

    try {
      const img = await loadImage(product.photo);
      const feature = window.CMImageAI.getEmbedding(img);

      prepared.push({
        product,
        feature
      });

    } catch (error) {
      console.log("AI ছবি প্রস্তুত করতে পারেনি:", product.name);
    }
  }

  return prepared;
}


/* START IMAGE SCANNER - UPDATED */

async function startScanner() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "এই ব্রাউজারে ক্যামেরা সুবিধা পাওয়া যাচ্ছে না। HTTPS ব্যবহার করুন।"
      );
    }

    startBtn.disabled = true;
    stopBtn.disabled = true;

    statusText.textContent = "প্রস্তুত হচ্ছে";
    cameraMessage.textContent = "AI মডেল প্রস্তুত হচ্ছে...";

    /* Load AI model automatically */
    if (!window.CMImageAI) {
      throw new Error("AI Image Engine পাওয়া যায়নি।");
    }

    const aiReady = await window.CMImageAI.load();

    if (!aiReady || !window.CMImageAI.ready) {
      throw new Error(
        "AI প্রস্তুত হয়নি। ম্যানুয়াল পদ্ধতি ব্যবহার করুন।"
      );
    }

    cameraMessage.textContent =
      "স্টোরেজের পণ্যের ছবি প্রস্তুত হচ্ছে...";

    const products = await prepareProducts();

    if (products.length === 0) {
      throw new Error(
        "স্টোরেজে কোনো ব্যবহারযোগ্য পণ্যের ছবি পাওয়া যায়নি।"
      );
    }

    /* Start front camera */
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 }
      }
    });

    video.srcObject = cameraStream;

    await new Promise((resolve, reject) => {
      if (video.readyState >= 2) {
        resolve();
        return;
      }

      video.onloadedmetadata = () => resolve();

      video.onerror = () => {
        reject(new Error("ক্যামেরার ভিডিও চালু হয়নি।"));
      };
    });

    await video.play();

    statusText.textContent = "চালু";
    cameraMessage.textContent =
      "পণ্য ক্যামেরার সামনে ধরুন";

    startBtn.disabled = true;
    stopBtn.disabled = false;

    /* Keep screen awake */
    if ("wakeLock" in navigator) {
      try {
        wakeLock = await navigator.wakeLock.request("screen");
      } catch (error) {
        console.log("Screen wake lock unavailable");
      }
    }

    stopScanningTimer();

    scanTimer = setInterval(() => {
      scanProduct(products);
    }, 700);

  } catch (error) {
    console.error("Scanner Start Error:", error);

    alert(
      "স্ক্যানার চালু করা যায়নি:\n" +
      (error.message || "অজানা সমস্যা")
    );

    stopScanner();
  }
}

/* AUTOMATIC IMAGE SCANNING */

async function scanProduct(preparedProducts) {
  if (
    scanBusy ||
    !video.videoWidth ||
    !video.videoHeight ||
    currentProduct
  ) {
    return;
  }

  scanBusy = true;

  try {
    const liveFeature =
      window.CMImageAI.getEmbedding(video);

    const results = preparedProducts
      .map(item => ({
        product: item.product,
        score: window.CMImageAI.similarity(
          liveFeature,
          item.feature
        )
      }))
      .sort((a, b) => b.score - a.score);

    const best = results[0];
    const second = results[1];

    if (!best) return;

    cameraMessage.textContent =
      "পণ্য পরীক্ষা হচ্ছে: " +
      best.product.name +
      " | মিল: " +
      (best.score * 100).toFixed(1) + "%";

    const reliableMatch =
  best.score >= 0.30 &&
  (!second || best.score - second.score >= 0.03);
    if (!reliableMatch) {
      candidateProductId = null;
      candidateCount = 0;
      return;
    }

    if (candidateProductId === best.product.productId) {
      candidateCount++;
    } else {
      candidateProductId = best.product.productId;
      candidateCount = 1;
    }

    // পরপর তিনটি ফ্রেমে একই পণ্য মিলতে হবে
    if (candidateCount < 3) return;

    currentProduct = best.product;

    matchedBox.innerHTML = `
      <strong>${escapeText(best.product.name)}</strong>
      <p>Product ID: ${escapeText(best.product.productId || "")}</p>
      <p>বিক্রয় দর: ৳ ${Number(best.product.salePrice || 0).toFixed(2)}</p>
      <p>AI মিলের স্কোর: ${(best.score * 100).toFixed(1)}%</p>
      <p>পরপর ৩টি ফ্রেমে মিল পাওয়া গেছে।</p>
    `;

    rateInput.value = Number(best.product.salePrice || 0);

    confirmBtn.disabled = false;

    cameraMessage.textContent =
      "পণ্য শনাক্ত হয়েছে — নিশ্চিত করুন";

    stopScanningTimer();

  } catch (error) {
    console.log("AI scanning error:", error);
  } finally {
    scanBusy = false;
  }
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function stopScanningTimer() {
  clearInterval(scanTimer);
  scanTimer = null;
}

/* CONFIRM PRODUCT */

function confirmProductToCart() {
  if (!currentProduct) return;

  const product = currentProduct;
  const quantity = Number(quantityInput.value);
  const rate = Number(rateInput.value);

  if (!Number.isFinite(quantity) || quantity <= 0) {
    alert("সঠিক পরিমাণ লিখুন।");
    return;
  }

  if (!Number.isFinite(rate) || rate < 0) {
    alert("সঠিক বিক্রয় দর লিখুন।");
    return;
  }

  const stock = getStock(product);

  const alreadyAdded = cart
    .filter(item => item.productId === product.productId)
    .reduce((sum, item) => sum + item.quantity, 0);

  if (alreadyAdded + quantity > stock) {
    alert("স্টোরেজে পর্যাপ্ত পণ্য নেই।");
    return;
  }

  const existing = cart.find(
    item => item.productId === product.productId
  );

  if (existing) {
    existing.quantity += quantity;
    existing.rate = rate;
  } else {
    cart.push({
      productId: product.productId,
      productName: product.name,
      unit: product.unit || "",
      quantity,
      rate
    });
  }

  currentProduct = null;
  confirmBtn.disabled = true;
  candidateProductId = null;
  candidateCount = 0;
  matchedBox.textContent =
    "পণ্য বিক্রয়ের তালিকায় যোগ হয়েছে।";

  quantityInput.value = 1;
  rateInput.value = "";

  cameraMessage.textContent =
    "পরবর্তী পণ্য ক্যামেরার সামনে ধরুন";

  renderCart();
  startScanningAgain();
}

/* CART DISPLAY */

function renderCart() {
  let panel = document.getElementById("scanCart");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "scanCart";
    panel.className = "product-section";

    const calculation = document.querySelector(
      ".calculation-section"
    );

    calculation.parentNode.insertBefore(
      panel,
      calculation
    );
  }

  if (cart.length === 0) {
    panel.innerHTML = "<h2>বিক্রয়ের তালিকা খালি</h2>";
  } else {
    panel.innerHTML = `
      <h2>যোগ করা পণ্য (${cart.length})</h2>
      ${cart.map((item, index) => `
        <div style="padding:10px;border-bottom:1px solid #ddd">
          <strong>${escapeText(item.productName)}</strong>
          <p>পরিমাণ: ${item.quantity} ${escapeText(item.unit)}</p>
          <p>দর: ৳ ${item.rate.toFixed(2)}</p>
          <p>মোট: ৳ ${(item.quantity * item.rate).toFixed(2)}</p>
          <button data-remove="${index}"
            style="background:#ffe4e4;color:#a00">
            বাদ দিন
          </button>
        </div>
      `).join("")}
    `;
  }

  panel.querySelectorAll("[data-remove]").forEach(button => {
    button.addEventListener("click", () => {
      cart.splice(Number(button.dataset.remove), 1);
      renderCart();
    });
  });

  updateTotals();
}

function updateTotals() {
  const total = cart.reduce(
    (sum, item) => sum + item.quantity * item.rate,
    0
  );

  const cash = Math.min(
    total,
    Math.max(0, Number(cashInput.value) || 0)
  );

  totalText.textContent = "৳ " + total.toFixed(2);
  dueInput.value = (total - cash).toFixed(2);

  saveBtn.disabled = cart.length === 0;
}

/* SAVE SALE AND DEDUCT STOCK */

function saveSale() {
  if (cart.length === 0) return;

  const products = getProducts();
  const sales = getSales();

  const total = cart.reduce(
    (sum, item) => sum + item.quantity * item.rate,
    0
  );

  const paid = Number(cashInput.value) || 0;

  if (paid < 0 || paid > total) {
    alert("নগদের পরিমাণ সঠিক নয়।");
    return;
  }

  const allocations = [];

  // আগে সব পণ্যের স্টক যাচাই
  for (const item of cart) {
    const product = products.find(
      p => p.productId === item.productId
    );

    if (!product || getStock(product) < item.quantity) {
      alert(item.productName + " পণ্যের স্টক পর্যাপ্ত নেই।");
      return;
    }
  }

  // FIFO অনুযায়ী স্টক কমানো
  for (const item of cart) {
    const product = products.find(
      p => p.productId === item.productId
    );

    const batches = [...(product.batches || [])]
      .sort((a, b) =>
        String(a.date || "").localeCompare(
          String(b.date || "")
        )
      );

    let remaining = item.quantity;

    for (const batch of batches) {
      if (remaining <= 0) break;

      const available = Math.max(
        0,
        Number(batch.qty) || 0
      );

      const used = Math.min(available, remaining);

      if (used > 0) {
        batch.qty = available - used;
        remaining -= used;

        allocations.push({
          productId: product.productId,
          batchId: batch.batchId,
          qty: used,
          cost: Number(batch.cost) || 0,
          date: batch.date || "",
          supplier: batch.supplier || ""
        });
      }
    }

    product.stockHistory = product.stockHistory || [];

    product.stockHistory.push({
      type: "sale",
      quantity: item.quantity,
      date: new Date().toISOString(),
      note: "Image Scanner Sale"
    });
  }

  const now = new Date().toISOString();

  const invoice = {
    id: "SALE-" + Date.now(),
    date: now.slice(0, 10),
    createdAt: now,
    items: cart.map(item => ({ ...item })),
    total,
    paid,
    due: total - paid,
    paymentType:
      paid === 0 ? "due" :
      paid === total ? "cash" : "partial",
    allocations,
    note: "টালি খাতা নং: " + ledgerInput.value,
    cancelled: false
  };

  try {
    saveProducts(products);
    sales.push(invoice);

    localStorage.setItem(
      "cm_sales",
      JSON.stringify(sales)
    );

    alert(
      "বিক্রয় সংরক্ষণ হয়েছে।\n" +
      "মোট: ৳ " + total.toFixed(2) +
      "\nনগদ: ৳ " + paid.toFixed(2) +
      "\nবাকি: ৳ " + (total - paid).toFixed(2)
    );

    cart = [];
    currentProduct = null;

    renderCart();
    cashInput.value = 0;
    ledgerInput.value = "";
    matchedBox.textContent = "নতুন পণ্য স্ক্যান করুন।";
    confirmBtn.disabled = true;

    startScanningAgain();

  } catch (error) {
    alert(
      "বিক্রয় সংরক্ষণ করা যায়নি। স্টোরেজ যাচাই করুন।"
    );
  }
}

/* RESUME SCANNING */

async function startScanningAgain() {
  if (!cameraStream) return;

  currentProduct = null;

  const products = await prepareProducts();

  stopScanningTimer();

  scanTimer = setInterval(() => {
    scanProduct(products);
  }, 700);
}

/* STOP CAMERA */

function stopScanner() {
  stopScanningTimer();

  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  video.srcObject = null;

  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }

  candidateProductId = null;
  candidateCount = 0;
  scanBusy = false;
  currentProduct = null;
  confirmBtn.disabled = true;

  statusText.textContent = "বন্ধ";
  cameraMessage.textContent = "ক্যামেরা বন্ধ";

  startBtn.disabled = false;
  stopBtn.disabled = true;
}

/* BUTTON EVENTS */

startBtn.addEventListener("click", startScanner);
stopBtn.addEventListener("click", stopScanner);
confirmBtn.addEventListener("click", confirmProductToCart);
saveBtn.addEventListener("click", saveSale);

quantityInput.addEventListener("input", updateTotals);
rateInput.addEventListener("input", updateTotals);
cashInput.addEventListener("input", updateTotals);

renderCart();

window.addEventListener("pagehide", stopScanner);
