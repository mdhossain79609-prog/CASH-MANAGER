
/* =========================================================
   CASH MANAGER - SALES AI IMAGE ENGINE
   Version: 2.2.0

   Lazy TensorFlow.js Loading
   Lazy MobileNet Loading
   Safe Script Retry
   Shared Model Loading Promise
   Image Embedding
   Cosine Similarity

   AI match is a suggestion, not product verification.
========================================================= */

(() => {
  "use strict";

  const TF_URL =
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";

  const MOBILENET_URL =
    "https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js";

  const SCRIPT_TIMEOUT = 30000;

  let loadingPromise = null;
  let model = null;
  let ready = false;
  let lastError = null;

  const scriptLoads = new Map();

  function showStatus(message, type = "info") {
    let status = document.getElementById("aiStatus");

    if (!status) {
      status = document.createElement("div");
      status.id = "aiStatus";

      status.style.cssText = [
        "padding:9px",
        "margin:8px 0",
        "border-radius:7px",
        "font-size:13px",
        "line-height:1.5"
      ].join(";");

      const target =
        document.getElementById("salesCameraStatus") ||
        document.getElementById("salesRecognitionPanel") ||
        document.getElementById("salesCameraVideo")?.parentElement;

      if (target && target.parentNode) {
        target.parentNode.insertBefore(status, target.nextSibling);
      } else {
        document.body.appendChild(status);
      }
    }

    status.textContent = message;

    status.style.background =
      type === "error" ? "#ffe5e5" :
      type === "success" ? "#e5f7e9" : "#e8f1ff";

    status.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" : "#17457a";
  }

  function findScriptByUrl(url) {
    return Array.from(document.scripts).find(script => {
      return script.src === url;
    }) || null;
  }

  function removeFailedScript(script) {
    if (script && script.parentNode) {
      script.parentNode.removeChild(script);
    }
  }

  function loadScript(url, globalName, isAvailable) {
    if (isAvailable()) {
      return Promise.resolve(true);
    }

    if (scriptLoads.has(url)) {
      return scriptLoads.get(url);
    }

    const promise = new Promise((resolve, reject) => {
      let script = findScriptByUrl(url);
      let timeoutId = null;
      let finished = false;

      /*
       * An existing script without the expected global
       * may be a failed or incomplete previous attempt.
       * Remove it and start a clean attempt.
       */
      if (script) {
        removeFailedScript(script);
        script = null;
      }

      script = document.createElement("script");
      script.src = url;
      script.async = true;
      script.dataset.cmSalesAi = "true";

      function cleanup() {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }

        script.removeEventListener("load", onLoad);
        script.removeEventListener("error", onError);
      }

      function finish(success, error) {
        if (finished) return;
        finished = true;

        cleanup();

        if (success && isAvailable()) {
          resolve(true);
          return;
        }

        removeFailedScript(script);

        reject(
          error ||
          new Error(globalName + " লোড হয়েছে, কিন্তু global পাওয়া যায়নি।")
        );
      }

      function onLoad() {
        finish(
          isAvailable(),
          new Error(globalName + " লোড যাচাই ব্যর্থ হয়েছে।")
        );
      }

      function onError() {
        finish(
          false,
          new Error(globalName + " ডাউনলোড ব্যর্থ হয়েছে।")
        );
      }

      /*
       * Attach listeners and timeout before appending.
       */
      script.addEventListener("load", onLoad);
      script.addEventListener("error", onError);

      timeoutId = setTimeout(() => {
        finish(
          false,
          new Error(globalName + " লোড হতে সময়সীমা অতিক্রম করেছে।")
        );
      }, SCRIPT_TIMEOUT);

      document.head.appendChild(script);
    });

    scriptLoads.set(url, promise);

    promise.catch(() => {
      if (scriptLoads.get(url) === promise) {
        scriptLoads.delete(url);
      }
    });

    return promise;
  }

  async function loadLibraries() {
    showStatus("AI লাইব্রেরি লোড হচ্ছে...");

    await loadScript(
      TF_URL,
      "TensorFlow.js",
      () => Boolean(window.tf)
    );

    if (!window.tf) {
      throw new Error("TensorFlow.js পাওয়া যায়নি।");
    }

    await loadScript(
      MOBILENET_URL,
      "MobileNet",
      () => Boolean(window.mobilenet)
    );

    if (!window.mobilenet) {
      throw new Error("MobileNet পাওয়া যায়নি।");
    }

    return true;
  }

  async function loadModel() {
    await loadLibraries();

    showStatus("AI মডেল প্রস্তুত হচ্ছে...");

    model = await window.mobilenet.load({
      version: 2,
      alpha: 1.0
    });

    if (!model ||
        typeof model.infer !== "function") {
      model = null;
      throw new Error("AI মডেল সঠিকভাবে প্রস্তুত হয়নি।");
    }

    ready = true;
    lastError = null;

    showStatus("AI প্রস্তুত। পণ্য শনাক্তকরণ চালু করা যাবে।", "success");

    return true;
  }

  async function load() {
    if (ready && model) {
      return true;
    }

    if (loadingPromise) {
      return loadingPromise;
    }

    loadingPromise = loadModel();

    try {
      return await loadingPromise;
    } catch (error) {
      ready = false;
      model = null;
      lastError = error;

      showStatus(
        "AI প্রস্তুত নয়। ম্যানুয়াল বিক্রয় ব্যবহার করুন। " +
        (error?.message || ""),
        "error"
      );

      return false;
    } finally {
      loadingPromise = null;
    }
  }

  function getEmbedding(imageElement) {
    if (!ready || !model) {
      throw new Error("AI মডেল প্রস্তুত নয়।");
    }

    if (!imageElement) {
      throw new Error("ছবি পাওয়া যায়নি।");
    }

    let tensor = null;

    try {
      tensor = model.infer(imageElement, true);

      if (!tensor || typeof tensor.dataSync !== "function") {
        throw new Error("AI embedding তৈরি করা যায়নি।");
      }

      const values = tensor.dataSync();

      return Array.from(values, value => Number(value));

    } finally {
      if (tensor && typeof tensor.dispose === "function") {
        tensor.dispose();
      }
    }
  }

  function cosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) {
      return 0;
    }

    if (!a.length || a.length !== b.length) {
      return 0;
    }

    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      const av = Number(a[i]);
      const bv = Number(b[i]);

      if (!Number.isFinite(av) ||
          !Number.isFinite(bv)) {
        return 0;
      }

      dot += av * bv;
      normA += av * av;
      normB += bv * bv;
    }

    if (normA === 0 || normB === 0) {
      return 0;
    }

    const result =
      dot / (Math.sqrt(normA) * Math.sqrt(normB));

    if (!Number.isFinite(result)) {
      return 0;
    }

    return Math.max(-1, Math.min(1, result));
  }

  function compare(referenceEmbedding, currentEmbedding) {
    return cosineSimilarity(
      referenceEmbedding,
      currentEmbedding
    );
  }

  function getStatus() {
    return {
      ready,
      loading: Boolean(loadingPromise),
      error: lastError ? lastError.message : null
    };
  }

  window.CMImageAI = {
    load,
    getEmbedding,
    similarity: cosineSimilarity,
    compare,
    getStatus,

    get ready() {
      return ready;
    },

    get model() {
      return model;
    },

    get loadingPromise() {
      return loadingPromise;
    }
  };

})();
