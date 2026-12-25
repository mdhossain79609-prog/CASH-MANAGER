
/* CASH MANAGER - SALES CAMERA ENGINE */

window.CMSalesCamera = {
  stream: null,
  running: false,
  scanning: false,
  timer: null,
  lastMatch: null,
  modelReady: false,
  lastProductId: null,
  lastScore: 0,

  async start() {
    if (this.running) return;

    const video = document.getElementById("salesCameraVideo");

    if (!video || !window.CMCamera) {
      this.message("ক্যামেরা মডিউল পাওয়া যায়নি");
      return;
    }

    try {
      this.message("ক্যামেরা চালু হচ্ছে...");

    const cameraMode =
  document.getElementById("salesCameraMode")?.value || "environment";

await window.CMCamera.start(video, cameraMode);

      this.stream = video.srcObject;
      this.running = true;

      this.message("AI প্রস্তুত হচ্ছে...");

      if (!window.CMImageAI) {
        throw new Error("AI ইঞ্জিন পাওয়া যায়নি");
      }

      // CAMERA SELECTOR CONNECTION

document.getElementById("salesCameraMode")
  ?.addEventListener("change", async () => {

    if (!window.CMSalesCamera.running) {
      return;
    }

    window.CMSalesCamera.stop();

    await window.CMSalesCamera.start();
  });

      if (!this.modelReady) {
        this.message("AI প্রস্তুত নয়। ম্যানুয়াল বিক্রয় ব্যবহার করুন।");
        return;
      }

      this.message("AI প্রস্তুত। পণ্য ক্যামেরার সামনে ধরুন।");

      this.timer = setInterval(() => {
        this.scan();
      }, 1800);

    } catch (error) {
  console.error(error);
  this.stop();
  this.message("সমস্যা: " + error.message);
}
  },

  async scan() {
    if (!this.running || this.scanning || !this.modelReady) {
      return;
    }

    const video = document.getElementById("salesCameraVideo");

    if (!video || video.readyState < 2) return;

    this.scanning = true;

    try {
      const embedding = window.CMImageAI.getEmbedding(video);

      const products = JSON.parse(
        localStorage.getItem("cm_products") || "[]"
      );

      let best = null;
      let bestScore = 0;

      for (const product of products) {
        if (!product.photo) continue;

        if (!Array.isArray(product.aiEmbedding)) continue;

        const score = window.CMImageAI.similarity(
          embedding,
          product.aiEmbedding
        );

        if (score > bestScore) {
          bestScore = score;
          best = product;
        }
      }

      /*
       * Similarity is only a candidate.
       * It is not guaranteed product identification.
       */
      if (best && bestScore >= 0.80) {
        this.showCandidate(best, bestScore);
      } else {
        this.hideCandidate();
        this.message("সম্ভাব্য মিল পাওয়া যায়নি। আবার চেষ্টা করুন।");
      }

    } catch (error) {
      console.error("Scan error:", error);
      this.message("শনাক্তকরণে সমস্যা হয়েছে");

    } finally {
      this.scanning = false;
    }
  },

  showCandidate(product, score) {
    const panel = document.getElementById("salesRecognitionPanel");
    const image = document.getElementById("salesDetectedImage");
    const name = document.getElementById("salesDetectedName");
    const price = document.getElementById("salesDetectedPrice");
    const stock = document.getElementById("salesDetectedStock");

    if (!panel) return;

    this.lastMatch = product;
    this.lastProductId = String(product.productId);
    this.lastScore = score;

    panel.hidden = false;

    if (image) image.src = product.photo || "";

    if (name) {
      name.textContent = product.name || "নাম নেই";
    }

    if (price) {
      price.textContent =
        "৳ " + (Number(product.salePrice) || 0);
    }

    if (stock) {
      stock.textContent = this.getStock(product);
    }

    this.message(
      "সম্ভাব্য পণ্য: " +
      (product.name || "নাম নেই") +
      " | মিলের স্কোর: " +
      (score * 100).toFixed(1) +
      "%। যাচাই করে নিশ্চিত করুন।"
    );
  },

  hideCandidate() {
    this.lastMatch = null;

    const panel = document.getElementById("salesRecognitionPanel");

    if (panel) panel.hidden = true;
  },

  confirm() {
    if (!this.lastMatch) {
      this.message("কোনো পণ্য নির্বাচন করা হয়নি");
      return;
    }

    if (!window.CMSales) {
      this.message("বিক্রয় মডিউল প্রস্তুত নয়");
      return;
    }

    const productId = this.lastMatch.productId;

    const added = window.CMSales.addProduct(productId);

    if (added === true) {
      this.message("পণ্য কার্টে যোগ হয়েছে। পরবর্তী পণ্য দেখান।");

      this.hideCandidate();

      this.lastProductId = null;
      this.lastScore = 0;

    } else {
      this.message("পণ্য কার্টে যোগ হয়নি। তথ্য ও স্টক পরীক্ষা করুন।");
    }
  },

  reject() {
    this.hideCandidate();

    this.lastProductId = null;
    this.lastScore = 0;

    this.message("পণ্য বাতিল হয়েছে। আবার স্ক্যান করুন।");
  },

  getStock(product) {
    return (product.batches || []).reduce(
      (sum, batch) => sum + (Number(batch.qty) || 0),
      0
    );
  },

  message(text) {
    const status = document.getElementById("salesCameraStatus");

    if (status) {
      status.textContent = text;
    }
  },

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    if (window.CMCamera) {
      window.CMCamera.stop();
    }

    this.stream = null;
    this.running = false;
    this.scanning = false;
    this.modelReady = false;

    this.hideCandidate();

    const video = document.getElementById("salesCameraVideo");

    if (video) {
      video.srcObject = null;
    }

    this.message("ক্যামেরা বন্ধ। কার্টের পণ্য সংরক্ষিত আছে।");
  }
};

/* BUTTON CONNECTIONS */

document.addEventListener("DOMContentLoaded", () => {

  document.getElementById("startSalesCameraBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.start();
    });

  document.getElementById("stopSalesCameraBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.stop();
    });

  document.getElementById("confirmDetectedProductBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.confirm();
    });

  document.getElementById("rejectDetectedProductBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.reject();
    });

});

  // CAMERA SELECTOR CONNECTION

  document.getElementById("salesCameraMode")
    ?.addEventListener("change", async () => {

      if (!window.CMSalesCamera.running) {
        return;
      }

      window.CMSalesCamera.stop();

      await window.CMSalesCamera.start();
    });
