/* Ticket tipo recibo, compartido por la tienda y el panel: un solo dibujo para la página y el PDF. */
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
 partidas:(o.partidas||o.order_items||[]).map(p=>({...p,icono:p.icono||p.products?.icono,color:p.color||p.products?.color})),total:Number(o.total)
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

/* ---------- ticket con la imagen de la tienda: la página muestra este lienzo y el PDF lo lleva tal cual ---------- */
const BLUE="#0b4ea2",DARK="#083a7a",RED="#e30613",INK="#0f1f3a",SOFT="#53627a",LIGHT="#e8f0fb",LINE="#cfd9e8";
const TITLE='"Baloo 2",system-ui,sans-serif',TEXT='"Nunito Sans",system-ui,sans-serif';
/* Code 39: n = delgado, w = ancho; solo los caracteres que lleva un folio */
const BARS={0:"nnnwwnwnn",1:"wnnwnnnnw",2:"nnwwnnnnw",3:"wnwwnnnnn",4:"nnnwwnnnw",5:"wnnwwnnnn",6:"nnwwwnnnn",7:"nnnwnnwnw",8:"wnnwnnwnn",9:"nnwwnnwnn","-":"nwnnnnwnw",P:"nnwnwnnwn","*":"nwnnwnwnn"};
const image=src=>new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src});
const iconImage=k=>image("data:image/svg+xml,"+encodeURIComponent(svg(k).replace("<svg ",'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" ').replace(/var\(--card\)/g,"#fff")));

function paint(g,t,shop,logo,icons,height){
 const WIDE=400,P=22;let y=0;
 const text=(s,x,yy,{size=14,weight=400,font=TEXT,color=INK,align="left"}={})=>{g.font=`${weight} ${size}px ${font}`;g.fillStyle=color;g.textAlign=align;g.fillText(s,x,yy)};
 /* parte un texto en renglones según el ancho real de la letra */
 const rows=(s,max,size,weight=400)=>{g.font=`${weight} ${size}px ${TEXT}`;const out=[""],fits=v=>g.measureText(v).width<=max;
  for(let word of String(s).split(/\s+/).filter(Boolean)){
   const next=out[out.length-1]?out[out.length-1]+" "+word:word;
   if(fits(next)){out[out.length-1]=next;continue}
   if(out[out.length-1])out.push("");
   while(!fits(word)&&word.length>1){let n=word.length-1;while(n>1&&!fits(word.slice(0,n)))n--;out[out.length-1]=word.slice(0,n);out.push("");word=word.slice(n)}
   out[out.length-1]=word}
  return out};
 const box=(x,yy,w,h,r,color)=>{g.fillStyle=color;g.beginPath();g.moveTo(x+r,yy);g.arcTo(x+w,yy,x+w,yy+h,r);g.arcTo(x+w,yy+h,x,yy+h,r);g.arcTo(x,yy+h,x,yy,r);g.arcTo(x,yy,x+w,yy,r);g.fill()};
 const cut=()=>{g.strokeStyle=LINE;g.lineWidth=2;g.setLineDash([6,6]);g.beginPath();g.moveTo(P,y);g.lineTo(WIDE-P,y);g.stroke();g.setLineDash([]);
  g.fillStyle=LIGHT;for(const x of [0,WIDE]){g.beginPath();g.arc(x,y,11,0,7);g.fill()}};
 const pairs=list=>{for(const[k,v]of list){
  if(!v)continue;const lines=rows(v,WIDE-P*2-90,14,800);text(k,P,y,{color:SOFT});
  for(const l of lines){text(l,WIDE-P,y,{weight:800,align:"right"});y+=20}
  y+=2}};

 g.textBaseline="alphabetic";g.fillStyle="#fff";g.fillRect(0,0,WIDE,height);
 /* cabecera */
 const address=rows(shop.direccion||"",WIDE-60,13);
 const head=150+address.length*18+(shop.telefono?18:0);
 const grad=g.createLinearGradient(0,0,WIDE,head);grad.addColorStop(0,BLUE);grad.addColorStop(1,DARK);g.fillStyle=grad;g.fillRect(0,0,WIDE,head);
 g.fillStyle="#fff";g.beginPath();g.arc(WIDE/2,58,40,0,7);g.fill();
 if(logo){const k=Math.min(68/logo.width,68/logo.height);g.drawImage(logo,WIDE/2-logo.width*k/2,58-logo.height*k/2,logo.width*k,logo.height*k)}
 text(shop.nombre||"Expendio Bimbo",WIDE/2,130,{size:28,weight:800,font:TITLE,color:"#fff",align:"center"});
 y=154;for(const l of address){text(l,WIDE/2,y,{size:13,color:"#dbe7fb",align:"center"});y+=18}
 if(shop.telefono)text("WhatsApp "+shop.telefono,WIDE/2,y,{size:13,weight:800,color:"#fff",align:"center"});
 g.fillStyle=RED;g.fillRect(0,head,WIDE,6);y=head+26;
 /* folio y estado */
 box(P,y,WIDE-P*2,122,18,LIGHT);
 text("TU FOLIO",WIDE/2,y+26,{size:12,weight:800,color:SOFT,align:"center"});
 text(t.folio,WIDE/2,y+68,{size:44,weight:800,font:TITLE,color:BLUE,align:"center"});
 const tone=/Pagado|Entregado/.test(t.estado)?["#d3efd7","#1d6b2a"]:/Cancelado|reembolsar/.test(t.estado)?["#fbd9d5","#b3101a"]:["#ffe7a8","#6d4300"];
 const label=t.estado.toUpperCase();g.font=`800 13px ${TEXT}`;const cw=g.measureText(label).width+32;
 box(WIDE/2-cw/2,y+82,cw,28,14,tone[0]);text(label,WIDE/2,y+101,{size:13,weight:800,color:tone[1],align:"center"});
 y+=150;
 pairs([["Fecha",t.fecha],["Cliente",t.cliente],["Teléfono",t.tel]]);
 y+=6;cut();y+=22;
 /* productos */
 t.partidas.forEach((p,i)=>{
  const name=rows(p.nombre,WIDE-P*2-62-92,15,800),h=Math.max(50,name.length*19+20);
  box(P,y,50,50,12,/^#[0-9a-f]{3,8}$/i.test(p.color||"")?p.color:LIGHT);if(icons[i])g.drawImage(icons[i],P+4,y+4,42,42);
  name.forEach((l,j)=>text(l,P+62,y+17+j*19,{size:15,weight:800}));
  const qty=p.precio_unit?`${p.cantidad} × ${money(p.precio_unit)}`:`${p.cantidad} ${p.cantidad===1?"pieza":"piezas"}`;
  text(`${p.marca} · ${qty}`,P+62,y+17+name.length*19,{size:12.5,color:SOFT});
  text(money(p.importe),WIDE-P,y+19,{size:17,weight:800,font:TITLE,align:"right"});
  y+=h+14});
 /* total */
 box(P,y,WIDE-P*2,58,14,BLUE);
 text("TOTAL",P+18,y+35,{size:15,weight:800,color:"#fff"});text(money(t.total),WIDE-P-18,y+40,{size:30,weight:800,font:TITLE,color:"#fff",align:"right"});
 y+=88;
 pairs([["Pago",t.pago==="En tienda"?"En tienda":t.pago],["Recoger",ticketPorRecoger(t)?t.hora:""],["Notas",t.notas]]);
 y+=8;cut();y+=26;
 /* código de barras del folio */
 const code=[..."*"+t.folio+"*"].filter(c=>BARS[c]);
 let bx=Math.round((WIDE-code.length*29+2)/2);g.fillStyle=INK;
 for(const c of code){[...BARS[c]].forEach((e,i)=>{const w=e==="w"?5:2;if(i%2===0)g.fillRect(bx,y,w,52);bx+=w});bx+=2}
 y+=70;text(t.folio,WIDE/2,y,{size:13,weight:800,color:SOFT,align:"center"});
 y+=34;text("¡Gracias por su compra!",WIDE/2,y,{size:20,weight:800,font:TITLE,color:BLUE,align:"center"});
 if(ticketPorRecoger(t)){y+=22;text("Muestre su folio al recoger",WIDE/2,y,{size:13,weight:800,align:"center"})}
 y+=26;for(const l of rows("Las marcas mencionadas pertenecen a sus respectivos dueños.",WIDE-40,10.5)){text(l,WIDE/2,y,{size:10.5,color:SOFT,align:"center"});y+=14}
 y+=6;g.fillStyle=RED;g.fillRect(0,y,WIDE,8);
 return y+8;
}

window.ticketCanvas=async(t,shop=SHOP)=>{
 await Promise.all(['800 20px "Baloo 2"','400 14px "Nunito Sans"','800 14px "Nunito Sans"'].map(f=>document.fonts.load(f).catch(()=>{})));
 const[logo,...icons]=await Promise.all([image("assets/logo.png"),...t.partidas.map(p=>iconImage(p.icono))]);
 const c=document.createElement("canvas"),g=c.getContext("2d");
 c.width=400;c.height=10;const height=paint(g,t,shop,logo,icons,10); /* primera pasada: medir */
 const k=Math.min(3,Math.sqrt(12e6/(400*height))); /* límite de tamaño de lienzo en teléfonos */
 c.width=Math.round(400*k);c.height=Math.round(height*k);g.setTransform(k,0,0,k,0,0);
 paint(g,t,shop,logo,icons,height);
 return c;
};

/* PDF de una página de 80 mm de ancho con el ticket como imagen JPEG (sin librerías) */
window.ticketPdf=(canvas,folio)=>{
 const jpg=atob(canvas.toDataURL("image/jpeg",.92).split(",")[1]),w=228,h=+(canvas.height*w/canvas.width).toFixed(2),draw=`q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
 const objs=["<</Type/Catalog/Pages 2 0 R>>","<</Type/Pages/Kids[3 0 R]/Count 1>>",
  `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`,
  `<</Type/XObject/Subtype/Image/Width ${canvas.width}/Height ${canvas.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n${jpg}\nendstream`,
  `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`];
 let pdf="%PDF-1.4\n";const at=objs.map((o,i)=>{const p=pdf.length;pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;return p});
 const xref=pdf.length;
 pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${at.map(p=>String(p).padStart(10,"0")+" 00000 n \n").join("")}trailer\n<</Size ${objs.length+1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
 return new File([Uint8Array.from(pdf,c=>c.charCodeAt(0))],`ticket-${folio}.pdf`,{type:"application/pdf"});
};

/* Manda el PDF: en el teléfono abre "compartir" (elegir WhatsApp); si no se puede, lo descarga y abre el chat.
   WhatsApp no permite adjuntar archivos por enlace. Devuelve "shared", "manual" (adjuntar a mano) o "tap" (tocar otra vez). */
window.ticketSend=async(file,tel="")=>{
 if(navigator.canShare?.({files:[file]})){
  try{await navigator.share({files:[file]})}catch(e){if(e.name==="NotAllowedError")return "tap"}
  return "shared";
 }
 const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 open("https://wa.me/"+tel,"_blank","noopener");
 return "manual";
};
}
