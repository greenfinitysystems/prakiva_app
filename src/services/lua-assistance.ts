import type { FunctionCapabilities } from './controller-api';
import type { ControllerCapability } from '../config/controller-capabilities';
import type { FunctionDefinitions, FunctionReturnType } from './function-configuration';
import type { ResourceDeclarations } from './resource-draft-store';
import { isRecord } from './resource-bindings';

export type ScriptPermission = {kind:'dependencies'|'sensor_dependencies'|'resource_dependencies'|'actuator_dependencies'|'endpoint_actions';id:string} | {kind:'channels';id:string;channel:string};
export interface LuaSuggestion {id:string;path:string[];label:string;insert:string;description:string;group:'Values'|'Helpers'|'Actions'|'Templates';permission?:ScriptPermission;branch?:boolean;caret?:number}
export interface LuaCatalogue {mode:'function'|'procedure';currentId:string;functions:FunctionDefinitions;endpoints:ResourceDeclarations;sensors:{id:string;label:string}[];actuators:string[];capabilities:ControllerCapability[];limits:FunctionCapabilities|null;outActions?:string[];returns:Record<string,FunctionReturnType>}
export const luaKeywords=new Set('and break do else elseif end false for function goto if in local nil not or repeat return then true until while'.split(' '));
export const luaPath=(path:string[])=>path.map((key,i)=>i===0?key:/^[A-Za-z_]\w*$/.test(key)&&!luaKeywords.has(key)?`.${key}`:`[${JSON.stringify(key)}]`).join('');
const literal=(type:unknown)=>type==='bool'?'false':type==='string'?'""':'0';
export function scriptSuggestions(c:LuaCatalogue):LuaSuggestion[]{
    const result:LuaSuggestion[]=[];
    const add=(path:string[],description:string,permission?:ScriptPermission)=>result.push({id:luaPath(path),path,label:luaPath(path),insert:luaPath(path),description,group:'Values',permission});
    for(const sensor of c.sensors)for(const [field,description] of Object.entries({value:'Calibrated number; read only when valid.',valid:'Boolean: this sensor reading is usable.',timestamp:'Acquisition UTC Unix seconds; 0 means unknown.',unit:'Measurement unit.'}))add(['sensors',sensor.id,field],`${sensor.label}: ${description}`,{kind:'sensor_dependencies',id:sensor.id});
    for(const id of c.actuators)for(const [field,description] of Object.entries({value:'Captured numeric readback.',state:'Boolean readback: nonzero is true.',valid:'Boolean: readback is usable.'}))add(['actuators',id,field],description,{kind:'actuator_dependencies',id});
    for(const [id,definition] of Object.entries(c.functions))if(c.mode==='procedure'||id!==c.currentId)for(const [field,type]of Object.entries(definition.returns))add(['functions',id,field],`${type}: declared result in the completed process image.`,{kind:'dependencies',id});
    for(const [id,endpoint] of Object.entries(c.endpoints)){
        if(isRecord(endpoint.returns))for(const [field,type] of Object.entries(endpoint.returns))add(['resources',id,field],`${String(type)}: cached business field. Check status.endpoints validity before reading.`,{kind:'resource_dependencies',id});
        for(const [field,description]of Object.entries({received:'A validated business sample has been received since boot.',valid:'Business fields are usable in this same image.',busy:'An endpoint operation is pending or in progress.',state:'Diagnostic state string; use valid for control decisions.'}))add(['status','endpoints',id,field],description,{kind:'resource_dependencies',id});
    }
    for(const local of c.limits?.local_resources??[])for(const [field,type]of Object.entries(local.returns))add(['resources',local.id,field],`${type}: raw local resource. No endpoint permission required.`);
    for(const [field,description]of Object.entries({valid:'Boolean: controller clock is valid.',unix:'Frozen process-image capture time in UTC Unix seconds.',year:'Captured year.',month:'Month 1–12.',day:'Day of month.',hour:'Hour 0–23.',minute:'Minute 0–59.',second:'Second 0–59.',weekday:'Monday=1 through Sunday=7.'}))add(['clock',field],`${description} Check clock.valid before reading date/time fields.`);
    for(const method of c.limits?.builtins??[]){
        if(!['math','stats','util'].includes(method.collection)||!/^\w+$/.test(method.name))continue;
        const call=method.signature.includes('('),insert=`${luaPath([method.collection,method.name])}${call?'()':''}`;
        result.push({id:insert,path:[method.collection,method.name],label:`${method.collection}.${method.signature}`,insert,caret:call?insert.length-1:undefined,description:method.description,group:'Helpers'});
    }
    if(c.mode==='procedure'){
        for(const [name,insert,description]of [['wait','ctrl.wait(1000)','Yield for milliseconds without blocking the scheduler.'],['fail','ctrl.fail("reason")','Stop with an error and request safe cleanup.']] as const)result.push({id:`ctrl.${name}`,path:['ctrl',name],label:insert,insert,description,group:'Actions'});
        for(const cap of c.capabilities.filter(v=>v.kind==='actuator'))for(const channel of cap.channels.filter(v=>v.valueType!=='trigger')){
            const insert=`ctrl.set(${JSON.stringify(cap.id)}, ${JSON.stringify(channel.id)}, 1.0)`;
            result.push({id:insert,path:['ctrl','set'],label:`Set ${cap.name} · ${channel.label}`,insert,description:'Normalized 0–1 command. Requires exclusive channel ownership; review safe/completion values above.',group:'Actions',permission:{kind:'channels',id:cap.id,channel:channel.id}});
        }
        for(const id of c.outActions??[]){
            const endpoint=c.endpoints[id];if(!endpoint||endpoint.direction!=='out')continue;
            const args=isRecord(endpoint.arguments)?Object.entries(endpoint.arguments):[];
            const insert=`ctrl.invoke(${JSON.stringify(id)}, { ${args.map(([k,t])=>`[${JSON.stringify(k)}] = ${literal(t)}`).join(', ')} })`;
            result.push({id:insert,path:['ctrl','invoke'],label:`Invoke OUT ${id}`,insert,description:'Returns accepted, reason. Acceptance means queued, not delivered. Review arguments; no automatic retry.',group:'Actions',permission:{kind:'endpoint_actions',id}});
        }
    }
    const returns=Object.entries(c.returns).map(([field,type])=>`[${JSON.stringify(field)}] = ${literal(type)}`).join(', ');
    const templates=c.mode==='function'?[
        ['Declared returns',`return { ${returns} }`,'Start with exactly your declared fields and type-appropriate values.'],
        ['Conditional result',`local condition = false\nlocal value = condition and 1.0 or 0.0\n-- Use value in your declared return table\nreturn { ${returns} }`,'Edit the condition and return expression. Lua treats 0 as true; use explicit comparisons.'],
    ]:[['Bounded repetition','for i = 1, 2 do\n  -- Insert a channel command here\n  ctrl.wait(1000)\nend','Two cooperative steps. Insert commands and declare channel ownership. Saving never runs a procedure.']];
    for(const [name,insert,description]of templates)result.push({id:`template:${name}`,path:[],label:name,insert,description,group:'Templates'});
    const branches=new Map<string,LuaSuggestion>();
    for(const entry of result)for(let i=1;i<entry.path.length;i++){
        const path=entry.path.slice(0,i),id=luaPath(path);if(!branches.has(id))branches.set(id,{id,path,label:id,insert:`${id}.`,description:'Browse available fields.',group:entry.group,branch:true});
    }
    return [...branches.values(),...result];
}

export interface LuaToken {text:string;start:number;end:number;kind:'word'|'number'|'symbol'|'string'|'comment';closed:boolean}
/** Bounded lexical scan only: does not execute scripts or claim full Lua compilation. */
export function luaTokens(source:string):LuaToken[]{
    const tokens:LuaToken[]=[];let i=0;
    while(i<source.length){
        if(/\s/.test(source[i])){i++;continue;}
        const start=i,comment=source.startsWith('--',i);if(comment)i+=2;
        const long=/^\[(=*)\[/.exec(source.slice(i));
        if(long){const endMark=`]${long[1]}]`,end=source.indexOf(endMark,i+long[0].length);i=end<0?source.length:end+endMark.length;tokens.push({text:source.slice(start,i),start,end:i,kind:comment?'comment':'string',closed:end>=0});continue;}
        if(comment){const end=source.indexOf('\n',i);i=end<0?source.length:end;tokens.push({text:source.slice(start,i),start,end:i,kind:'comment',closed:end>=0});continue;}
        if(source[i]==='"'||source[i]==="'"){const quote=source[i++];let closed=false;while(i<source.length){if(source[i]==='\\'){i+=2;continue;}if(source[i++]===quote){closed=true;break;}}i=Math.min(i,source.length);tokens.push({text:source.slice(start,i),start,end:i,kind:'string',closed});continue;}
        const number=/^(?:0[xX][\da-fA-F]+(?:\.(?!\.)[\da-fA-F]*)?(?:[pP][+-]?\d+)?|(?:\d+(?:\.(?!\.)\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(source.slice(i));
        const word=number?null:/^[A-Za-z_]\w*/.exec(source.slice(i));i+=number?number[0].length:word?word[0].length:1;tokens.push({text:source.slice(start,i),start,end:i,kind:number?'number':word?'word':'symbol',closed:true});
    }
    return tokens;
}
export interface LuaHighlight {text:string;kind:'plain'|'keyword'|'literal'|'number'|'string'|'comment'|'api'|'call'}
/** Colour tokens only; preserve every source character and never render source as HTML. */
export function luaHighlights(source:string):LuaHighlight[]{
    const tokens=luaTokens(source),result:LuaHighlight[]=[];let end=0;
    const namespaces=new Set(['sensors','functions','resources','actuators','status','clock','math','stats','util','ctrl']);
    tokens.forEach((token,index)=>{
        if(token.start>end)result.push({text:source.slice(end,token.start),kind:'plain'});
        let kind:LuaHighlight['kind']='plain';
        if(['string','comment','number'].includes(token.kind))kind=token.kind as 'string'|'comment'|'number';
        else if(token.kind==='word'){
            if(['true','false','nil'].includes(token.text))kind='literal';
            else if(luaKeywords.has(token.text))kind='keyword';
            else if(namespaces.has(token.text)&&tokens[index-1]?.text!=='.')kind='api';
            else if(tokens[index+1]?.text==='(')kind='call';
        }
        result.push({text:token.text,kind});end=token.end;
    });
    if(end<source.length)result.push({text:source.slice(end),kind:'plain'});
    return result;
}
export function completionAt(source:string,caret:number,entries:LuaSuggestion[]):{from:number;to:number;items:LuaSuggestion[]}|null{
    const tokens=luaTokens(source.slice(0,caret)),last=tokens.at(-1);
    if(last&&(last.kind==='comment'||last.kind==='string')&&last.end===caret&&(!last.closed||last.kind==='comment'))return null;
    const prefix=source.slice(0,caret),match=/(?:[A-Za-z_]\w*)(?:(?:\.[A-Za-z_]\w*)|(?:\[(?:"[^"\n]*"|'[^'\n]*')\]))*\.?$/.exec(prefix);
    if(!match)return null;
    const text=match[0],parts:string[]=[];const pattern=/([A-Za-z_]\w*)|\[("[^"\n]*"|'[^'\n]*')\]/g;
    for(const m of text.matchAll(pattern))parts.push(m[1]??m[2].slice(1,-1));
    if(text.endsWith('.'))parts.push('');
    const items=entries.filter(e=>e.path.length===parts.length&&e.path.slice(0,-1).every((s,i)=>s===parts[i])&&e.path.at(-1)!.toLowerCase().startsWith(parts.at(-1)!.toLowerCase()));
    return items.length?{from:caret-text.length,to:caret,items}:null;
}
export type ScriptDeclaration = {dependencies:string[];sensor_dependencies:string[];resource_dependencies:string[];actuator_dependencies:string[];endpoint_actions?:string[];channels?:{capability_id:string;channel_id:string}[];returns?:Record<string,FunctionReturnType>};
export function hasScriptPermission(declaration:ScriptDeclaration,p:ScriptPermission):boolean{
    if(p.kind==='channels')return declaration.channels?.some(c=>c.capability_id===p.id&&c.channel_id===p.channel)??false;
    return declaration[p.kind]?.includes(p.id)===true||(p.kind==='resource_dependencies'&&declaration.endpoint_actions?.includes(p.id)===true);
}
export interface ScriptHint {line:number;message:string}
export function scriptHints(source:string,catalogue:LuaSuggestion[],declaration:ScriptDeclaration,maxBytes=4096):ScriptHint[]{
    const hints:ScriptHint[]=[],tokens=luaTokens(source),code=tokens.filter(t=>t.kind!=='comment'),line=(at:number)=>source.slice(0,at).split('\n').length;
    const bytes=new TextEncoder().encode(source).length;if(bytes>maxBytes)hints.push({line:1,message:`Source uses ${bytes} UTF-8 bytes; maximum is ${maxBytes}.`});
    const unclosed=tokens.find(t=>!t.closed&&(t.kind==='string'||/^--\[=*\[/.test(t.text)));if(unclosed)hints.push({line:line(unclosed.start),message:'Unclosed string or block comment.'});
    const stack:LuaToken[]=[];
    for(const token of code){if(token.kind==='string')continue;if(['(','[','{'].includes(token.text))stack.push(token);else if([')',']','}'].includes(token.text)){const previous=stack.pop();if(!previous||'([{'.indexOf(previous.text)!==')]}'.indexOf(token.text)){hints.push({line:line(token.start),message:`Unmatched ${token.text}.`});break;}}}
    if(stack.length)hints.push({line:line(stack.at(-1)!.start),message:`Unclosed ${stack.at(-1)!.text}.`});
    const refs=new Map<string,{path:string[];at:number}>();
    for(let i=0;i<code.length;i++){
        if(code[i].kind!=='word'||code[i-1]?.text==='.'||code[i-1]?.text==='local')continue;
        const path=[code[i].text];let j=i+1;
        while(j<code.length){if(code[j].text==='.'&&code[j+1]?.kind==='word'){path.push(code[j+1].text);j+=2;}else if(code[j].text==='['&&code[j+1]?.kind==='string'&&code[j+2]?.text===']'){
            const quoted=code[j+1].text;if(quoted.includes('\\'))break;path.push(quoted.slice(1,-1));j+=3;
        }else break;}
        if(path.length>1)refs.set(luaPath(path),{path,at:code[i].start});
    }
    for(const [text,ref]of refs){const entry=catalogue.find(e=>!e.branch&&luaPath(e.path)===text);if(entry?.group==='Values'&&entry.permission&&!hasScriptPermission(declaration,entry.permission))hints.push({line:line(ref.at),message:`${text}: declare ${entry.permission.kind.replaceAll('_',' ')} → ${entry.permission.id}.`});if(['os','io','package','debug','coroutine'].includes(ref.path[0])||text==='math.random'||text==='math.randomseed')hints.push({line:line(ref.at),message:`${text} is unavailable in Prakiva's sandbox.`});}
    // Literal command targets can be checked without executing or inferring permissions.
    for(let i=0;i<code.length-5;i++)if(code[i].text==='ctrl'&&code[i+1].text==='.'&&code[i+3].text==='('&&code[i+4].kind==='string'){
        const unquote=(t:LuaToken)=>t.text.includes('\\')?'':t.text.slice(1,-1),id=unquote(code[i+4]);let permission:ScriptPermission|undefined;
        if(code[i+2].text==='set'&&code[i+5].text===','&&code[i+6]?.kind==='string')permission={kind:'channels',id,channel:unquote(code[i+6])};
        if(code[i+2].text==='invoke')permission={kind:'endpoint_actions',id};
        if(permission&&id&&!hasScriptPermission(declaration,permission))hints.push({line:line(code[i].start),message:`Declare ${permission.kind==='channels'?`channel ownership: ${id}.${permission.channel}`:`OUT action permission: ${id}`}.`});
    }
    // Only inspect explicit flat return tables. Expressions, aliases and dynamic keys
    // remain the controller compiler/runtime's responsibility, not guessed types.
    if(declaration.returns)for(let i=0;i<code.length-1;i++)if(code[i].text==='return'&&code[i+1].text==='{'){
        const keys:string[]=[];let depth=1,j=i+2,expectKey=true,inspectable=true;
        for(;j<code.length&&depth;j++){
            const t=code[j];if(depth===1&&expectKey&&t.text!=='}'){
                if(t.kind==='word'&&code[j+1]?.text==='='){keys.push(t.text);expectKey=false;}
                else if(t.text==='['&&code[j+1]?.kind==='string'&&code[j+2]?.text===']'&&code[j+3]?.text==='='){if(code[j+1].text.includes('\\'))inspectable=false;else keys.push(code[j+1].text.slice(1,-1));expectKey=false;}
                else inspectable=false;
            }
            if(t.kind==='string')continue;if(t.text==='{')depth++;if(t.text==='}')depth--;if(t.text===','&&depth===1)expectKey=true;
        }
        if(depth===0&&inspectable){const expected=Object.keys(declaration.returns),missing=expected.filter(k=>!keys.includes(k)),extra=keys.filter(k=>!Object.hasOwn(declaration.returns!,k));if(missing.length||extra.length)hints.push({line:line(code[i].start),message:`Return fields differ from declarations.${missing.length?` Missing: ${missing.join(', ')}.`:''}${extra.length?` Extra: ${extra.join(', ')}.`:''}`});}
    }
    return hints.slice(0,24);
}
