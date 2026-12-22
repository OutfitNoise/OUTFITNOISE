// pnpm prototypes  -> prototypes/konzepte.html, one file that works offline. Same synthetic clothes in all three concepts.
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { planDay } from "@/lib/domain/day";
import { repair, suggest, type SearchInput } from "@/lib/domain/search";
import type { Garment } from "@/lib/domain/types";
import { renderCutout } from "../demo/render";
import { createWardrobe } from "../demo/wardrobe";

const wardrobe = createWardrobe(60, 7);
const garments: Garment[] = wardrobe.map((g) => ({ ...g, id: g.key, availability: ["mantel-grau", "schuhe-schwarz"].includes(g.key) ? "laundry" : "available", wearCount: 0, lastWornOn: null }));
const input: SearchInput = {
  garments, pinnedId: "hose-dunkelblau",
  needs: planDay({ occasion: "client", eveningOccasion: "culture", commute: "bike", weather: [{ part: "morning", feels: 4, temperature: 6, rain: true, windy: false }, { part: "midday", feels: 19, temperature: 19, rain: false, windy: false }, { part: "evening", feels: 14, temperature: 14, rain: false, windy: false }] }),
  taste: { contrast: 0, favoriteColors: ["dunkelgrün"], styleTags: [], learned: new Map() },
  restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [] }, history: { today: "2026-03-10", wornCombos: new Map(), verdicts: new Map() },
};
const looks = suggest(input).suggestions.map(({ look }) => {
  const shoes = look.find((w) => w.slot === "shoes")!;
  const answer = repair(input, look, shoes.itemId);
  return { pieces: look.map((w) => ({ slot: w.slot, id: w.itemId })), shoes: answer.kind === "replace" ? answer.options.slice(0, 3) : [] };
});
const pictures: Record<string, string> = {};
for (const id of new Set(looks.flatMap((l) => [...l.pieces.map((p) => p.id), ...l.shoes]))) {
  const item = wardrobe.find((g) => g.key === id)!;
  pictures[id] = `data:image/webp;base64,${(await sharp(await renderCutout(item)).trim().resize(420, 420, { fit: "inside" }).webp({ quality: 78 }).toBuffer()).toString("base64")}`;
}
const names = Object.fromEntries(Object.keys(pictures).map((id) => [id, wardrobe.find((g) => g.key === id)!.name]));

const page = String.raw`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Garderobe: drei Bedienkonzepte</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f3ef;color:#17181c;font:1.0625rem/1.5 system-ui,"Segoe UI",sans-serif}
main{max-width:30rem;margin:auto;padding:1rem 1.25rem 7rem}h1{font-size:2rem;line-height:2.375rem;margin:0}p{margin:.25rem 0}.small{font-size:.9375rem;color:#5a5955}
button{font:inherit;color:inherit;border:0;background:#eae7e0;border-radius:.75rem;min-height:2.75rem;padding:.5rem 1rem;cursor:pointer}.main{background:#1f3a6b;color:#fff;min-height:3.25rem;font-weight:600}
:focus-visible{outline:3px solid #1f3a6b;outline-offset:2px}.look{position:relative;width:100%;display:block;background:none;padding:0}.look img{position:absolute;object-fit:contain}
.bar{position:fixed;inset:auto 0 0;background:#f5f3ef;padding:.75rem 1.25rem 1.25rem;display:flex;gap:.75rem;justify-content:center}.bar button{flex:1;max-width:14rem}
.row{display:flex;gap:.75rem}.row>*{flex:1;min-width:0}.on{outline:3px solid #1f3a6b}.slot{display:grid;grid-template-columns:5rem 1fr auto;gap:.75rem;align-items:center;padding:.5rem 0;border-bottom:1px solid #d8d4ca}.slot img{width:5rem;height:5rem;object-fit:contain}
.tray{position:fixed;inset:auto 0 0;background:#fcfbf8;border-radius:1.25rem 1.25rem 0 0;padding:1rem 1.25rem 1.5rem;box-shadow:0 -8px 30px #0002}.tray .row button{height:8rem}.tray img{width:100%;height:5rem;object-fit:contain}pre{white-space:pre-wrap;font-size:.8rem}
</style><main id="app"></main><script>
const LOOKS=${JSON.stringify(looks)},PIC=${JSON.stringify(pictures)},NAME=${JSON.stringify(names)};
const BOX={bottom:[54,0,46,78],outer:[0,0,48,52],mid:[12,26,44,44],top:[20,44,36,32],dress:[54,0,46,90],shoes:[8,76,44,24]};
const ORDERS=[["A","B","C"],["B","C","A"],["C","A","B"],["A","C","B"],["C","B","A"],["B","A","C"]];
const person=Math.max(1,+new URLSearchParams(location.search).get("person")||1),order=ORDERS[(person-1)%6],app=document.getElementById("app");
let step=-1,looks,current,state,log=[],tray=false;
const esc=s=>String(s).replace(/[&<>"]/g,c=>"&#"+c.charCodeAt(0)+";");
const img=(id,style="")=>'<img alt="'+esc(NAME[id])+'" src="'+PIC[id]+'" style="'+style+'">';
const collage=(l,h,attr="")=>'<button class="look" '+attr+' style="height:'+h+'">'+l.pieces.filter(p=>BOX[p.slot]).map(p=>{const b=BOX[p.slot];return img(p.id,"left:"+b[0]+"%;top:"+b[1]+"%;width:"+b[2]+"%;height:"+b[3]+"%")}).join("")+"</button>";
const bar=()=>'<div class="bar"><button data-do="shoes">Schuhe tauschen</button><button class="main" data-do="wear">Heute getragen</button></div>';
function next(){step++;if(step>=order.length)return end();looks=structuredClone(LOOKS);current=order[step]==="B"?-1:0;tray=false;state={concept:order[step],start:performance.now(),first:null,taps:0,misses:0,back:0,seen:[current]};draw()}
function head(){return '<p class="small">Konzept '+state.concept+' · '+(step+1)+' von 3 · synthetische Testfotos</p><h1>Heute</h1><p>6° und Regen · mittags 19°</p>'}
function draw(){const c=state.concept,l=looks[current];let h=head();
if(c==="A")h+=collage(l,"22rem",'data-do="none"')+'<div class="row">'+looks.map((x,i)=>'<div class="'+(i===current?"on":"")+'">'+collage(x,"6rem",'data-look="'+i+'"')+"</div>").join("")+"</div>"+bar();
if(c==="B")h+=looks.map((x,i)=>'<div class="'+(i===current?"on":"")+'" style="margin:.75rem 0">'+collage(x,"13rem",'data-look="'+i+'"')+"</div>").join("")+bar();
if(c==="C")h+='<p><b>'+esc(NAME[l.pieces.find(p=>p.slot==="bottom").id])+'</b> bleibt. Der Rest baut darauf auf.</p>'+l.pieces.map(p=>'<div class="slot">'+img(p.id)+"<span>"+esc(NAME[p.id])+"</span>"+(p.slot==="bottom"?'<span class="small">fest</span>':'<button data-slot="'+p.slot+'">Anderes</button>')+"</div>").join("")+bar();
if(tray)h+='<div class="tray" role="dialog" aria-label="Schuhe tauschen"><div class="row">'+l.shoes.map(id=>'<button data-shoes="'+id+'">'+img(id)+"</button>").join("")+'</div><p><button data-do="close">Schließen</button></p></div>';
app.innerHTML=h}
document.addEventListener("click",e=>{if(step<0||!state)return;const b=e.target.closest("button");state.taps++;if(!b){state.misses++;return}const d=b.dataset;state.first??=performance.now()-state.start;
if(d.look){const i=+d.look;if(state.seen.includes(i)&&i!==current)state.back++;state.seen.push(i);current=i}
else if(d.slot){if(d.slot==="shoes")tray=true;else{const at=(current+1)%looks.length,p=looks[at].pieces.find(p=>p.slot===d.slot);const mine=looks[current].pieces.find(p=>p.slot===d.slot);if(p)mine.id=p.id}}
else if(d.shoes){looks[current].pieces.find(p=>p.slot==="shoes").id=d.shoes;state.swapped=true;tray=false}
else if(d.do==="shoes"){if(current<0)state.misses++;else tray=true}
else if(d.do==="close"){tray=false;state.back++}
else if(d.do==="wear"){if(current<0){state.misses++;return}return ask()}
else state.misses++;
draw()});
function ask(){const r={person,concept:state.concept,position:step+1,seconds:+((performance.now()-state.start)/1000).toFixed(1),secondsToFirstTap:+(state.first/1000).toFixed(1),taps:state.taps,misses:state.misses,back:state.back,shoesSwapped:!!state.swapped};state=null;
app.innerHTML='<h1>Wie sicher bist du mit dieser Wahl?</h1><p class="small">1 = gar nicht, 5 = sehr</p><div class="row">'+[1,2,3,4,5].map(n=>'<button data-sure="'+n+'">'+n+"</button>").join("")+"</div>";
app.querySelectorAll("[data-sure]").forEach(b=>b.onclick=e=>{e.stopPropagation();log.push({...r,confidence:+b.dataset.sure});next()})}
function end(){state=null;app.innerHTML="<h1>Danke</h1><p>Diese Werte bleiben auf diesem Gerät. Kopiere sie in das Testprotokoll.</p><pre>"+esc(JSON.stringify(log,null,1))+"</pre>"}
app.innerHTML="<h1>Drei Wege zum Outfit</h1><p>Aufgabe: Du fährst mit dem Rad zu einem Kundentermin, abends in eine Ausstellung. Such dir etwas aus, <b>tausche die Schuhe</b> und bestätige mit „Heute getragen“.</p><p>Das machst du dreimal, jedes Mal sieht es etwas anders aus.</p><p class='small'>Person "+person+", Reihenfolge "+order.join(", ")+"</p><button class='main' id='go'>Los</button>";
document.getElementById("go").onclick=e=>{e.stopPropagation();next()};
</script></html>`;
writeFileSync("prototypes/konzepte.html", page.endsWith("\n") ? page : `${page}\n`);
console.log(`prototypes/konzepte.html, ${Math.round(page.length / 1024)} KB, ${looks.length} looks, ${looks.map((l) => l.shoes.length)} shoe options`);
