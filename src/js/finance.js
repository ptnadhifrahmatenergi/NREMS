import {create,read,patch,addAudit} from "./db.js";
import {today} from "./utils.js";

export function calcTax({qty=0,price=0,ppnRate=0,pbbkbRate=0,other=0}){
  const subtotal=Number(qty)*Number(price);
  const ppn=subtotal*Number(ppnRate)/100;
  const pbbkb=subtotal*Number(pbbkbRate)/100;
  return {subtotal,ppn,pbbkb,other:Number(other),total:subtotal+ppn+pbbkb+Number(other)};
}
export async function recordPayment(user,payment){
  const invoices=await read("invoices");
  const inv=invoices[payment.invoiceId];
  if(!inv)throw new Error("Invoice tidak ditemukan.");
  const amount=Number(payment.jumlah);
  if(!Number.isFinite(amount)||amount<=0)throw new Error("Jumlah pembayaran harus lebih dari nol.");
  const paid=Number(inv.paid||0);
  const remaining=Number(inv.total||0)-paid;
  if(amount>remaining)throw new Error("Pembayaran melebihi sisa piutang.");
  const nextPaid=paid+amount;
  const status=nextPaid>=Number(inv.total||0)?"Lunas":"Sebagian";
  await create("payments",{...payment,jumlah:amount,createdAt:Date.now(),createdBy:user.uid});
  await patch(`invoices/${payment.invoiceId}`,{paid:nextPaid,remaining:Number(inv.total||0)-nextPaid,status,updatedAt:Date.now()});
  await addAudit(user,"PAYMENT","Pembayaran",`Pembayaran invoice ${inv.nomor||payment.invoiceId}`);
}
export async function createInvoiceFromSale(user,sale){
  const total=Number(sale.subtotal||0)+Number(sale.ppn||0)+Number(sale.pajakLain||0);
  const invoice={nomor:`INV-${Date.now()}`,tanggal:today(),customer:sale.customer,referensi:sale.nomor,subtotal:Number(sale.subtotal||0),ppn:Number(sale.ppn||0),pajakLain:Number(sale.pbbkb||0),total,paid:0,remaining:total,status:"Belum Bayar",createdAt:Date.now(),createdBy:user.uid};
  const key=await create("invoices",invoice);
  await addAudit(user,"CREATE","Invoice",`Membuat invoice ${invoice.nomor}`);
  return key;
}
export function buildProfitLoss(data){
  const sales=Object.values(data.sales||{}).reduce((s,x)=>s+Number(x.subtotal||0),0);
  const transportIncome=Object.values(data.invoices||{}).reduce((s,x)=>s+Number(x.subtotal||0),0);
  const expenses=Object.values(data.expenses||{}).reduce((s,x)=>s+Number(x.jumlah||0),0);
  const vendorBills=Object.values(data.vendor_bills||{}).reduce((s,x)=>s+Number(x.jumlah||0),0);
  const driverAdvances=Object.values(data.driver_advances||{}).reduce((s,x)=>s+Number(x.jumlah||0),0);
  const revenue=sales+transportIncome;
  const cost=expenses+vendorBills+driverAdvances;
  return {sales,transportIncome,revenue,expenses,vendorBills,driverAdvances,cost,profit:revenue-cost};
}