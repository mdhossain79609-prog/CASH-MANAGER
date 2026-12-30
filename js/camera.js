
/* =========================================================
   CASH MANAGER - CAMERA CORE
   Version: 2.2.0

   Rear / Front Camera
   Safe Camera Start and Stop
   Event Listener Cleanup
   Timeout Cleanup
   Start Sequence Protection
   Image Capture
   JPEG Blob Output
========================================================= */

(() => {
  "use strict";

  const START_TIMEOUT = 12000;

  let stream = null;
  let startSequence = 0;
  let startingPromise = null;

  function stopTracks(mediaStream) {
    if (!mediaStream) return;

    mediaStream.getTracks().forEach(track => {
      try {
        track.stop();
      } catch {}
    });
  }

  function clearVideo(videoElement) {
    if (!videoElement) return;

    try {
      videoElement.pause();
      videoElement.srcObject = null;
    } catch {}
  }

  function stop() {
    ++startSequence;

    const oldStream = stream;
    stream = null;

    stopTracks(oldStream);
  }

  function waitForVideo(videoElement, sequence) {
    return new Promise((resolve, reject) => {
      let completed = false;
      let timeoutId = null;

      function cleanup() {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }

        videoElement.removeEventListener(
          "loadedmetadata",
          onReady
        );

        videoElement.removeEventListener(
          "loadeddata",
          onReady
        );

        videoElement.removeEventListener(
          "canplay",
          onReady
        );

        videoElement.removeEventListener(
          "error",
          onError
        );
      }

      function finish(success, error) {
        if (completed) return;
        completed = true;

        cleanup();

        if (success) {
          resolve(true);
        } else {
          reject(error || new Error("ভিডিও চালু হয়নি।"));
        }
      }

      function onReady() {
        if (sequence !== startSequence) {
          finish(false, new Error("ক্যামেরা চালু করার অনুরোধ বাতিল হয়েছে।"));
          return;
        }

        if (
          videoElement.videoWidth > 0 &&
          videoElement.videoHeight > 0
        ) {
          finish(true);
        }
      }

      function onError() {
        finish(
          false,
          new Error("ক্যামেরা ভিডিও পড়তে সমস্যা হয়েছে।")
        );
      }

      videoElement.addEventListener(
        "loadedmetadata",
        onReady
      );

      videoElement.addEventListener(
        "loadeddata",
        onReady
      );

      videoElement.addEventListener(
        "canplay",
        onReady
      );

      videoElement.addEventListener(
        "error",
        onError
      );

      timeoutId = setTimeout(() => {
        finish(
          false,
          new Error("ক্যামেরা চালু হতে সময়সীমা অতিক্রম করেছে।")
        );
      }, START_TIMEOUT);

      /*
       * Video may already be ready before listeners attach.
       */
      onReady();
    });
  }

  async function start(videoElement, facingMode = "environment") {
    if (!videoElement) {
      throw new Error("ভিডিও এলিমেন্ট পাওয়া যায়নি।");
    }

    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      throw new Error(
        "এই ব্রাউজারে ক্যামেরা ব্যবহার সমর্থিত নয়। HTTPS ব্যবহার করুন।"
      );
    }

    /*
     * Invalidate previous start operations.
     */
    const sequence = ++startSequence;

    /*
     * Stop previous stream before requesting another.
     */
    const previousStream = stream;
    stream = null;

    stopTracks(previousStream);

    clearVideo(videoElement);

    const mode =
      facingMode === "user" ? "user" : "environment";

    const constraints = {
      audio: false,
      video: {
        facingMode: {
          ideal: mode
        },
        width: {
          ideal: 1280
        },
        height: {
          ideal: 720
        }
      }
    };

    let newStream = null;

    try {
      newStream =
        await navigator.mediaDevices.getUserMedia(
          constraints
        );

      /*
       * A newer start/stop request may have happened
       * while getUserMedia was pending.
       */
      if (sequence !== startSequence) {
        stopTracks(newStream);
        throw new Error(
          "ক্যামেরা চালু করার অনুরোধ বাতিল হয়েছে।"
        );
      }

      const videoTrack =
        newStream.getVideoTracks()[0];

      if (!videoTrack) {
        stopTracks(newStream);
        throw new Error("ক্যামেরা ভিডিও ট্র্যাক পাওয়া যায়নি।");
      }

      stream = newStream;

      videoElement.autoplay = true;
      videoElement.playsInline = true;
      videoElement.muted = true;
      videoElement.srcObject = newStream;

      await waitForVideo(videoElement, sequence);

      if (sequence !== startSequence) {
        stopTracks(newStream);

        if (stream === newStream) {
          stream = null;
        }

        clearVideo(videoElement);

        throw new Error(
          "ক্যামেরা চালু করার অনুরোধ বাতিল হয়েছে।"
        );
      }

      await videoElement.play();

      if (sequence !== startSequence) {
        stopTracks(newStream);

        if (stream === newStream) {
          stream = null;
        }

        clearVideo(videoElement);

        throw new Error(
          "ক্যামেরা চালু করার অনুরোধ বাতিল হয়েছে।"
        );
      }

      return true;

    } catch (error) {
      if (newStream) {
        stopTracks(newStream);
      }

      if (stream === newStream) {
        stream = null;
      }

      if (sequence === startSequence) {
        clearVideo(videoElement);
      }

      throw error;
    }
  }

  async function capture(videoElement) {
    if (!videoElement) {
      throw new Error("ভিডিও এলিমেন্ট পাওয়া যায়নি।");
    }

    if (!stream || !stream.active) {
      throw new Error("ভিডিও স্ট্রিম সক্রিয় নেই।");
    }

    if (
      videoElement.srcObject !== stream ||
      videoElement.readyState < 2 ||
      !videoElement.videoWidth ||
      !videoElement.videoHeight
    ) {
      throw new Error("ভিডিও এখনো প্রস্তুত নয়।");
    }

    const canvas = document.createElement("canvas");

    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;

    const context = canvas.getContext("2d", {
      alpha: false
    });

    if (!context) {
      throw new Error("ছবি তৈরি করার ব্যবস্থা পাওয়া যায়নি।");
    }

    context.drawImage(
      videoElement,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        blob => {
          if (!blob) {
            reject(
              new Error("ছবি তৈরি করা যায়নি।")
            );
            return;
          }

          resolve(blob);
        },
        "image/jpeg",
        0.90
      );
    });
  }

  function getStream() {
    return stream;
  }

  window.CMCamera = {
    start,
    stop,
    capture,
    getStream,

    get active() {
      return Boolean(stream && stream.active);
    },

    get starting() {
      return Boolean(startingPromise);
    }
  };

})();
