
/* =========================================================
   CASH MANAGER - SALES CAMERA
   Version: 2.2.0

   Main Store Only
   AI Camera Recognition
   Lazy AI Loading
   Camera Start/Stop Race Protection
   Candidate Confirmation
   Manual Sale Fallback
   Inactive Product Filtering

   IMPORTANT:
   AI match is only a suggestion.
   User confirmation is mandatory.
========================================================= */

(() => {
  "use strict";

  const SCAN_INTERVAL = 1800;
  const MATCH_THRESHOLD = 0.80;
  const MINIMUM_MARGIN = 0.04;
  const REQUIRED_STABLE_FRAMES = 2;

  const MAIN_STORE = "main";

  let running = false;
  let starting = false;
  let stopping = false;

  let scanTimer = null;
  let startSequence = 0;
  let scanBusy = false;

  let candidate = null;
  let previousCandidateId = null;
  let stableFrames = 0;

  let videoElement = null;

  const $ = id => document.getElementById(id);

  function core() {
    const instance = window.CMStockCore;

    if (!instance ||
        typeof instance.getProducts !== "function" ||
        typeof instance.getStock !== "function") {
      throw new Error("Stock Core প্রস্তুত নয়।");
    }

    return instance;
  }

  function message(text, type = "info") {
    const status = $("salesCameraStatus");

    if (status) {
      status.textContent = text;
    }

    if (window.CMImageAI &&
        typeof window.CMImageAI.getStatus === "function") {
      const aiStatus = $("aiStatus");

      if (aiStatus && type === "error") {
        aiStatus.textContent = text;
      }
    }
  }

  function getProducts() {
    const products = core().getProducts();

    if (!Array.isArray(products)) {
      throw new Error("পণ্যের তালিকা সঠিক নয়।");
    }

    return products.filter(product =>
      product &&
      product.isActive !== false &&
      product.productId &&
      Array.isArray(product.aiEmbedding) &&
      product.aiEmbedding.length > 0
    );
  }

  function getStock(product) {
    return Number(
      core().getStock(product, MAIN_STORE) || 0
    );
  }

  function getVideo() {
    return $("salesCameraVideo");
  }

  function getCameraMode() {
    return $("salesCameraMode")?.value || "environment";
  }

  function showCandidate(product, score) {
    candidate = {
      productId: product.productId,
      name: product.name || "নাম নেই",
      price: Number(product.salePrice || 0),
      stock: getStock(product),
      photo: product.photo || "",
      score
    };

    const panel = $("salesRecognitionPanel");

    if (panel) {
      panel.style.display = "block";
    }

    if ($("salesDetectedName")) {
      $("salesDetectedName").textContent =
        candidate.name;
    }

    if ($("salesDetectedPrice")) {
      $("salesDetectedPrice").textContent =
        "বিক্রয় মূল্য: ৳" +
        candidate.price.toFixed(2);
    }

    if ($("salesDetectedStock")) {
      $("salesDetectedStock").textContent =
        "প্রধান স্টকে: " + candidate.stock;
    }

    if ($("salesDetectedImage")) {
      $("salesDetectedImage").src =
        candidate.photo || "";
      $("salesDetectedImage").style.display =
        candidate.photo ? "block" : "none";
    }

    message(
      "সম্ভাব্য পণ্য পাওয়া গেছে। বিক্রয়ের আগে পণ্যটি যাচাই করুন।",
      "success"
    );
  }

  function hideCandidate() {
    candidate = null;

    const panel = $("salesRecognitionPanel");

    if (panel) {
      panel.style.display = "none";
    }

    previousCandidateId = null;
    stableFrames = 0;
  }

  function resetMatching() {
    previousCandidateId = null;
    stableFrames = 0;
  }

  function getBestMatch(embedding, products) {
    const ai = window.CMImageAI;

    let matches = [];

    for (const product of products) {
      const stock = getStock(product);

      if (stock <= 0) continue;

      const score = ai.similarity(
        product.aiEmbedding,
        embedding
      );

      if (!Number.isFinite(score)) continue;

      matches.push({
        product,
        score
      });
    }

    matches.sort((a, b) => b.score - a.score);

    if (!matches.length) return null;

    const best = matches[0];
    const second = matches[1];

    if (best.score < MATCH_THRESHOLD) {
      return null;
    }

    if (
      second &&
      best.score - second.score < MINIMUM_MARGIN
    ) {
      return null;
    }

    return best;
  }

  async function scan() {
    if (!running || scanBusy || candidate) return;

    scanBusy = true;

    try {
      if (!videoElement ||
          !videoElement.srcObject ||
          videoElement.readyState < 2 ||
          !videoElement.videoWidth ||
          !videoElement.videoHeight) {
        return;
      }

      if (!window.CMImageAI ||
          !window.CMImageAI.ready) {
        return;
      }

      const products = getProducts();

      if (!products.length) {
        message(
          "AI শনাক্তকরণের জন্য embedding-সহ সক্রিয় পণ্য নেই। ম্যানুয়াল বিক্রয় ব্যবহার করুন।"
        );
        return;
      }

      const embedding =
        window.CMImageAI.getEmbedding(videoElement);

      const match = getBestMatch(embedding, products);

      if (!match) {
        resetMatching();
        message("পণ্য নিশ্চিতভাবে মেলেনি। ক্যামেরায় পণ্যটি দেখান অথবা ম্যানুয়াল নির্বাচন করুন।");
        return;
      }

      const productId = match.product.productId;

      if (previousCandidateId === productId) {
        stableFrames++;
      } else {
        previousCandidateId = productId;
        stableFrames = 1;
      }

      if (stableFrames >= REQUIRED_STABLE_FRAMES) {
        showCandidate(match.product, match.score);
      }

    } catch (error) {
      resetMatching();
      message(
        "AI স্ক্যান সমস্যা: " + error.message,
        "error"
      );
    } finally {
      scanBusy = false;
    }
  }

  function startScanLoop(sequence) {
    if (sequence !== startSequence || !running) {
      return;
    }

    clearInterval(scanTimer);

    scanTimer = setInterval(() => {
      if (sequence !== startSequence) return;
      scan();
    }, SCAN_INTERVAL);

    scan();
  }

  async function start() {
    if (running || starting || stopping) {
      return;
    }

    if (!window.CMCamera ||
        typeof window.CMCamera.start !== "function") {
      message("Camera module পাওয়া যায়নি।", "error");
      return;
    }

    if (!window.CMImageAI ||
        typeof window.CMImageAI.load !== "function") {
      message("AI module পাওয়া যায়নি।", "error");
      return;
    }

    videoElement = getVideo();

    if (!videoElement) {
      message("ক্যামেরার ভিডিও এলিমেন্ট পাওয়া যায়নি।", "error");
      return;
    }

    starting = true;

    const sequence = ++startSequence;

    try {
      message("AI প্রস্তুত হচ্ছে...");

      const aiReady = await window.CMImageAI.load();

      if (sequence !== startSequence) {
        return;
      }

      if (!aiReady) {
        message(
          "AI প্রস্তুত নয়। ম্যানুয়াল বিক্রয় ব্যবহার করুন।",
          "error"
        );
        return;
      }

      message("ক্যামেরা চালু হচ্ছে...");

      await window.CMCamera.start(
        videoElement,
        getCameraMode()
      );

      if (sequence !== startSequence) {
        window.CMCamera.stop();

        if (videoElement) {
          videoElement.srcObject = null;
        }

        return;
      }

      running = true;

      hideCandidate();

      startScanLoop(sequence);

      message("AI ক্যামেরা চালু হয়েছে। পণ্য দেখান।", "success");

    } catch (error) {
      if (sequence === startSequence) {
        message(
          "ক্যামেরা চালু করা যায়নি: " +
          (error.message || "অজানা সমস্যা"),
          "error"
        );

        try {
          window.CMCamera.stop();
        } catch {}

        if (videoElement) {
          videoElement.srcObject = null;
        }
      }
    } finally {
      if (sequence === startSequence) {
        starting = false;
      }
    }
  }

  async function stop(showText = true) {
    if (stopping) return;

    stopping = true;

    ++startSequence;

    running = false;
    starting = false;
    scanBusy = false;

    clearInterval(scanTimer);
    scanTimer = null;

    try {
      if (window.CMCamera &&
          typeof window.CMCamera.stop === "function") {
        window.CMCamera.stop();
      }
    } catch {}

    if (videoElement) {
      videoElement.pause?.();
      videoElement.srcObject = null;
    }

    hideCandidate();
    resetMatching();

    stopping = false;

    if (showText) {
      message("ক্যামেরা বন্ধ হয়েছে।");
    }
  }

  function confirm() {
    if (!candidate) {
      message("নিশ্চিত করার মতো কোনো পণ্য নেই।", "error");
      return;
    }

    const selected = candidate;

    try {
      const products = core().getProducts();

      const product = products.find(p =>
        p.productId === selected.productId
      );

      if (!product || product.isActive === false) {
        throw new Error("পণ্যটি পাওয়া যায়নি বা নিষ্ক্রিয়।");
      }

      const stock = getStock(product);

      if (stock <= 0) {
        throw new Error("প্রধান স্টোরে পণ্যটির স্টক নেই।");
      }

      if (!window.CMSales ||
          typeof window.CMSales.addProduct !== "function") {
        throw new Error("Sales module প্রস্তুত নয়।");
      }

      hideCandidate();

      const result =
        window.CMSales.addProduct(product.productId);

      if (result === false) {
        throw new Error("পণ্য কার্টে যোগ করা যায়নি।");
      }

      message(
        "পণ্যটি বিক্রয় কার্টে যোগ করার অনুরোধ পাঠানো হয়েছে। পরিমাণ ও মূল্য যাচাই করুন।",
        "success"
      );

    } catch (error) {
      message(error.message, "error");
    }
  }

  function reject() {
    hideCandidate();
    message("পণ্যটি বাতিল করা হয়েছে। আবার স্ক্যান করুন।");
  }

  function bindEvents() {
    $("startSalesCameraBtn")?.addEventListener(
      "click",
      start
    );

    $("stopSalesCameraBtn")?.addEventListener(
      "click",
      () => stop(true)
    );

    $("confirmDetectedProductBtn")?.addEventListener(
      "click",
      confirm
    );

    $("rejectDetectedProductBtn")?.addEventListener(
      "click",
      reject
    );

    $("salesCameraMode")?.addEventListener(
      "change",
      async () => {
        if (!running) return;

        await stop(false);
        await start();
      }
    );

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && running) {
        stop(false);
      }
    });
  }

  window.CMSalesCamera = {
    start,
    stop,
    scan,
    confirm,
    reject,
    hideCandidate,

    getStock,

    get running() {
      return running;
    },

    get starting() {
      return starting;
    },

    get candidate() {
      return candidate
        ? { ...candidate }
        : null;
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      bindEvents,
      { once: true }
    );
  } else {
    bindEvents();
  }

})();
