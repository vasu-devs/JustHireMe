import { validateProvider } from "./generation.js";

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}

// Keep the verifier and resulting key in the originating tab. The callback
// window only relays a single-use code on a per-attempt, same-origin channel.
export async function connectOpenRouter(signal) {
  if (!window.BroadcastChannel || !crypto.subtle) throw new Error("Use a secure browser or enter a key manually.");
  const state=crypto.randomUUID();
  const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));
  const channel=new BroadcastChannel("jhm-openrouter-"+state);
  const popup=window.open("about:blank","_blank","popup,width=560,height=740");
  if (!popup) {
    channel.close();
    throw new Error("Allow pop-ups for JustHireMe or use an API key.");
  }
  popup.opener=null;
  let poll,timeout;
  try {
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
    signal.throwIfAborted();
    const params=new URLSearchParams({
      callback_url:new URL("/openrouter-return.html",location.origin).href,
      state,code_challenge:base64url(new Uint8Array(digest)),code_challenge_method:"S256",
      key_label:"JustHireMe",expiration:"1-day",
    });
    const code=await new Promise((resolve,reject)=>{
      channel.onmessage=({data})=>{
        if(data?.state!==state || typeof data.code!=="string" || !data.code) return;
        resolve(data.code);
      };
      signal.addEventListener("abort",()=>reject(signal.reason),{once:true});
      timeout=setTimeout(()=>reject(new Error("Sign-in expired. Please reconnect.")),600000);
      poll=setInterval(()=>{
        if(popup.closed) reject(new Error("Sign-in closed. You can reconnect or keep writing locally."));
      },750);
      popup.location.replace("https://openrouter.ai/auth?"+params);
    });
    signal.throwIfAborted();
    const response=await fetch("https://openrouter.ai/api/v1/auth/keys",{
      method:"POST",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error",
      signal:AbortSignal.any([signal,AbortSignal.timeout(20000)]),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({code,code_verifier:verifier,code_challenge_method:"S256"}),
    });
    if(!response.ok) throw new Error("OpenRouter couldn’t complete sign-in. Please reconnect.");
    const {key}=await response.json();
    const config={provider:"openrouter",model:"openrouter/free",key,connected:true};
    validateProvider(config);
    return config;
  } finally {
    clearTimeout(timeout);
    clearInterval(poll);
    channel.close();
    if(!popup.closed) popup.close();
  }
}
