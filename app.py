
import os, base64
from tempfile import NamedTemporaryFile
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
import httpx
from openai import OpenAI

load_dotenv()

OPENAI_API_KEY=os.getenv("OPENAI_API_KEY")
ORCHESTRATOR_URL=os.getenv("ORCHESTRATOR_URL")
ELEVENLABS_API_KEY=os.getenv("ELEVENLABS_API_KEY")
ELEVENLABS_VOICE_ID=os.getenv("ELEVENLABS_VOICE_ID","EXAVITQu4vr4xnSDxMaL")
ELEVENLABS_MODEL_ID=os.getenv("ELEVENLABS_MODEL_ID","eleven_multilingual_v2")

openai_client=OpenAI(api_key=OPENAI_API_KEY)
app=Flask(__name__)

def transcribe(path):
    with open(path,"rb") as f:
        r=openai_client.audio.transcriptions.create(
            model="whisper-1",file=f,language="en")
    return (r.text or "").strip()

def call_orchestrator(text):
    payload={
        "channel":"web",
        "user_id":"web-user-1",
        "session_id":"web-user-1:web",
        "text":text,
    }
    r=httpx.post(ORCHESTRATOR_URL,json=payload,timeout=30)
    r.raise_for_status()
    return r.json()

def tts(text):
    if not ELEVENLABS_API_KEY: return None,None
    url=f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
    headers={
        "xi-api-key":ELEVENLABS_API_KEY,
        "Accept":"audio/mpeg",
        "Content-Type":"application/json"
    }
    payload={
        "text":text,
        "model_id":ELEVENLABS_MODEL_ID,
        "voice_settings":{"stability":0.5,"similarity_boost":0.75}
    }
    r=httpx.post(url,headers=headers,json=payload,timeout=60)
    r.raise_for_status()
    b=r.content
    return base64.b64encode(b).decode(), r.headers.get("Content-Type","audio/mpeg")

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/voice",methods=["POST"])
def voice():
    if "audio" not in request.files:
        return jsonify({"error":"no_audio"}),400
    f=request.files["audio"]
    with NamedTemporaryFile(suffix=".wav",delete=False) as tmp:
        f.save(tmp.name); path=tmp.name
    try:
        text=transcribe(path)
        orc=call_orchestrator(text)
        reply=orc.get("reply_text","")
        b64,mime=tts(reply)
        return jsonify({
            "user_text":text,
            "reply_text":reply,
            "audio_base64":b64,
            "audio_mime":mime
        })
    finally:
        try: os.remove(path)
        except: pass

if __name__=="__main__":
    app.run(host="0.0.0.0",port=5000,debug=True)
