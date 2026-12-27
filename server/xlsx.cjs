"use strict";
// Minimal XLSX writer: uncompressed OpenXML package; all user strings are inline text, never formulas.
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const packageNs="http://schemas.openxmlformats.org/package/2006";
const sheetNs="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNs="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const esc=x=>String(x??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
function crc(buf){let x=-1;for(const byte of buf)x=(x>>>8)^crcTable[(x^byte)&255];return (~x)>>>0;}
function zip(files){
 const local=[],central=[];let offset=0,length=0;
 for(const [name,text] of Object.entries(files)){
  const bytes=Buffer.from(text),n=Buffer.from(name),c=crc(bytes),h=Buffer.alloc(30),d=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(c,14);h.writeUInt32LE(bytes.length,18);h.writeUInt32LE(bytes.length,22);h.writeUInt16LE(n.length,26);
  d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(33,14);d.writeUInt32LE(c,16);d.writeUInt32LE(bytes.length,20);d.writeUInt32LE(bytes.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(offset,42);
  local.push(h,n,bytes);central.push(d,n);offset+=h.length+n.length+bytes.length;length+=d.length+n.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
function col(i){let c="";for(++i;i>0;i=Math.floor((i-1)/26))c=String.fromCharCode(65+(i-1)%26)+c;return c;}
function xlsx(sheets){
 const worksheet="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
 const files={
  "[Content_Types].xml":xml+'<Types xmlns="'+packageNs+'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="'+worksheet+'"/>').join("")+"</Types>",
  "_rels/.rels":xml+'<Relationships xmlns="'+packageNs+'/relationships"><Relationship Id="rId1" Type="'+relNs+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  "xl/workbook.xml":xml+'<workbook xmlns="'+sheetNs+'" xmlns:r="'+relNs+'"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+esc(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+"</sheets></workbook>",
  "xl/_rels/workbook.xml.rels":xml+'<Relationships xmlns="'+packageNs+'/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNs+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+"</Relationships>"
 };
 sheets.forEach(([,rows],i)=>{files["xl/worksheets/sheet"+(i+1)+".xml"]=xml+'<worksheet xmlns="'+sheetNs+'"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetData>'+rows.map((row,y)=>'<row r="'+(y+1)+'">'+row.map((v,x)=>{
  const pos=col(x)+(y+1);
  return typeof v==="number"&&Number.isFinite(v)?'<c r="'+pos+'"><v>'+v+'</v></c>':'<c r="'+pos+'" t="inlineStr"><is><t xml:space="preserve">'+esc(String(v??"").slice(0,32767))+'</t></is></c>';
 }).join("")+'</row>').join("")+"</sheetData></worksheet>";});
 return zip(files);
}
module.exports={xlsx};
