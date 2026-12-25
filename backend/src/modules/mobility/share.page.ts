/** The page behind a shared ride. It holds no ride data itself: its script asks for it every 10 seconds and writes it as plain text. */
export const TRACK_PAGE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"

export const trackPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Follow this ride</title>
<style>
:root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--text:#14213d;--muted:#5d6675;--accent:#0a7d3c;--on:#fff;--line:#e3e6eb}
@media(prefers-color-scheme:dark){:root{--bg:#0f1216;--card:#181c22;--text:#eef1f5;--muted:#9aa3b2;--accent:#3ecf7a;--on:#06230f;--line:#2a313b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,sans-serif;padding:16px}
main{max-width:460px;margin:0 auto}h1{font-size:20px;margin:8px 0 12px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:12px}
#status{font-weight:700;color:var(--accent);font-size:18px}.muted,dt{color:var(--muted);font-size:14px}
dl{margin:0}dt{margin-top:10px}dt:first-child{margin-top:0}dd{margin:0}
a{display:block;text-align:center;background:var(--accent);color:var(--on);text-decoration:none;font-weight:600;padding:12px;border-radius:12px;margin-top:14px}
[hidden]{display:none}
</style></head><body><main>
<h1>Follow this ride</h1>
<section aria-live="polite"><div id="status">Loading…</div><div class="muted" id="sub"></div></section>
<section id="details" hidden><dl>
<dt>Driver</dt><dd id="driver"></dd><dt>Vehicle</dt><dd id="vehicle"></dd>
<dt>From</dt><dd id="from"></dd><dt>To</dt><dd id="to"></dd></dl>
<a id="map" href="#" hidden target="_blank" rel="noopener">See the driver on a map</a></section>
<div class="muted" id="foot"></div>
</main><script>
(function(){
var token=location.pathname.split('/').filter(Boolean).pop()
var words={searching:'Looking for a driver',accepted:'The driver is on the way to the pickup',arriving:'The driver is at the pickup',started:'On the way',arrived:'At the drop',completed:'The ride is over',cancelled:'The ride was cancelled'}
function el(id){return document.getElementById(id)}
function show(d){
 el('status').textContent=words[d.status]||'Ride'
 el('sub').textContent=d.isLive&&d.etaMinutes?'About '+d.etaMinutes+' min to go':''
 el('details').hidden=false
 el('driver').textContent=d.driver||'Not known yet'
 el('vehicle').textContent=[d.vehicle,d.vehicleNumber].filter(Boolean).join(', ')
 el('from').textContent=d.pickup
 el('to').textContent=d.drop
 el('map').hidden=!d.location
 if(d.location)el('map').href='https://www.google.com/maps?q='+Number(d.location.latitude)+','+Number(d.location.longitude)
 el('foot').textContent=d.isLive?'This page updates by itself.':''
 return d.isLive||d.status==='searching'
}
function gone(){el('status').textContent='This link has ended';el('sub').textContent='Ask for a new one.';el('details').hidden=true;el('foot').textContent=''}
function load(){
 fetch('../shared/'+encodeURIComponent(token)).then(function(r){
  if(r.status===404||r.status===400)return gone()
  if(!r.ok)throw new Error('no answer')
  return r.json().then(function(j){if(show(j.data))setTimeout(load,10000)})
 }).catch(function(){el('foot').textContent='No connection. Trying again…';setTimeout(load,10000)})
}
load()
})()
</script></body></html>`
