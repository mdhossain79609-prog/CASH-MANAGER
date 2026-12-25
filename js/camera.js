
/* CASH MANAGER - Camera Connection */

window.CMCamera = {
  stream: null,

  async start(videoElement, facingMode = "environment") {
    this.stop();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("ক্যামেরা সুবিধা পাওয়া যাচ্ছে না");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode }
      },
      audio: false
    });

    this.stream = stream;
    videoElement.srcObject = stream;
    videoElement.setAttribute("playsinline", "");
    videoElement.muted = true;

    await new Promise((resolve, reject) => {
      if (videoElement.readyState >= 2 && videoElement.videoWidth) {
        resolve();
        return;
      }

      videoElement.onloadeddata = resolve;
      videoElement.onerror = () =>
        reject(new Error("ভিডিও চালু হয়নি"));
    });

    await videoElement.play();

    return true;
  },

  async capture(videoElement) {
    const stream = videoElement.srcObject;

    if (!stream || !stream.active) {
      throw new Error("ভিডিও স্ট্রিম সক্রিয় নেই");
    }

    if (!videoElement.videoWidth || !videoElement.videoHeight) {
      throw new Error("ক্যামেরার ছবি এখনো প্রস্তুত নয়");
    }

    const canvas = document.createElement("canvas");
    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas চালু হয়নি");

    context.drawImage(videoElement, 0, 0);

    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("ছবি তৈরি করা যায়নি"));
      }, "image/jpeg", 0.90);
    });
  },

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }

    this.stream = null;
  }
};
