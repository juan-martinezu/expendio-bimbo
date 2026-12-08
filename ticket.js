/* Ticket tipo recibo, compartido por la tienda y el panel: mismo contenido en WhatsApp y en el PDF. */
{
const W=32; /* columnas de un ticket angosto */
/* mismos datos que CONFIG en index.html (el panel no tiene CONFIG) */
const SHOP={nombre:"Expendio Bimbo",direccion:"Corregidora 405, San Miguelito, 52700 Capulhuac de Mirafuentes, Méx.",telefono:"722 398 2275"};
const money=n=>"$"+Number(n).toLocaleString("es-MX",{minimumFractionDigits:2,maximumFractionDigits:2});
const clean=v=>String(v??"").replace(/`/g,"'").replace(/\s+/g," ").trim();
const wrap=(text,width)=>{const out=[""];
 for(let word of clean(text).split(" ")){
  const i=out.length-1,next=out[i]?out[i]+" "+word:word;
  if(next.length<=width){out[i]=next;continue}
  if(out[i])out.push("");
  while(word.length>width){out[out.length-1]=word.slice(0,width);word=word.slice(width);out.push("")}
  out[out.length-1]=word;
 }
 return out};
const center=t=>wrap(t,W).map(l=>" ".repeat(Math.floor((W-l.length)/2))+l);
const sides=(a,b)=>a+" ".repeat(Math.max(1,W-a.length-b.length))+b;
const field=(k,v)=>wrap(k+": "+v,W);

const estado=o=>o.pago_estado==="reembolsar"?"Por reembolsar":o.estado==="cancelado"?"Cancelado":o.estado==="entregado"?"Entregado":o.pago_estado==="pagado"?"Pagado":o.pago==="En tienda"?"Paga al recoger":"Falta pago";
window.ticketEstado=estado;
/* entregado o cancelado: ya no hay nada que recoger */
window.ticketPorRecoger=t=>!/Entregado|Cancelado|reembolsar/.test(t.estado);

/* acepta order_status, una fila de orders con order_items, o el pedido recién creado */
window.ticketData=o=>({
 folio:o.folio,
 fecha:new Date(o.creado||o.created_at||Date.now()).toLocaleString("es-MX",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}),
 cliente:o.cliente||"",tel:o.telefono||(o.tel_fin?"******"+o.tel_fin:""),
 hora:o.hora||"",pago:o.pago==="En tienda"?"En tienda":o.pago||"",estado:estado(o),notas:o.notas||"",
 partidas:o.partidas||o.order_items||[],total:Number(o.total)
});

window.ticketLines=(t,shop=SHOP)=>{
 const eq="=".repeat(W),dash="-".repeat(W);
 const items=t.partidas.flatMap(x=>{
  const lines=wrap(`${x.cantidad} x ${x.nombre} (${x.marca})`,W).map((l,i)=>i?"  "+l:l),price=money(x.importe),last=lines[lines.length-1];
  if(last.length+price.length<W)lines[lines.length-1]=sides(last,price);else lines.push(sides("",price));
  return lines;
 });
 return [
  ...center((shop.nombre||"Expendio Bimbo").toUpperCase()),
  ...(shop.direccion?center(shop.direccion):[]),
  ...(shop.telefono?center("WhatsApp "+shop.telefono):[]),
  eq,sides("FOLIO",t.folio),sides("Fecha",t.fecha),
  ...field("Cliente",t.cliente),...(t.tel?field("Tel",t.tel):[]),
  dash,...items,dash,
  sides("TOTAL",money(t.total)),eq,
  ...field("Pago",t.pago),...field("Estado",t.estado.toUpperCase()),...(ticketPorRecoger(t)?field("Recoger",t.hora):[]),
  ...(t.notas?field("Notas",t.notas):[]),
  dash,...center("¡Gracias por su compra!"),...(ticketPorRecoger(t)?center("Muestre su folio al recoger"):[])
 ].map(l=>l.trimEnd());
};

/* WhatsApp muestra en letra de ancho fijo lo que va entre ``` */
window.ticketText=(t,shop)=>"```\n"+ticketLines(t,shop).join("\n")+"\n```";

/* PDF de una página, tamaño rollo, con la letra Courier incluida en todo lector (sin librerías) */
window.ticketPdf=(t,shop)=>{
 const lines=ticketLines(t,shop),size=10,lh=13,m=18,w=W*size*.6+m*2,h=lines.length*lh+m*2;
 /* un byte por carácter: lo que no es latino (emojis) se cambia por "?" */
 const txt=l=>l.replace(/\s/g," ").replace(/[^\x20-\x7e\xa0-\xff]/gu,"?").replace(/[\\()]/g,"\\$&");
 const body=lines.map((l,i)=>`BT /${i===0||/^(FOLIO|TOTAL|Estado)/.test(l)?"B":"R"} ${size} Tf ${m} ${h-m-size-i*lh} Td (${txt(l)}) Tj ET`).join("\n");
 const font=n=>`<</Type/Font/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding>>`;
 const objs=["<</Type/Catalog/Pages 2 0 R>>","<</Type/Pages/Kids[3 0 R]/Count 1>>",
  `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</Font<</R 4 0 R/B 5 0 R>>>>/Contents 6 0 R>>`,
  font("Courier"),font("Courier-Bold"),`<</Length ${body.length}>>\nstream\n${body}\nendstream`];
 let pdf="%PDF-1.4\n";const at=objs.map((o,i)=>{const p=pdf.length;pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;return p});
 const xref=pdf.length;
 pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${at.map(p=>String(p).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<</Size ${objs.length+1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
 return new File([Uint8Array.from(pdf,c=>c.charCodeAt(0))],`ticket-${t.folio}.pdf`,{type:"application/pdf"});
};

/* Manda el PDF: en el teléfono abre "compartir" (elegir WhatsApp); si no se puede, lo descarga y abre el chat.
   WhatsApp no permite adjuntar archivos por enlace. Devuelve true cuando hay que adjuntarlo a mano. */
window.ticketSend=(file,tel="")=>{
 if(navigator.canShare?.({files:[file]})){navigator.share({files:[file]}).catch(()=>{});return false}
 const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 open("https://wa.me/"+tel,"_blank","noopener");
 return true;
};
}
