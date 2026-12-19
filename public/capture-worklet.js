/* Capture brute du micro. Aucune analyse ici : le thread audio ne doit jamais prendre de retard.
   Les blocs partent vers le Worker d'analyse, horodatés sur l'horloge de l'AudioContext. */
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = this.port;
    this.block = new Float32Array(512);
    this.fill = 0;
    this.start = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.port) this.out = e.data.port;
      else if (e.data === 'relay') this.out = this.port;
    };
  }
  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (!channel) return true;
    if (this.fill === 0) this.start = currentFrame / sampleRate;
    this.block.set(channel, this.fill);
    this.fill += channel.length;
    if (this.fill >= this.block.length) {
      this.out.postMessage({ samples: this.block, time: this.start }, [this.block.buffer]);
      this.block = new Float32Array(512);
      this.fill = 0;
    }
    return true;
  }
}
registerProcessor('cordelia-capture', CaptureProcessor);
