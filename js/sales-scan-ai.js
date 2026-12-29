
/* =====================================================
   CASH MANAGER - AI IMAGE ENGINE
   Version: 2.1.0

   Lazy Loading:
   TensorFlow.js + MobileNet

   Features:
   - Load AI only when requested
   - Prevent duplicate script loading
   - Shared loading promise
   - Retry after loading failure
   - Tensor disposal
   - Embedding similarity
===================================================== */

(() => {
  "use strict";

  const SCRIPT_TIMEOUT = 60000;

  const TF_URL =
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";

  const MOBILENET_URL =
    "https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js";

  const scriptPromises = new Map();

  window.CMImageAI = {

    model: null,
    ready: false,
    loadingPromise: null,

    /* =========================================
       LOAD AI
    ========================================= */

    async load() {

      if (this.ready && this.model) {
        return true;
      }

      if (this.loadingPromise) {
        return await this.loadingPromise;
      }

      this.loadingPromise = this.loadModel();

      try {
        return await this.loadingPromise;

      } finally {
        this.loadingPromise = null;
      }
    },

    /* =========================================
       LOAD EXTERNAL SCRIPT
    ========================================= */

    loadScript(url, globalName) {

      if (window[globalName]) {
        return Promise.resolve(true);
      }

      if (scriptPromises.has(url)) {
        return scriptPromises.get(url);
      }

      const promise = new Promise((resolve, reject) => {

        let script = Array.from(
          document.scripts
        ).find(item => item.src === url);

        let timeout = null;

        const cleanup = () => {
          if (timeout) {
            clearTimeout(timeout);
            timeout = null;
          }

          if (script) {
            script.removeEventListener(
              "load",
              onLoad
            );

            script.removeEventListener(
              "error",
              onError
            );
          }
        };

        const onLoad = () => {
          cleanup();

          if (window[globalName]) {
            resolve(true);
          } else {
            reject(
              new Error(
                globalName + " লোড হয়েছে কিন্তু পাওয়া যায়নি"
              )
            );
          }
        };

        const onError = () => {
          cleanup();

          if (script) {
            script.remove();
          }

          reject(
            new Error(
              "AI লাইব্রেরি ডাউনলোড করা যায়নি"
            )
          );
        };

        if (!script) {
          script = document.createElement("script");

          script.src = url;
          script.async = true;

          document.head.appendChild(script);
        }

        script.addEventListener(
          "load",
          onLoad,
          { once: true }
        );

        script.addEventListener(
          "error",
          onError,
          { once: true }
        );

        /*
         * Handle an existing script that has
         * already completed loading.
         */

        if (window[globalName]) {
          cleanup();
          resolve(true);
          return;
        }

        timeout = setTimeout(() => {
          cleanup();

          reject(
            new Error(
              "AI লাইব্রেরি লোড হতে বেশি সময় লাগছে"
            )
          );

        }, SCRIPT_TIMEOUT);

      });

      scriptPromises.set(url, promise);

      promise.catch(() => {
        scriptPromises.delete(url);
      });

      return promise;
    },

    /* =========================================
       LOAD MODEL
    ========================================= */

    async loadModel() {

      this.showStatus(
        "AI মডেল লোড হচ্ছে... ইন্টারনেট সংযোগ চালু রাখুন।"
      );

      try {

        // Step 1: TensorFlow.js
        await this.loadScript(
          TF_URL,
          "tf"
        );

        if (!window.tf) {
          throw new Error(
            "TensorFlow.js পাওয়া যায়নি"
          );
        }

        await window.tf.ready();

        // Step 2: MobileNet
        await this.loadScript(
          MOBILENET_URL,
          "mobilenet"
        );

        if (!window.mobilenet) {
          throw new Error(
            "MobileNet পাওয়া যায়নি"
          );
        }

        // Step 3: Load model
        this.model = await window.mobilenet.load({
          version: 2,
          alpha: 1.0
        });

        if (!this.model) {
          throw new Error(
            "AI মডেল তৈরি করা যায়নি"
          );
        }

        this.ready = true;

        this.showStatus(
          "AI প্রস্তুত। পণ্য শনাক্তকরণ চালু করা যাবে।"
        );

        return true;

      } catch (error) {

        console.error(
          "CMImageAI Load Error:",
          error
        );

        this.model = null;
        this.ready = false;

        this.showStatus(
          "AI প্রস্তুত হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"
        );

        return false;
      }
    },

    /* =========================================
       GENERATE IMAGE EMBEDDING
    ========================================= */

    getEmbedding(source) {

      if (!this.ready || !this.model) {
        throw new Error(
          "AI এখনো প্রস্তুত নয়"
        );
      }

      if (!source) {
        throw new Error(
          "ছবির উৎস পাওয়া যায়নি"
        );
      }

      let tensor = null;

      try {

        tensor = this.model.infer(
          source,
          true
        );

        if (!tensor) {
          throw new Error(
            "AI বৈশিষ্ট্য তৈরি করতে পারেনি"
          );
        }

        return Array.from(
          tensor.dataSync()
        );

      } finally {

        if (
          tensor &&
          typeof tensor.dispose === "function"
        ) {
          tensor.dispose();
        }
      }
    },

    /* =========================================
       COSINE SIMILARITY
    ========================================= */

    similarity(a, b) {

      if (
        !a ||
        !b ||
        typeof a.length !== "number" ||
        typeof b.length !== "number" ||
        a.length !== b.length ||
        a.length === 0
      ) {
        return 0;
      }

      let dot = 0;
      let normA = 0;
      let normB = 0;

      for (let i = 0; i < a.length; i++) {

        const valueA = Number(a[i]);
        const valueB = Number(b[i]);

        if (
          !Number.isFinite(valueA) ||
          !Number.isFinite(valueB)
        ) {
          return 0;
        }

        dot += valueA * valueB;

        normA += valueA * valueA;
        normB += valueB * valueB;
      }

      if (normA <= 0 || normB <= 0) {
        return 0;
      }

      const result =
        dot /
        (
          Math.sqrt(normA) *
          Math.sqrt(normB)
        );

      return Number.isFinite(result)
        ? result
        : 0;
    },

    /* =========================================
       STATUS DISPLAY
    ========================================= */

    showStatus(message) {

      let status = document.getElementById(
        "aiStatus"
      );

      if (!status) {

        status = document.createElement("div");

        status.id = "aiStatus";

        status.style.cssText =
          "padding:10px;" +
          "margin:10px 0;" +
          "border-radius:8px;" +
          "background:#eaf3ff;" +
          "color:#073477;" +
          "font-size:13px;";

        const cameraStatus = document.getElementById(
          "salesCameraStatus"
        );

        const recognitionPanel = document.getElementById(
          "salesRecognitionPanel"
        );

        if (cameraStatus && cameraStatus.parentNode) {

          cameraStatus.after(status);

        } else if (
          recognitionPanel &&
          recognitionPanel.parentNode
        ) {

          recognitionPanel.before(status);

        } else {

          const cameraVideo = document.getElementById(
            "salesCameraVideo"
          );

          if (
            cameraVideo &&
            cameraVideo.parentNode
          ) {
            cameraVideo.after(status);
          }
        }
      }

      status.textContent = message;
    }
  };

})();
