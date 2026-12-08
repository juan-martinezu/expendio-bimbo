/* Ticket tipo recibo, compartido por la tienda y el panel: mismo contenido en WhatsApp y en la imagen. */
{
const W=32; /* columnas de un ticket angosto */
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

/* acepta order_status, una fila de orders con order_items, o el pedido recién creado */
window.ticketData=o=>({
 folio:o.folio,
 fecha:new Date(o.creado||o.created_at||Date.now()).toLocaleString("es-MX",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false}),
 cliente:o.cliente||"",tel:o.telefono||(o.tel_fin?"******"+o.tel_fin:""),
 hora:o.hora||"",pago:o.pago==="En tienda"?"En tienda":o.pago||"",estado:estado(o),notas:o.notas||"",
 partidas:o.partidas||o.order_items||[],total:Number(o.total)
});

window.ticketLines=(t,shop={})=>{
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
  ...field("Pago",t.pago),...field("Estado",t.estado.toUpperCase()),...field("Recoger",t.hora),
  ...(t.notas?field("Notas",t.notas):[]),
  dash,...center("¡Gracias por su compra!"),...center("Muestre su folio al recoger")
 ].map(l=>l.trimEnd());
};

/* WhatsApp muestra en letra de ancho fijo lo que va entre ``` */
window.ticketText=(t,shop)=>"```\n"+ticketLines(t,shop).join("\n")+"\n```";

window.ticketCanvas=(t,shop)=>{
 const lines=ticketLines(t,shop),size=26,lh=36,pad=34,c=document.createElement("canvas"),g=c.getContext("2d");
 const font=b=>`${b?"bold ":""}${size}px "Courier New",ui-monospace,monospace`;
 g.font=font(true);
 c.width=Math.ceil(g.measureText("0".repeat(W)).width)+pad*2;c.height=lines.length*lh+pad*2;
 g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.fillStyle="#111";g.textBaseline="top";
 lines.forEach((l,i)=>{g.font=font(i===0||/^(FOLIO|TOTAL|Estado)/.test(l));g.fillText(l,pad,pad+i*lh)});
 return c;
};
}
