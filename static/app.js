
let audioCtx;
let mediaStream;
let workletNode;

let recordingChunks = [];
let isSpeech = false;
let handsFree = false;
let isProcessing = false;
let isSpeaking = false;

const handsFreeToggle=document.getElementById("handsFreeToggle");
const statusEl=document.getElementById("status");
const userTextEl=document.getElementById("userText");
const replyTextEl=document.getElementById("replyText");
const replyAudioEl=document.getElementById("replyAudio");
const aiStatus=document.getElementById("aiStatus");

function setAIState(mode,label){
  aiStatus.className=`status status-${mode}`;
  aiStatus.querySelector(".label").textContent=label;
}

async function startVAD() {
  audioCtx = new AudioContext({sampleRate:16000});
  mediaStream = await navigator.mediaDevices.getUserMedia({audio:true});
  await audioCtx.audioWorklet.addModule("/static/vad-processor.js");

  const src = audioCtx.createMediaStreamSource(mediaStream);
  workletNode = new AudioWorkletNode(audioCtx,"vad-processor");

  workletNode.port.onmessage = (e)=>{
    const msg=e.data;
    if(msg.event==="speechstart"){
      if(!isSpeech){
        isSpeech=true;
        recordingChunks=[];
        setAIState("listening","User Speaking…");
      }
    }
    if(msg.event==="speechdata"){
      if(isSpeech){
        recordingChunks.push(new Float32Array(msg.samples));
      }
    }
    if(msg.event==="speechend"){
      if(isSpeech){
        isSpeech=false;
        stopAndSend();
      }
    }
  };

  src.connect(workletNode).connect(audioCtx.destination);
  statusEl.textContent="VAD ready. Speak anytime.";
  setAIState("idle","Idle");
}

async function stopAndSend(){
  if(recordingChunks.length===0) return;
  if(isProcessing) return;

  isProcessing=true;
  setAIState("thinking","Processing…");

  const merged = mergeBuffers(recordingChunks);
  const wav = encodeWAV(merged,16000);

  const blob=new Blob([wav],{type:"audio/wav"});
  const form=new FormData();
  form.append("audio",blob,"audio.wav");

  let data=null;
  try{
    const res=await fetch("/api/voice",{method:"POST",body:form});
    data=await res.json();
  }catch(err){
    statusEl.textContent="Network error.";
    isProcessing=false;
    return;
  }

  userTextEl.textContent=data.user_text||"";
  replyTextEl.textContent=data.reply_text||"";

  if(data.audio_base64){
    const src=`data:${data.audio_mime};base64,${data.audio_base64}`;
    replyAudioEl.src=src;
    isSpeaking=true;
    setAIState("speaking","Speaking…");
    replyAudioEl.play();
  } else {
    setAIState("idle","Idle");
  }

  replyAudioEl.onended=()=>{
    isSpeaking=false;
    setAIState("idle","Idle");
  };

  isProcessing=false;
}

function mergeBuffers(chunks){
  let len=0;
  chunks.forEach(c=>len+=c.length);
  let merged=new Float32Array(len);
  let off=0;
  chunks.forEach(c=>{ merged.set(c,off); off+=c.length; });
  return merged;
}

function encodeWAV(samples,sampleRate){
  const buffer = new ArrayBuffer(44 + samples.length*2);
  const view = new DataView(buffer);

  function writeString(v,offset,string){
    for(let i=0;i<string.length;i++){
      v.setUint8(offset+i,string.charCodeAt(i));
    }
  }

  writeString(view,0,"RIFF");
  view.setUint32(4,36+samples.length*2,true);
  writeString(view,8,"WAVE");
  writeString(view,12,"fmt ");
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);
  view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  writeString(view,36,"data");
  view.setUint32(40,samples.length*2,true);

  let offset=44;
  for(let i=0;i<samples.length;i++){
    let s=Math.max(-1,Math.min(1,samples[i]));
    view.setInt16(offset, s<0?s*0x8000:s*0x7FFF, true);
    offset+=2;
  }
  return buffer;
}

handsFreeToggle.addEventListener("change",()=>{
  handsFree=handsFreeToggle.checked;
  if(handsFree){
    startVAD();
  }else{
    setAIState("idle","Idle");
    statusEl.textContent="Hands-free off.";
  }
});

setAIState("idle","Idle");
statusEl.textContent="Enable hands-free to start.";
