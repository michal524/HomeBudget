// Report data is taken exclusively from the currently authorized and filtered
// snapshot. Both formats are generated locally, with no external service.
const plMoney=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
const plPercent=new Intl.NumberFormat('pl-PL',{style:'percent',maximumFractionDigits:1});
const display=(value,type)=>value==null?'—':type==='money'?plMoney.format(value):type==='percent'?plPercent.format(value):String(value);
const cash=v=>v==null?null:v/100;
const totalCells=t=>t?[cash(t.budget),cash(t.approved),cash(t.available),cash(t.pending),cash(t.settled),t.usage]:[null,null,null,null,null,null];
const cols=(labels,types,widths)=>labels.map((label,i)=>({label,type:types[i]||'text',width:widths[i]||20}));
const metricsCols=cols(['Zakres','Budżet (PLN)','Zatwierdzone (PLN)','Dostępne (PLN)','Oczekujące (PLN)','Rozliczone (PLN)','Wykorzystanie'],['text','money','money','money','money','money','percent'],[30,22,22,22,22,22,20]);
export function reportDocument(report,{scope,today}){
 const p=report.period?.label||'Brak okresu',q=report.comparison?.label||'Brak porównania';
 const f=report.forecast,c=report.comparability;
 const sections=[
 {name:'Podsumowanie',title:'Podsumowanie finansowe i porównanie okresów',columns:metricsCols,rows:[[p,...totalCells(report.current)],[q,...totalCells(report.prior)]],notes:[
  'Zatwierdzone wydatki uwzględniają korekty; oczekujące nie pomniejszają budżetu.',
  'Rozliczenie dokumentów nie oznacza potwierdzenia płatności.',
  c?'Zmiana wydatków: '+display(cash(c.difference),'money')+'; zmiana względna: '+display(c.relative,'percent')+'; różnica wykorzystania: '+(c.usageDifference==null?'—':(100*c.usageDifference).toFixed(1)+' p.p.')+'.':'Brak danych do porównania.',
  ...(c?.differentDepartments?['Uwaga: skład działów w porównywanych okresach jest różny.']:[]),
  ...(report.period?.active||report.comparison?.active?['Uwaga: aktywny okres jest niezamknięty. Okresy mogą mieć różną długość.']:['Okresy mogą mieć różną długość.'])
 ]},
 {name:'Działy',title:'Budżety poszczególnych działów',columns:metricsCols,rows:report.selected.map(r=>[r.department,...totalCells({budget:r.budget,approved:r.approved,available:r.budget-r.approved,pending:r.pending,settled:r.settled,usage:r.budget?r.approved/r.budget:null})]),notes:[]},
 {name:'Kategorie',title:'Struktura zatwierdzonych wydatków według kategorii',columns:cols(['Kategoria','Wydatki (PLN)','Udział'],['text','money','percent'],[45,25,20]),rows:report.categories.map(r=>[r.label,cash(r.amount),report.current?.approved?r.amount/report.current.approved:null]),notes:['Limity kategorii są odrębnymi ograniczeniami, nie dodatkowymi budżetami.'],chart:report.categories.slice(0,8).map(r=>({label:r.label,amount:r.amount}))},
 {name:'Miesiące',title:'Wydatki według miesiąca decyzji (UTC)',columns:cols(['Okres budżetowy','Miesiąc decyzji','Zatwierdzone (PLN)'],['text','text','money'],[32,22,26]),rows:[...report.monthly.map(r=>[p,r.label,cash(r.amount)]),...(report.comparison?.id!==report.period?.id?report.previousMonthly.map(r=>[q,r.label,cash(r.amount)]):[])],notes:['Miesiące są przypisane według daty zatwierdzenia, nie daty płatności. Korekty zmieniają kwotę pierwotnego miesiąca. Brak miesiąca w tabeli oznacza brak zatwierdzonych wydatków w tym miesiącu, nie brak budżetu.'],chart:report.monthly.slice(-12).map(r=>({label:r.label,amount:r.amount}))},
 {name:'Okresy',title:'Historia dostępnych okresów budżetowych',columns:metricsCols,rows:report.history.map(r=>[r.period.label+(r.period.active?' (aktywny)':''),...totalCells(r.totals)]),notes:['Każdy okres jest niezależnym przydziałem; nie dodajemy do niego ponownie budżetów archiwalnych.']},
 {name:'Lata',title:'Porównanie roczne zarejestrowanych okresów',columns:cols(['Rok','Liczba okresów',...metricsCols.slice(1).map(c=>c.label)],['text','number',...metricsCols.slice(1).map(c=>c.type)],[16,18,...metricsCols.slice(1).map(c=>c.width)]),rows:report.annual.map(r=>[r.year,r.periods,...totalCells(r.totals)]),notes:['Sumujemy wyłącznie istniejące, niepokrywające się okresy danego roku. Brakujące okresy nie są traktowane jako budżet zerowy. Okres początkowy bez dat jest wyłączony z porównania rocznego.']},
 {name:'Prognoza',title:'Prognoza wykorzystania budżetu',columns:cols(['Scenariusz','Przewidywane wydatki (PLN)','Różnica wobec budżetu (PLN)'],['text','money','money'],[40,30,30]),rows:f.reason?[]:[['Oszczędny (-20% tempa)',cash(f.low),cash(f.budget-f.low)],['Bazowy',cash(f.base),cash(f.budget-f.base)],['Podwyższony (+20% tempa)',cash(f.high),cash(f.budget-f.high)]],notes:f.reason?[f.reason]:['Upłynęło '+f.elapsed+' z '+f.duration+' dni. Średnie tempo: '+display(cash(f.daily),'money')+'/dzień.','Ekstrapolacja liniowa zatwierdzonych wydatków; scenariusze zmieniają tylko tempo pozostałych dni. Oczekujące zgłoszenia nie są dodawane. Wynik to szacunek, nie gwarancja ani plan płatności.']}
 ];
 if(report.invoices){const i=report.invoices;sections.push({name:'Faktury i płatności',title:'Rejestr faktur i płatności – wybrany okres',columns:cols(['Wskaźnik','Wartość'],['text','money'],[55,30]),rows:[['Wartość aktywnych faktur',cash(i.registered)],['Zarejestrowane płatności netto',cash(i.paid)],['Pozostało do zapłaty',cash(i.outstanding)],['Po terminie',cash(i.overdue)]],notes:['Liczba aktywnych faktur: '+i.count+'. Po terminie: '+i.overdueCount+'.',...(report.invoiceScope==='own'?['Obejmuje wyłącznie faktury własnych wydatków.']:[]),'Stan rejestru na dzień raportu; nie jest potwierdzeniem bankowym. Faktury nie są dodawane ponownie do wydatków.']});}
 return {title:'Budżet Twojej Organizacji',subtitle:'Raport analiz finansowych',scope,period:p,comparison:q,today,sections};
}
const enc=new TextEncoder();
const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const pre='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packNs='http://schemas.openxmlformats.org/package/2006/relationships';
const ctNs='http://schemas.openxmlformats.org/package/2006/content-types';
function column(n){let out='';for(n++;n>0;n=Math.floor((n-1)/26))out=String.fromCharCode(65+(n-1)%26)+out;return out;}
function cell(value,col,row,style){
 const ref=column(col)+row;
 if(value==null)return '<c r="'+ref+'" s="'+style+'"/>';
 if(typeof value==='number'&&Number.isFinite(value))return '<c r="'+ref+'" s="'+style+'"><v>'+value+'</v></c>';
 // inline string, never formula, even for user-controlled names.
 return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
}
function worksheet(doc,section){
 const n=section.columns.length,last=column(n-1);
 const meta=[doc.title+' | '+section.title,'Zakres: '+doc.scope+' | Okres: '+doc.period+' | Porównanie: '+doc.comparison,'Data raportu: '+doc.today+' | PLN'];
 const rows=meta.map((s,i)=>'<row r="'+(i+1)+'" ht="'+(i===0?30:24)+'" customHeight="1">'+cell(s,0,i+1,i===0?1:2)+'</row>');
 rows.push('<row r="4" ht="32" customHeight="1">'+section.columns.map((c,i)=>cell(c.label,i,4,3)).join('')+'</row>');
 const actual=section.rows.length?section.rows:[['Brak danych']];
 actual.forEach((r,i)=>rows.push('<row r="'+(i+5)+'" ht="25" customHeight="1">'+r.map((v,j)=>cell(v,j,i+5,section.columns[j]?.type==='money'?4:section.columns[j]?.type==='percent'?5:6)).join('')+'</row>'));
 const end=actual.length+4;
 section.notes.forEach((s,i)=>rows.push('<row r="'+(end+i+2)+'" ht="40" customHeight="1">'+cell(s,0,end+i+2,2)+'</row>'));
 const merge=[1,2,3,...section.notes.map((_,i)=>end+i+2)].map(i=>'<mergeCell ref="A'+i+':'+last+i+'"/>');
 return pre+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+section.columns.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+c.width+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.join('')+'</sheetData><autoFilter ref="A4:'+last+end+'"/><mergeCells count="'+merge.length+'">'+merge.join('')+'</mergeCells><pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
const styles=pre+`<styleSheet xmlns="${ns}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;PLN&quot;"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/><color rgb="FF172B3B"/></font><font><b/><sz val="16"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17624F"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F5F3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFDCE5E9"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data){let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function header(size,values){const out=new Uint8Array(size),view=new DataView(out.buffer);for(const [offset,width,value] of values)view['setUint'+width](offset,value,true);return out;}
function concatenate(parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let pos=0;for(const p of parts){out.set(p,pos);pos+=p.length;}return out;}
export function zipFiles(files){
 const local=[],central=[];let offset=0;
 for(const [path,value] of Object.entries(files)){
  const name=enc.encode(path),data=typeof value==='string'?enc.encode(value):value,crc=crc32(data);
  const a=header(30,[[0,32,0x04034b50],[4,16,20],[6,16,0x800],[14,32,crc],[18,32,data.length],[22,32,data.length],[26,16,name.length]]);
  const b=header(46,[[0,32,0x02014b50],[4,16,20],[6,16,20],[8,16,0x800],[16,32,crc],[20,32,data.length],[24,32,data.length],[28,16,name.length],[42,32,offset]]);
  local.push(a,name,data);central.push(b,name);offset+=a.length+name.length+data.length;
 }
 const cd=concatenate(central),count=Object.keys(files).length;
 return concatenate([...local,cd,header(22,[[0,32,0x06054b50],[8,16,count],[10,16,count],[12,32,cd.length],[16,32,offset]])]);
}
export function workbookBytes(doc){
 const sheets=doc.sections,relations=sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNs+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>');
 const files={
 '[Content_Types].xml':pre+'<Types xmlns="'+ctNs+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>',
 '_rels/.rels':pre+'<Relationships xmlns="'+packNs+'"><Relationship Id="rId1" Type="'+relNs+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':pre+'<workbook xmlns="'+ns+'" xmlns:r="'+relNs+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xml(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
 'xl/_rels/workbook.xml.rels':pre+'<Relationships xmlns="'+packNs+'">'+relations.join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+relNs+'/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles
 };
 sheets.forEach((s,i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=worksheet(doc,s));
 return zipFiles(files);
}
// A standards-compatible PDF container with JPEG page images. Drawing text
// through the browser supports Polish glyphs with installed system fonts.
export function pdfBytes(images){
 const parts=[enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')],offsets=[0];let length=parts[0].length;
 const append=value=>{const bytes=typeof value==='string'?enc.encode(value):value;parts.push(bytes);length+=bytes.length;};
 function obj(id,content){offsets[id]=length;append(id+' 0 obj\n');for(const p of Array.isArray(content)?content:[content])append(p);append('\nendobj\n');}
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 for(const [i,image] of images.entries()){
  const page=3+i*3,img=page+1,stream=page+2;
  obj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+stream+' 0 R >>');
  obj(img,['<< /Type /XObject /Subtype /Image /Width '+image.width+' /Height '+image.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.bytes.length+' >>\nstream\n',image.bytes,'\nendstream']);
  const command='q\n842 0 0 595 0 0 cm\n/Im0 Do\nQ\n';
  obj(stream,'<< /Length '+enc.encode(command).length+' >>\nstream\n'+command+'endstream');
 }
 const xref=length;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return concatenate(parts);
}
export function renderReportPdf(doc){
 const width=1400,height=990,margin=58,bottom=height-64,images=[];
 let canvas,ctx,y,pageNumber=0,sectionTitle='';
 function text(value,x,y,size=19,color='#172b3b',weight='400'){ctx.font=weight+' '+size+'px Arial, sans-serif';ctx.fillStyle=color;ctx.textBaseline='top';ctx.fillText(String(value),x,y);}
 function wrap(value,max,size=18,weight='400'){
  ctx.font=weight+' '+size+'px Arial, sans-serif';
  const lines=[];let line='';
  for(const word of String(value).split(/\s+/)){
   const combined=line?line+' '+word:word;
   if(ctx.measureText(combined).width<=max){line=combined;continue;}
   if(line)lines.push(line);line='';
   let segment='';for(const char of word){if(segment&&ctx.measureText(segment+char).width>max){lines.push(segment);segment='';}segment+=char;}line=segment;
  }
  if(line||!lines.length)lines.push(line);return lines;
 }
 function finish(){
  ctx.fillStyle='#dce5e9';ctx.fillRect(margin,height-48,width-2*margin,1);
  text('Budżet Twojej Organizacji  |  Raport wygenerowany lokalnie',margin,height-34,14,'#526372');
  text('Strona '+pageNumber,width-margin-92,height-34,14,'#526372');
  const bytes=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',.92).split(',')[1]),c=>c.charCodeAt(0));
  images.push({bytes,width:canvas.width,height:canvas.height});canvas.width=1;canvas.height=1;
 }
 function start(title,continued=false){
  if(canvas)finish();
  sectionTitle=title;pageNumber++;
  canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;ctx=canvas.getContext('2d');ctx.scale(2,2);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#17624f';ctx.fillRect(0,0,width,122);
  text(doc.title,margin,24,36,'#fff','700');text(doc.subtitle,margin,76,21,'#e1f3eb');
  text('Data: '+doc.today,width-margin-205,82,18,'#fff');
  y=146;
  for(const line of wrap('Zakres: '+doc.scope+'  |  Okres: '+doc.period+'  |  Porównanie: '+doc.comparison,width-margin*2,18)){text(line,margin,y,18,'#526372');y+=23;}
  y+=12;
  for(const line of wrap(title+(continued?' (ciąg dalszy)':''),width-margin*2,28,'700')){text(line,margin,y,28,'#172b3b','700');y+=34;}
  y+=12;
 }
 function ensure(h){if(y+h>bottom)start(sectionTitle,true);}
 for(const section of doc.sections){
  start(section.title);
  const tableWidth=width-2*margin,total=section.columns.reduce((s,c)=>s+c.width,0),widths=section.columns.map(c=>tableWidth*c.width/total);
  const drawHeader=()=>{let x=margin;const lines=section.columns.map((c,i)=>wrap(c.label,widths[i]-20,16,'700')),h=Math.max(...lines.map(a=>a.length))*20+20;ctx.fillStyle='#17624f';ctx.fillRect(margin,y,tableWidth,h);for(let i=0;i<lines.length;i++){lines[i].forEach((l,j)=>text(l,x+10,y+10+j*20,16,'#fff','700'));x+=widths[i];}y+=h;};
  drawHeader();
  const actual=section.rows.length?section.rows:[['Brak danych']];
  for(const [index,row] of actual.entries()){
   const lines=section.columns.map((c,i)=>wrap(display(row[i],c.type),widths[i]-20,16));
   const h=Math.max(42,...lines.map(l=>l.length*20+16));
   if(y+h>bottom){start(sectionTitle,true);drawHeader();}
   ctx.fillStyle=index%2?'#f1f5f4':'#fff';ctx.fillRect(margin,y,tableWidth,h);
   let x=margin;lines.forEach((list,i)=>{list.forEach((line,j)=>text(line,x+10,y+8+j*20,16));x+=widths[i];});
   ctx.fillStyle='#dce5e9';ctx.fillRect(margin,y+h-1,tableWidth,1);y+=h;
  }
  if(section.chart?.length){
   y+=22;ensure(38);text('Wydatki zatwierdzone – wybrane pozycje',margin,y,20,'#172b3b','700');y+=36;
   const max=Math.max(1,...section.chart.map(r=>r.amount));
   for(const r of section.chart){
    const labels=wrap(r.label,290,16),h=Math.max(38,labels.length*20+10);ensure(h);
    labels.forEach((l,i)=>text(l,margin,y+i*20,16));
    ctx.fillStyle='#e2ece8';ctx.fillRect(margin+310,y+2,tableWidth-550,21);ctx.fillStyle='#17624f';ctx.fillRect(margin+310,y+2,(tableWidth-550)*r.amount/max,21);
    text(plMoney.format(r.amount/100),width-margin-215,y+3,16,'#172b3b','700');y+=h;
   }
  }
  y+=20;
  for(const note of section.notes){
   const lines=wrap(note,tableWidth-28,16);for(const line of lines){ensure(23);text(line,margin+10,y,16,'#526372');y+=22;}y+=8;
  }
 }
 if(canvas)finish();
 return pdfBytes(images);
}
export function downloadReport(bytes,name,type){
 const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
