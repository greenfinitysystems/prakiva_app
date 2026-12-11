import { PDFDocument, PDFFont, PDFPage, PDFName, PDFImage, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import regularUrl from '../assets/report-fonts/NotoSans-Regular.ttf?url';
import boldUrl from '../assets/report-fonts/NotoSans-Bold.ttf?url';
import type { ControllerReport, ReportChart, ReportSection, ReportTopology } from './report-model';
import { reportBarValue, reportTimestamp } from './report-model';
import { REPORT_KIND_COLORS, REPORT_LOGO_URL, REPORT_MARK_PATHS, REPORT_MARK_BUBBLES, REPORT_PALETTE as palette } from './report-brand';

const color=(hex:string)=>{const value=/^#[0-9a-f]{6}$/i.test(hex)?hex:palette.green;return rgb(parseInt(value.slice(1,3),16)/255,parseInt(value.slice(3,5),16)/255,parseInt(value.slice(5,7),16)/255);};
const kinds=['endpoint','function','sensor','event','actuator','procedure'];
const kindColors=REPORT_KIND_COLORS;
const clean=(value:string)=>[...value].filter(char=>char==='\n'||char==='\t'||char.charCodeAt(0)>=32&&char.charCodeAt(0)!==127).join('').replace(/\t/g,'    ');

class ReportWriter {
    page!:PDFPage;
    y=0;
    width=595.28;
    height=841.89;
    readonly margin=42;
    readonly sectionPages:number[]=[];
    readonly contents:{page:PDFPage;top:number;index:number}[]=[];
    private readonly charset:Set<number>;
    constructor(readonly pdf:PDFDocument,readonly normal:PDFFont,readonly bold:PDFFont,readonly report:ControllerReport,readonly logo:PDFImage){this.charset=new Set(normal.getCharacterSet());}
    mark(x:number,top:number,width:number,fill:string){
        const scale=width/1536;
        for(const path of REPORT_MARK_PATHS)this.page.drawSvgPath(path,{x,y:this.height-top,scale,color:color(fill)});
        for(const bubble of REPORT_MARK_BUBBLES)this.page.drawCircle({x:x+bubble.x*scale,y:this.height-top-bubble.y*scale,size:bubble.r*scale,color:color(fill)});
    }
    safe(value:string){return [...clean(value)].map(char=>char==='\n'||this.charset.has(char.codePointAt(0)!)?char:`[U+${char.codePointAt(0)!.toString(16).toUpperCase()}]`).join('');}
    rect(x:number,top:number,width:number,height:number,fill:string){this.page.drawRectangle({x,y:this.height-top-height,width,height,color:color(fill)});}
    line(x:number,top:number,x2:number,top2:number,stroke=palette.line,thickness=1){this.page.drawLine({start:{x,y:this.height-top},end:{x:x2,y:this.height-top2},color:color(stroke),thickness});}
    text(value:string,x:number,top:number,size=9,bold=false,fill=palette.ink){this.page.drawText(this.safe(value),{x,y:this.height-top-size,font:bold?this.bold:this.normal,size,color:color(fill)});}
    wrap(value:string,width:number,size=9,bold=false):string[]{
        const font=bold?this.bold:this.normal,lines:string[]=[];
        for(const paragraph of this.safe(value).split('\n')){
            let line='';
            for(const word of paragraph.split(/\s+/)){
                if(font.widthOfTextAtSize(line?`${line} ${word}`:word,size)<=width){line=line?`${line} ${word}`:word;continue;}
                if(line){lines.push(line);line='';}
                for(const char of [...word]){if(font.widthOfTextAtSize(line+char,size)>width&&line){lines.push(line);line='';}line+=char;}
            }
            lines.push(line);
        }
        return lines;
    }
    newPage(landscape=false){
        [this.width,this.height]=landscape?[841.89,595.28]:[595.28,841.89];
        this.page=this.pdf.addPage([this.width,this.height]);this.y=78;
        this.rect(0,0,this.width,7,palette.green);
        this.mark(this.margin,20,35,palette.graphite);
        this.text('P R A K I V A',this.margin+44,26,10,true,palette.graphite);
        this.text(this.report.title.toUpperCase(),this.width-230,29,8,true,palette.muted);
        this.line(this.margin,57,this.width-this.margin,57);
    }
    ensure(height:number){if(this.y+height>this.height-58)this.newPage();}
    paragraph(value:string,size=9,fill=palette.muted){
        const lines=this.wrap(value,this.width-this.margin*2,size),lineHeight=size*1.55;
        for(const line of lines){this.ensure(lineHeight);this.text(line,this.margin,this.y,size,false,fill);this.y+=lineHeight;}
        this.y+=8;
    }
    heading(title:string,description?:string){
        this.ensure(100);
        this.rect(this.margin,this.y+3,4,23,palette.green);
        const lines=this.wrap(title,this.width-this.margin*2-20,19,true);
        for(const line of lines){this.text(line,this.margin+16,this.y,19,true,palette.graphite);this.y+=27;}
        this.y+=8;if(description)this.paragraph(description);this.y+=5;
    }
    cover(){
        this.newPage();this.rect(0,0,this.width,455,palette.charcoal);
        this.rect(0,0,12,455,palette.green);this.rect(12,0,5,455,palette.blue);
        this.text('P R A K I V A',this.margin,45,18,true,palette.white);
        this.text('CONTROLLER FIELD NOTES',this.margin,86,9,false,palette.coverMuted);
        this.page.drawImage(this.logo,{x:this.width-this.margin-190,y:this.height-28-190*this.logo.height/this.logo.width,width:190,height:190*this.logo.height/this.logo.width});
        const titles=this.report.title.split(' ');
        titles.forEach((title,index)=>this.text(title,this.margin,145+index*54,43,true,palette.white));
        let top=275;for(const line of this.wrap(this.report.subtitle,390,12)){this.text(line,this.margin,top,12,false,palette.coverText);top+=19;}
        this.text('GENERATED / PHONE CLOCK',this.margin,320,8,true,palette.coverMuted);
        this.text(reportTimestamp(this.report.generatedAt,this.report.generatedTimeZone),this.margin,334,13,true,palette.white);
        this.wrap(this.report.controllerName,this.width-this.margin*2,18,true).slice(0,2).forEach((line,index)=>this.text(line,this.margin,363+index*24,18,true,palette.white));
        this.text(`DEVICE ${this.report.deviceId}`,this.margin,420,8,false,palette.coverMuted);
        this.y=486;
        this.text('AT A GLANCE',this.margin,this.y,9,true,palette.green);this.y+=29;
        const cardWidth=(this.width-this.margin*2-14)/2;
        this.report.metrics.slice(0,4).forEach((metric,index)=>{
            const x=this.margin+(index%2)*(cardWidth+14),top=this.y+Math.floor(index/2)*86;
            this.rect(x,top,cardWidth,72,palette.soft);this.rect(x,top,3,72,index%2?palette.blue:palette.green);
            this.text(metric.label.toUpperCase(),x+13,top+11,7.5,true,palette.muted);
            this.text(metric.value,x+13,top+29,22,true,palette.graphite);
        });
        this.y+=190;this.paragraph(this.report.scope,9,palette.ink);
        this.paragraph(`Collected ${this.report.captureStartedAt} to ${this.report.generatedAt} (phone clock, UTC).`,8);
    }
    table(columns:string[],rows:string[][],contents=false){
        if(!rows.length){this.paragraph('No records available.');return;}
        const available=this.width-this.margin*2;
        const ratios=columns.length===3?[.22,.27,.51]:columns.map((_,index)=>index===0?.38:.62);
        const widths=ratios.map(value=>value*available);
        const header=()=>{this.rect(this.margin,this.y,available,27,palette.graphite);let x=this.margin;columns.forEach((column,i)=>{this.text(column,x+9,this.y+8,8,true,palette.white);x+=widths[i];});this.y+=27;};
        this.ensure(62);header();
        rows.forEach((row,index)=>{
            const cells=columns.map((_,i)=>this.wrap(row[i]??'',widths[i]-18,8.5,i===0)),length=Math.max(...cells.map(cell=>cell.length));
            for(let offset=0;offset<length;){
                if(this.y+30>this.height-58){this.newPage();header();}
                const count=Math.min(length-offset,Math.max(1,Math.floor((this.height-58-this.y-16)/12))),height=count*12+16;
                this.rect(this.margin,this.y,available,height,index%2===0?palette.soft:palette.white);
                if(contents&&offset===0)this.contents.push({page:this.page,top:this.y,index});
                let x=this.margin;
                cells.forEach((lines,i)=>{lines.slice(offset,offset+count).forEach((line,j)=>this.text(line,x+9,this.y+8+j*12,8.5,i===0,i===0?palette.ink:palette.muted));x+=widths[i];});
                this.y+=height;offset+=count;
                if(offset<length){this.newPage();header();}
            }
        });this.y+=17;
    }
    meter(meter:NonNullable<ReportSection['meter']>){
        this.ensure(75);const ratio=meter.total>0?Math.max(0,Math.min(1,meter.used/meter.total)):0;
        this.text(meter.label,this.margin,this.y,10,true);this.text(`${(ratio*100).toFixed(1)}% used`,this.width-this.margin-100,this.y,9,true,palette.green);this.y+=24;
        this.rect(this.margin,this.y,this.width-this.margin*2,13,palette.soft);this.rect(this.margin,this.y,(this.width-this.margin*2)*ratio,13,palette.green);this.y+=34;
    }
    bars(bars:NonNullable<ReportSection['bars']>){
        const maximum=Math.max(...bars.map(bar=>bar.value),0.001),available=this.width-this.margin*2;
        for(const [i,bar]of bars.entries()){
            this.ensure(36);const label=this.wrap(bar.label,140,8)[0];
            this.text(label,this.margin,this.y+3,8,true);this.rect(this.margin+148,this.y,available-270,16,palette.soft);
            this.rect(this.margin+148,this.y,(available-270)*Math.max(0,bar.value)/maximum,16,i%2?palette.blue:palette.green);
            this.text(reportBarValue(bar),this.width-this.margin-115,this.y+3,8,false,palette.muted);this.y+=29;
        }this.y+=10;
    }
    chart(chart:ReportChart){
        this.ensure(252);this.text(chart.title,this.margin,this.y,10,true);this.y+=25;
        const x=this.margin+39,y=this.y,w=this.width-this.margin*2-55,h=150;
        const min=chart.min,max=chart.max>min?chart.max:min+1;
        const px=(value:number)=>x+Math.max(0,Math.min(24,value))/24*w,py=(value:number)=>y+h-(Math.max(min,Math.min(max,value))-min)/(max-min)*h;
        this.rect(x,y,w,h,palette.soft);
        for(let i=0;i<=4;i++){const top=y+i*h/4;this.line(x,top,x+w,top);this.text((max-(max-min)*i/4).toFixed(1),this.margin,top-4,7,false,palette.muted);}
        for(let hour=0;hour<=24;hour+=6){this.line(px(hour),y,px(hour),y+h);this.text(`${String(hour).padStart(2,'0')}:00`,px(hour)-11,y+h+8,7,false,palette.muted);}
        const points=[...chart.points].sort((a,b)=>a.x-b.x);
        for(let i=1;i<points.length;i++){
            const a=points[i-1],b=points[i];
            if(chart.binary){this.line(px(a.x),py(a.y),px(b.x),py(a.y),chart.color,2);this.line(px(b.x),py(a.y),px(b.x),py(b.y),chart.color,2);}
            else this.line(px(a.x),py(a.y),px(b.x),py(b.y),chart.color,2);
        }
        for(const point of points)this.page.drawCircle({x:px(point.x),y:this.height-py(point.y),size:3,color:color(chart.color),borderColor:color(palette.white),borderWidth:1});
        this.y=y+h+31;this.paragraph(`Controller schedule time / ${chart.unit||'normalized output'}. ${chart.binary?'Binary levels follow declared transitions.':'Markers show declared control points; connecting lines are a visual guide, not a plot of interpolated runtime output.'}`,7.5);
    }
    topology(graph:ReportTopology){
        const pages=Math.max(1,...kinds.map(kind=>Math.ceil(graph.nodes.filter(node=>node.kind===kind).length/7)));
        for(let part=0;part<pages;part++){
            this.newPage(true);this.text(`DECLARED CONNECTIONS ${part+1} / ${pages}`,this.margin,this.y,19,true,palette.graphite);this.y+=35;
            this.paragraph('Data, event and command relationships. Only links between nodes on this sheet are drawn; the connection index lists all links.',8);
            const width=(this.width-this.margin*2-5*15)/6,start=this.y+30,positions=new Map<string,{x:number;top:number}>();
            kinds.forEach((kind,column)=>{
                const x=this.margin+column*(width+15);this.rect(x,this.y,width,23,kindColors[column]);this.text(kind.toUpperCase(),x+7,this.y+6,7.5,true,palette.white);
                graph.nodes.filter(node=>node.kind===kind).slice(part*7,part*7+7).forEach((node,index)=>positions.set(node.id,{x,top:start+index*49}));
            });
            for(const edge of graph.edges){const a=positions.get(edge.source),b=positions.get(edge.target);if(a&&b){
                const dx=b.x-a.x,dy=b.top-a.top,length=Math.hypot(dx,dy);if(!length)continue;
                const scale=Math.min(dx?width/2/Math.abs(dx):Infinity,dy?20/Math.abs(dy):Infinity);
                const ax=a.x+width/2+dx*scale,ay=a.top+20+dy*scale,bx=b.x+width/2-dx*scale,by=b.top+20-dy*scale,ux=dx/length,uy=dy/length;
                this.line(ax,ay,bx,by,palette.line,.7);this.line(bx,by,bx-ux*5-uy*2,by-uy*5+ux*2,palette.muted,.8);this.line(bx,by,bx-ux*5+uy*2,by-uy*5-ux*2,palette.muted,.8);
            }}
            for(const node of graph.nodes){const pos=positions.get(node.id);if(!pos)continue;this.rect(pos.x,pos.top,width,39,palette.soft);this.rect(pos.x,pos.top,3,39,kindColors[kinds.indexOf(node.kind)]??palette.green);this.wrap(node.label,width-14,7.2,true).slice(0,2).forEach((line,index)=>this.text(line,pos.x+7,pos.top+8+index*10,7.2,true));}
        }
        this.newPage();
    }
    section(section:ReportSection){
        if(section.topology){this.sectionPages.push(this.pdf.getPageCount()+1);this.topology(section.topology);return;}
        this.ensure(100);this.sectionPages.push(this.pdf.getPageCount());
        this.heading(section.title,section.description);
        if(section.meter)this.meter(section.meter);
        if(section.bars?.length)this.bars(section.bars);
        if(section.chart)this.chart(section.chart);
        if(section.rows)this.table(section.columns??['Property','Definition / observation'],section.rows);
        for(const note of section.notes??[])this.paragraph(note,8);
    }
    summaryCardHeight(section:ReportSection,width:number){
        const w=width-28,lines=(value:string,size=8.5,bold=false)=>this.wrap(value,w,size,bold).length;
        let height=28+lines(section.title,11,true)*15;
        if(section.description)height+=lines(section.description)*12+7;
        if(section.headline)height+=lines(section.headline.value,22,true)*27+lines(section.headline.label)*12+8;
        if(section.meter)height+=31;
        if(section.bars?.length)height+=section.bars.length*23+5;
        for(const row of section.rows??[])height+=Math.max(this.wrap(row[0]??'',w*.42,8).length,this.wrap(row.slice(1).join(' / '),w*.53,8.5,true).length)*12+7;
        for(const note of section.notes??[])height+=lines(note,8)*11+6;
        return height;
    }
    summaryCard(section:ReportSection,x:number,top:number,width:number,height:number){
        this.page.drawRectangle({x,y:this.height-top-height,width,height,color:color(palette.white),borderColor:color(palette.line),borderWidth:.7});
        const left=x+14,w=width-28;let y=top+14;
        const paragraph=(value:string,size:number,bold:boolean,fill:string,lineHeight:number)=>{for(const line of this.wrap(value,w,size,bold)){this.text(line,left,y,size,bold,fill);y+=lineHeight;}};
        paragraph(section.title,11,true,palette.graphite,15);y+=5;
        if(section.description){paragraph(section.description,8.5,false,palette.muted,12);y+=7;}
        if(section.headline){paragraph(section.headline.value,22,true,palette.graphite,27);paragraph(section.headline.label,8.5,false,palette.muted,12);y+=8;}
        if(section.meter){const ratio=section.meter.total>0?Math.max(0,Math.min(1,section.meter.used/section.meter.total)):0;this.text(`${section.meter.label}: ${(ratio*100).toFixed(1)}%`,left,y,8,false,palette.muted);y+=14;this.rect(left,y,w,7,palette.soft);this.rect(left,y,w*ratio,7,palette.green);y+=17;}
        if(section.bars?.length){const maximum=Math.max(...section.bars.map(bar=>bar.value),.001);for(const bar of section.bars){this.text(this.wrap(bar.label,w*.31,8)[0],left,y+2,8,false,palette.muted);this.rect(left+w*.33,y,w*.43,12,palette.soft);this.rect(left+w*.33,y,w*.43*Math.max(0,bar.value)/maximum,12,palette.green);this.text(reportBarValue(bar),left+w*.79,y+2,7.5,true,palette.graphite);y+=23;}y+=5;}
        for(const row of section.rows??[]){
            const labels=this.wrap(row[0]??'',w*.42,8),values=this.wrap(row.slice(1).join(' / '),w*.53,8.5,true);
            labels.forEach((line,index)=>this.text(line,left,y+index*12,8,false,palette.muted));values.forEach((line,index)=>this.text(line,left+w*.47,y+index*12,8.5,true,palette.ink));
            y+=Math.max(labels.length,values.length)*12+7;
        }
        for(const note of section.notes??[]){paragraph(note,8,false,palette.muted,11);y+=6;}
    }
    summary(){
        for(const group of this.report.summaryGroups??[]){
            const start=(continued=false)=>{
                this.newPage();this.rect(this.margin,75,this.width-this.margin*2,88,palette.charcoal);
                this.text(this.report.title,this.margin+14,88,20,true,palette.white);
                this.wrap(this.report.controllerName,this.width-this.margin*2-125,10,true).slice(0,2).forEach((line,index)=>this.text(line,this.margin+14,116+index*12,10,true,palette.white));
                this.text(reportTimestamp(this.report.generatedAt,this.report.generatedTimeZone),this.margin+14,145,8,false,palette.coverText);
                this.page.drawImage(this.logo,{x:this.width-this.margin-90,y:this.height-88-76*this.logo.height/this.logo.width,width:76,height:76*this.logo.height/this.logo.width});
                this.y=179;this.text(`${group.title}${continued?' / continued':''}`,this.margin,this.y,15,true,palette.graphite);this.y+=25;this.paragraph(group.description,8.5);this.y+=3;
            };
            start();
            for(const [rowIndex,row] of group.rows.entries()){
                const gap=14,width=(this.width-this.margin*2-gap*(row.length-1))/row.length;
                const height=Math.max(...row.map(card=>this.summaryCardHeight(card,width)));
                if(this.y+height>this.height-58)start(true);
                if(this.y+height>this.height-58){
                    // Unusually long text must remain readable rather than shrink or clip.
                    for(const card of row){this.section({...card,description:[card.headline?`${card.headline.value} / ${card.headline.label}`:'',card.description].filter(Boolean).join(' ')});}
                    if(rowIndex<group.rows.length-1)start(true);continue;
                }
                row.forEach((card,index)=>this.summaryCard(card,this.margin+index*(width+gap),this.y,width,height));this.y+=height+14;
            }
        }
    }
    finish(){
        const pages=this.pdf.getPages();
        for(const entry of this.contents){
            const target=this.sectionPages[entry.index];if(!target)continue;
            this.page=entry.page;this.width=entry.page.getWidth();this.height=entry.page.getHeight();
            this.text(String(target),this.margin+9,entry.top+8,8.5,true,palette.green);
            entry.page.node.addAnnot(this.pdf.context.register(this.pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[this.margin,this.height-entry.top-28,this.width-this.margin,this.height-entry.top],Border:[0,0,0],Dest:[pages[target-1].ref,PDFName.of('Fit')]})));
        }
        pages.forEach((page,index)=>{
            this.page=page;this.width=page.getWidth();this.height=page.getHeight();
            this.line(this.margin,this.height-41,this.width-this.margin,this.height-41);
            this.text(`PRAKIVA / ${this.report.kind.toUpperCase()} / ${this.report.deviceId.slice(0,8)}`,this.margin,this.height-30,7,false,palette.muted);
            const stamp=reportTimestamp(this.report.generatedAt,this.report.generatedTimeZone);
            this.text(stamp,this.width-this.margin-62-this.normal.widthOfTextAtSize(this.safe(stamp),7),this.height-30,7,false,palette.muted);
            this.text(`${index+1} / ${pages.length}`,this.width-this.margin-38,this.height-30,7,true,palette.green);
        });
    }
}

/** No HTML renderer, remote fonts, network service or controller writes are involved. */
export async function generateReportPdf(report:ControllerReport,fontBytes?:{regular:Uint8Array;bold:Uint8Array;logo:Uint8Array}):Promise<{bytes:Uint8Array;pageCount:number}>{
    const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
    const fontData=fontBytes??await (async()=>{
        const responses=await Promise.all([fetch(regularUrl),fetch(boldUrl),fetch(REPORT_LOGO_URL)]);
        if(responses.some(response=>!response.ok))throw new Error('The bundled report fonts or logo could not be loaded.');
        const [regular,bold,logo]=await Promise.all(responses.map(response=>response.arrayBuffer()));return {regular:new Uint8Array(regular),bold:new Uint8Array(bold),logo:new Uint8Array(logo)};
    })();
    const [normal,bold]=await Promise.all([pdf.embedFont(fontData.regular,{subset:true}),pdf.embedFont(fontData.bold,{subset:true})]);
    pdf.setTitle(`PRAKIVA — ${report.title} — ${report.controllerName}`);pdf.setAuthor('PRAKIVA');pdf.setCreator('PRAKIVA offline reports');pdf.setSubject(report.scope);pdf.setCreationDate(new Date(report.generatedAt));pdf.setModificationDate(new Date(report.generatedAt));
    const logo=await pdf.embedPng(fontData.logo);
    const writer=new ReportWriter(pdf,normal,bold,report,logo);
    if(report.format==='summary'){
        writer.summary();writer.finish();return {bytes:await pdf.save(),pageCount:pdf.getPageCount()};
    }
    writer.cover();writer.newPage();
    writer.heading('About this record');for(const note of report.coverage)writer.paragraph(note);
    writer.paragraph('Fonts are embedded for offline viewing and printing. Characters outside the bundled font coverage are printed as Unicode code-point labels.');
    writer.heading('Inside this report');
    writer.table(['Page','Contents'],report.sections.map(section=>['',section.title]),true);
    writer.newPage();for(const section of report.sections)writer.section(section);
    writer.finish();return {bytes:await pdf.save(),pageCount:pdf.getPageCount()};
}
