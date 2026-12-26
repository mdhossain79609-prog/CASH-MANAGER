
/* CASH MANAGER - Product Identification + AI */

const messageBox = document.getElementById("message");
const cameraPanel = document.getElementById("cameraPanel");
const cameraVideo = document.getElementById("cameraVideo");
const capturedImage = document.getElementById("capturedImage");
const cameraMessage = document.getElementById("cameraMessage");
const productFormPanel = document.getElementById("productFormPanel");
const productForm = document.getElementById("productForm");

const progressBar = document.getElementById("backgroundProgress");
const previewBox = document.getElementById("photoPreviewBox");

let capturedPhotoUrl = null;
let capturedPhotoData = "";
let savingProduct = false;

/* Message */
function showMessage(message) {
  if (!messageBox) return;

  messageBox.textContent = message;
  messageBox.hidden = false;

  messageBox.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}

/* Open Camera */
function openCamera() {
  cameraPanel.hidden = false;
  productFormPanel.hidden = true;

  capturedImage.hidden = true;
  cameraVideo.hidden = false;

  if (previewBox) previewBox.hidden = true;
  if (progressBar) progressBar.hidden = true;

  cameraMessage.textContent = "ক্যামেরা চালু হচ্ছে...";

  if (!window.CMCamera) {
    cameraMessage.textContent = "camera.js ফাইলটি লোড হয়নি।";
    return;
  }

  window.CMCamera.start(cameraVideo)
    .then(() => {
      cameraMessage.textContent =
        "পণ্যের ছবি তোলার জন্য প্রস্তুত।";
    })
    .catch(error => {
      cameraMessage.textContent =
        "ক্যামেরা চালু হয়নি। অনুমতি ও ব্রাউজার সেটিংস পরীক্ষা করুন।";

      console.error(error);
    });
}

/* Close Camera */
function closeCamera() {
  if (window.CMCamera) {
    window.CMCamera.stop();
  }

  cameraPanel.hidden = true;
  cameraVideo.hidden = false;
  capturedImage.hidden = true;
  productFormPanel.hidden = true;

  if (previewBox) previewBox.hidden = true;
  if (progressBar) progressBar.hidden = true;
}

/* Resize and prepare original photo */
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

  context.drawImage(
    bitmap,
    0,
    0,
    canvas.width,
    canvas.height
  );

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

/* Prepare transparent PNG */
async function prepareTransparentPNG(blob) {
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

  if (!context) {
    bitmap.close();
    throw new Error("Canvas চালু হয়নি");
  }

  context.clearRect(
    0, 0, canvas.width, canvas.height
  );

  context.drawImage(
    bitmap,
    0, 0,
    canvas.width,
    canvas.height
  );

  bitmap.close();

  return await new Promise((resolve, reject) => {
    canvas.toBlob(blobResult => {
      if (blobResult) {
        resolve(blobResult);
      } else {
        reject(new Error("PNG তৈরি হয়নি"));
      }
    }, "image/png");
  });
}

/* Blob to Data URL */
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(
      new Error("PNG সংরক্ষণ করা যায়নি")
    );

    reader.readAsDataURL(blob);
  });
}

/* Show selected photo */
function showPhotoPreview(blob) {
  if (capturedPhotoUrl) {
    URL.revokeObjectURL(capturedPhotoUrl);
  }

  capturedPhotoUrl = URL.createObjectURL(blob);

  capturedImage.src = capturedPhotoUrl;
  capturedImage.hidden = false;

  if (previewBox) {
    previewBox.hidden = false;
  }

  cameraVideo.hidden = true;
}

/* Capture Photo + Remove Background */
document.getElementById("captureBtn")
  .addEventListener("click", async () => {

    const captureBtn = document.getElementById("captureBtn");
    const retakeBtn = document.getElementById("retakeBtn");

    try {
      captureBtn.disabled = true;

      cameraMessage.textContent = "ছবি তোলা হচ্ছে...";

      const originalPhoto =
        await window.CMCamera.capture(cameraVideo);

      if (!originalPhoto) {
        throw new Error("ছবি তৈরি করা যায়নি");
      }

      const originalData =
        await preparePhoto(originalPhoto);

      if (!originalData) {
        throw new Error("মূল ছবি প্রস্তুত হয়নি");
      }

      // Original photo remains the fallback
      capturedPhotoData = originalData;

      // Show original preview immediately
      showPhotoPreview(originalPhoto);

      productFormPanel.hidden = true;

      if (progressBar) {
        progressBar.hidden = false;
        progressBar.value = 0;
      }

      cameraMessage.textContent =
        "ছবি নির্বাচন হয়েছে। AI ব্যাকগ্রাউন্ড সরাচ্ছে...";

      try {
        if (!window.CMBackgroundRemover) {
          throw new Error("Background AI পাওয়া যায়নি");
        }

        const transparentBlob =
          await window.CMBackgroundRemover.remove(
            originalPhoto,
            progress => {

              if (progressBar) {
                progressBar.value = progress.percent || 0;
              }

              cameraMessage.textContent =
                "ব্যাকগ্রাউন্ড সরানো হচ্ছে... " +
                (progress.percent || 0) + "%";
            }
          );

        const pngBlob =
          await prepareTransparentPNG(transparentBlob);

        const pngData =
          await blobToDataURL(pngBlob);

        // Replace original preview with transparent PNG
        showPhotoPreview(pngBlob);

        capturedPhotoData = pngData;

        if (progressBar) {
          progressBar.value = 100;
        }

        cameraMessage.textContent =
          "ব্যাকগ্রাউন্ড সরানো সম্পন্ন! স্বচ্ছ PNG প্রস্তুত।";

      } catch (aiError) {
        console.error("Background Removal Error:", aiError);

        cameraMessage.textContent =
          "AI ব্যাকগ্রাউন্ড সরাতে পারেনি। মূল ছবি ব্যবহার হবে।";
      }

      if (progressBar) {
        progressBar.hidden = true;
      }

      productFormPanel.hidden = false;
      retakeBtn.hidden = false;

    } catch (error) {
      cameraMessage.textContent =
        "সমস্যা: " + error.message;

      console.error(error);

    } finally {
      captureBtn.disabled = false;
    }
  });

/* Retake Photo */
document.getElementById("retakeBtn")
  .addEventListener("click", () => {

    productFormPanel.hidden = true;

    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      capturedPhotoUrl = null;
    }

    capturedPhotoData = "";

    openCamera();
  });

/* Camera Controls */
document.getElementById("closeCamera")
  .addEventListener("click", closeCamera);

document.getElementById("stopCamera")
  .addEventListener("click", closeCamera);

/* Create Product ID */
function createProductId() {
  return "CM-" + Date.now() + "-" +
    Math.floor(1000 + Math.random() * 9000);
}

/* Load Saved Products */
function getProducts() {
  try {
    return JSON.parse(
      localStorage.getItem("cm_products") || "[]"
    );
  } catch (error) {
    return [];
  }
}

/* Create AI Embedding */
async function createProductEmbedding(photoData) {
  if (!photoData || !window.CMImageAI) {
    return null;
  }

  const ready = await window.CMImageAI.load();

  if (!ready) {
    return null;
  }

  const image = new Image();

  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(
      new Error("AI ছবিটি পড়তে পারেনি")
    );

    image.src = photoData;
  });

  const embedding =
    window.CMImageAI.getEmbedding(image);

  if (!Array.isArray(embedding) || !embedding.length) {
    return null;
  }

  return embedding;
}

/* Save Product */
productForm.addEventListener("submit", async function(event) {
  event.preventDefault();

  if (savingProduct) return;

  const product = {
    productId: createProductId(),

    name: document.getElementById("productName").value.trim(),
    category: document.getElementById("productCategory").value,
    unit: document.getElementById("productUnit").value,
    storeLocation: document.getElementById("productStore").value,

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

    aiEmbedding: null,

    createdAt: new Date().toISOString()
  };

  if (!product.name || !product.category || !product.unit) {
  alert("পণ্যের নাম, ক্যাটাগরি ও একক পূরণ করুন।");
  return;
}

if (!product.storeLocation) {
  alert("মেইন স্টোর অথবা সংরক্ষিত স্টোর নির্বাচন করুন।");
  return;
}

  savingProduct = true;

  const submitButton = productForm.querySelector(
    'button[type="submit"], input[type="submit"]'
  );

  if (submitButton) {
    submitButton.disabled = true;
  }

  try {
    if (product.photo) {
      cameraMessage.textContent =
        "AI পণ্যের ছবি বিশ্লেষণ করছে...";

      try {
        product.aiEmbedding =
          await createProductEmbedding(product.photo);

      } catch (aiError) {
        console.error("AI Embedding Error:", aiError);
        product.aiEmbedding = null;
      }
    }

    const products = getProducts();

    products.push(product);

    localStorage.setItem(
      "cm_products",
      JSON.stringify(products)
    );

    let resultMessage =
      "পণ্য সংরক্ষণ হয়েছে!\nProduct ID: " +
      product.productId;

    if (product.photo && product.aiEmbedding) {
      resultMessage +=
        "\nAI ছবি বিশ্লেষণের তথ্যও সংরক্ষিত হয়েছে।";
    } else if (product.photo) {
      resultMessage +=
        "\nAI তথ্য তৈরি হয়নি। এই পণ্য ক্যামেরায় মিলবে না যতক্ষণ না AI তথ্য তৈরি হয়।";
    } else {
      resultMessage +=
        "\nছবি না থাকায় AI শনাক্তকরণ তথ্য তৈরি হয়নি।";
    }

    alert(resultMessage);

    productForm.reset();

    capturedPhotoData = "";

    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      capturedPhotoUrl = null;
    }

    closeCamera();

    showMessage("পণ্য সফলভাবে সংরক্ষণ হয়েছে।");

  } catch (error) {
    alert(
      "সংরক্ষণ করা যায়নি। ডিভাইসের স্টোরেজ পরীক্ষা করুন।"
    );

    console.error(error);

  } finally {
    savingProduct = false;

    if (submitButton) {
      submitButton.disabled = false;
    }
  }
});

/* Identification Buttons */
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

        if (previewBox) previewBox.hidden = true;
        if (progressBar) progressBar.hidden = true;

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
        showMessage(
          "মোট সংরক্ষিত পণ্য: " + getProducts().length
        );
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

/* Clean Up */
window.addEventListener("pagehide", () => {

  if (window.CMCamera) {
    window.CMCamera.stop();
  }

  if (capturedPhotoUrl) {
    URL.revokeObjectURL(capturedPhotoUrl);
  }
});

/* Generate AI Data for Older Products */
window.CMUpdateOldProductAI = async function() {
  const button = document.getElementById("updateOldAIButton");

  if (button) {
    button.disabled = true;
    button.textContent = "AI তথ্য তৈরি হচ্ছে...";
  }

  try {
    if (!window.CMImageAI) {
      throw new Error("CMImageAI পাওয়া যায়নি");
    }

    const ready = await window.CMImageAI.load();

    if (!ready) {
      throw new Error("AI মডেল লোড হয়নি");
    }

    const products = getProducts();

    let updated = 0;
    let skipped = 0;

    for (const product of products) {
      if (!product.photo || Array.isArray(product.aiEmbedding)) {
        skipped++;
        continue;
      }

      try {
        product.aiEmbedding =
          await createProductEmbedding(product.photo);

        if (product.aiEmbedding) {
          updated++;
        } else {
          skipped++;
        }
      } catch (error) {
        console.error(error);
        skipped++;
      }
    }

    localStorage.setItem(
      "cm_products",
      JSON.stringify(products)
    );

    alert(
      "AI তথ্য তৈরি সম্পন্ন!\n" +
      "আপডেট হয়েছে: " + updated +
      "\nবাদ গেছে: " + skipped
    );

  } catch (error) {
    alert("সমস্যা: " + error.message);

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "পুরোনো পণ্যের AI তথ্য তৈরি";
    }
  }
};

console.log("CASH MANAGER Identify Loaded");
