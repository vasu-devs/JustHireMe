const params=new URLSearchParams(location.search);
history.replaceState(null,"",location.pathname);
const state=params.get("state"), code=params.get("code");
if(state && code && window.BroadcastChannel) {
  const channel=new BroadcastChannel("jhm-openrouter-"+state);
  channel.postMessage({state,code});
  channel.close();
} else {
  document.querySelector("p").textContent="Sign-in was cancelled. You can close this window.";
  window.close();
}
