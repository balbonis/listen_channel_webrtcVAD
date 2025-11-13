
class VADProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.isSpeech = false;
    this.energyThreshold = 0.015;   // S2 medium sensitivity
    this.hangoverFrames = 8;        // prevents clipping ends
    this.hangover = 0;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const data = input[0];
    let sum = 0;
    for (let i=0;i<data.length;i++){
      sum += data[i]*data[i];
    }
    const rms = Math.sqrt(sum / data.length);

    if (rms > this.energyThreshold) {
      if (!this.isSpeech) {
        this.isSpeech = true;
        this.port.postMessage({event:"speechstart"});
      }
      this.hangover = this.hangoverFrames;
      this.port.postMessage({event:"speechdata", samples:data});
    } else {
      if (this.isSpeech) {
        if (this.hangover > 0) {
          this.hangover--;
          this.port.postMessage({event:"speechdata", samples:data});
        } else {
          this.isSpeech = false;
          this.port.postMessage({event:"speechend"});
        }
      }
    }

    return true;
  }
}

registerProcessor("vad-processor", VADProcessor);
