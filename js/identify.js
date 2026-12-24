
/* CASH MANAGER - Product Identification */

const messageBox = document.getElementById("message");
const cameraPanel = document.getElementById("cameraPanel");
const cameraVideo = document.getElementById("cameraVideo");
const capturedImage = document.getElementById("capturedImage");
const cameraMessage = document.getElementById("cameraMessage");
const productFormPanel = document.getElementById("productFormPanel");
const productForm = document.getElementById("productForm");

let capturedPhotoUrl = null;
let capturedPhotoData = "";

/* Message */
function showMessage(message) {
  messageBox.textContent = message;
  messageBox.hidden = false;
  messageBox.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}

/* Open camera */
function openCamera() {
  cameraPanel.hidden = false;
  productFormPanel.hidden = true;
  capturedImage.hidden = true;
  cameraVideo.hidden = false;

  cameraMessage.textContent = "ক্যামেরা চালু হচ্ছে...";

  if (!window.CMCamera) {
    cameraMessage.textContent = "camera.js ফাইলটি লোড হয়নি।";
    return;
  }

  window.CMCamera.start(cameraVideo)
    .then(() => {
      cameraMessage.textContent = "পণ্যের ছবি তোলার জন্য প্রস্তুত।";
    })
    .catch(error => {
      cameraMessage.textContent =
        "ক্যামেরা চালু হয়নি। অনুমতি ও ব্রাউজার সেটিংস পরীক্ষা করুন।";
      console.error(error);
    });
}

/* Close camera */
function closeCamera() {
  if (window.CMCamera) {
    window.CMCamera.stop();
  }

  cameraPanel.hidden = true;
  cameraVideo.hidden = false;
  capturedImage.hidden = true;
  productFormPanel.hidden = true;
}

/* Resize and prepare photo */
async function preparePhoto(blob) {
  const bitmap = await createImageBitmap(blob);

  const maxSize = 900;
  const scale = Math.min(
    1,
    maxSize / Math.max(bitmap.width, bitmap.height)
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  bitmap.close();

  return new Promise(resolve => {
    canvas.toBlob(result => {
      if (!result) {
        resolve("");
        return;
      }

      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve("");
      reader.readAsDataURL(result);
    }, "image/jpeg", 0.75);
  });
}

/* Capture photo */
document.getElementById("captureBtn").addEventListener("click", async () => {
  try {
    const photo = await window.CMCamera.capture(cameraVideo);

    if (!photo) {
      throw new Error("ছবি তৈরি করা যায়নি");
    }

    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
    }

    capturedPhotoUrl = URL.createObjectURL(photo);
    capturedImage.src = capturedPhotoUrl;

    capturedPhotoData = await preparePhoto(photo);

    capturedImage.hidden = false;
    cameraVideo.hidden = true;

    productFormPanel.hidden = false;
    document.getElementById("retakeBtn").hidden = false;

    cameraMessage.textContent =
      "ছবি তোলা হয়েছে। এখন পণ্যের তথ্য লিখুন।";

  } catch (error) {
    cameraMessage.textContent =
      "সমস্যা: " + (error.message || "অজানা ত্রুটি");
  }
});

/* Retake photo */
document.getElementById("retakeBtn").addEventListener("click", () => {
  productFormPanel.hidden = true;

  if (capturedPhotoUrl) {
    URL.revokeObjectURL(capturedPhotoUrl);
    capturedPhotoUrl = null;
  }

  capturedPhotoData = "";
  openCamera();
});

/* Camera controls */
document.getElementById("closeCamera")
  .addEventListener("click", closeCamera);

document.getElementById("stopCamera")
  .addEventListener("click", closeCamera);

/* Temporary Product ID */
function createProductId() {
  return "CM-" + Date.now() + "-" +
    Math.floor(1000 + Math.random() * 9000);
}

/* Load saved products */
function getProducts() {
  try {
    return JSON.parse(
      localStorage.getItem("cm_products") || "[]"
    );
  } catch (error) {
    return [];
  }
}

/* Save product */
productForm.addEventListener("submit", function(event) {
  event.preventDefault();

  const product = {
    productId: createProductId(),
    name: document.getElementById("productName").value.trim(),
    category: document.getElementById("productCategory").value,
    unit: document.getElementById("productUnit").value,
    company: document.getElementById("companyName").value.trim(),
    brand: document.getElementById("brandName").value.trim(),
    weight: document.getElementById("productWeight").value.trim(),
    shopSerial: document.getElementById("shopSerial").value.trim(),
    companyCode: document.getElementById("companyCode").value.trim(),
    barcode: document.getElementById("barcodeNumber").value.trim(),
    purchasePrice: document.getElementById("purchasePrice").value,
    salePrice: document.getElementById("salePrice").value,
    description: document.getElementById("productDescription").value.trim(),
    photo: capturedPhotoData,
    createdAt: new Date().toISOString()
  };

  if (!product.name || !product.category || !product.unit) {
    alert("পণ্যের নাম, ক্যাটাগরি ও একক পূরণ করুন।");
    return;
  }

  try {
    const products = getProducts();
    products.push(product);

    localStorage.setItem(
      "cm_products",
      JSON.stringify(products)
    );

    alert(
      "পণ্য সংরক্ষণ হয়েছে!\nProduct ID: " +
      product.productId
    );

    productForm.reset();
    capturedPhotoData = "";

    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      capturedPhotoUrl = null;
    }

    closeCamera();
    showMessage("পণ্য সফলভাবে সংরক্ষণ হয়েছে।");

  } catch (error) {
    alert("সংরক্ষণ করা যায়নি। ডিভাইসের স্টোরেজ পরীক্ষা করুন।");
    console.error(error);
  }
});

/* Identification buttons */
document.querySelectorAll("[data-action]").forEach(button => {
  button.addEventListener("click", () => {
    const action = button.dataset.action;

    messageBox.hidden = true;

    switch (action) {
      case "camera":
        openCamera();
        break;

      case "register":
        productForm.reset();
        capturedPhotoData = "";
        capturedImage.hidden = true;
        cameraVideo.hidden = true;
        productFormPanel.hidden = false;
        cameraPanel.hidden = false;
        cameraMessage.textContent =
          "ছবি ছাড়াও পণ্যের তথ্য লিখতে পারবেন।";
        break;

      case "barcode":
        showMessage("বারকোড স্ক্যানার পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "qr":
        showMessage("QR কোড স্ক্যানার পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "search":
        showMessage("পণ্যের নাম দিয়ে খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "product-id":
        showMessage("Product ID দিয়ে খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "list":
        showMessage("মোট সংরক্ষিত পণ্য: " + getProducts().length);
        break;

      case "details":
        showMessage("পণ্যের বিস্তারিত দেখার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "confirm":
        showMessage("পণ্য নিশ্চিত করার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
        break;

      case "history":
        showMessage("শনাক্তকরণের ইতিহাস পরবর্তী ধাপে যুক্ত হবে।");
        break;
    }
  });
});

/* Clean up */
window.addEventListener("pagehide", () => {
  if (window.CMCamera) {
    window.CMCamera.stop();
  }

  if (capturedPhotoUrl) {
    URL.revokeObjectURL(capturedPhotoUrl);
  }
});
