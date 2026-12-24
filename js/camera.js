
/* CASH MANAGER - Camera Connection */

window.CMCamera = {

  stream: null,

  // ক্যামেরা চালু
  async start(videoElement) {
    try {
      this.stop();

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" }
        },
        audio: false
      });

      videoElement.srcObject = this.stream;
      await videoElement.play();

      return true;

    } catch (error) {
      console.error("Camera Error:", error);
      throw error;
    }
  },

  // ছবি তোলা
  capture(videoElement) {
    if (!this.stream) {
      throw new Error("ক্যামেরা চালু নেই");
    }

    const canvas = document.createElement("canvas");

    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;

    const context = canvas.getContext("2d");

    context.drawImage(
      videoElement,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return new Promise(resolve => {
      canvas.toBlob(resolve, "image/jpeg", 0.90);
    });
  },

  // ক্যামেরা বন্ধ
  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }

};
